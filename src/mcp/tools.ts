import { check } from '../engine.js';
import { buildPreviewUrl, type PreviewArgs } from '../preview-url.js';
import { object } from '../rules/utils.js';
import { scaffoldTaste, writeScaffold } from '../scaffold.js';
import { tasteSpecimen } from '../specimens.js';
import { isTaste, tasteCatalog, tasteDocument, tasteNames, tastes } from '../tastes.js';
import type { TasteName } from '../types.js';

const tasteEnum = [...tasteNames];

export function validateStyle(style: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!style || typeof style !== 'object' || Array.isArray(style)) errors.push('Style must be an object');
  else {
    const s = object(style);
    if (typeof s.version !== 'number' && typeof s.version !== 'string') errors.push('version must be a number or string');
    if (!Array.isArray(s.layers)) errors.push('layers must be an array');
  }
  return { ok: errors.length === 0, errors };
}

export const mcpTools = [
  {
    name: 'list_tastes',
    description: 'List named maptaste schools: tokens, composition caps, and the plate (roads, type, extrusion, camera). Pick one before checking.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'taste_tokens',
    description: 'Tokens, composition caps, plate stage, and the rules sentence for one named taste. Same payload as `maptaste tokens --taste <name> --format json`.',
    inputSchema: {
      type: 'object',
      properties: { taste: { type: 'string', enum: tasteEnum } },
      required: ['taste'],
      additionalProperties: false,
    },
  },
  {
    name: 'taste_example',
    description: 'A minimal MapLibre style that scores 100 under one taste. Same payload as `maptaste example --taste <name>`. Copy it instead of inventing a palette.',
    inputSchema: {
      type: 'object',
      properties: { taste: { type: 'string', enum: tasteEnum } },
      required: ['taste'],
      additionalProperties: false,
    },
  },
  {
    name: 'check_taste',
    description: 'Check a MapLibre style document against one named taste. Reads the style only: not features, not a legend, and not a rendered image. Defaults to ink-paper. The score is a taste score. coverage.statement says whether any taste errors block, how many values are unresolved, and that this is not a MapLibre validation. Unresolved values are MT014, not a pass. --pack global aliases ink-paper; --pack cn aliases cn-metro.',
    inputSchema: {
      type: 'object',
      properties: {
        style: { type: 'object' },
        styleJson: { type: 'string' },
        taste: { type: 'string', enum: tasteEnum },
        pack: { type: 'string', enum: ['global', 'cn'] },
      },
      anyOf: [{ required: ['style'] }, { required: ['styleJson'] }],
      additionalProperties: false,
    },
  },
  {
    name: 'apply_taste',
    description: 'Return the <taste>.tokens.json and <taste>.style.json bodies for one taste. Pass `out` to also write those files, same as `maptaste apply --taste <name>`.',
    inputSchema: {
      type: 'object',
      properties: {
        taste: { type: 'string', enum: tasteEnum },
        out: { type: 'string', minLength: 1 },
      },
      required: ['taste'],
      additionalProperties: false,
    },
  },
  {
    name: 'validate_style',
    description: 'Basic style structure validation (not the full MapLibre schema)',
    inputSchema: { type: 'object', properties: { style: {} }, required: ['style'], additionalProperties: false },
  },
  {
    name: 'preview_place',
    description: 'Open a hosted place preview; place may be English, Chinese, or other local names (proper nouns). Optional lang (e.g. zh, en, ja) shapes caption language. Optional taste selects a named school.',
    inputSchema: {
      type: 'object',
      properties: {
        place: { type: 'string', minLength: 1, maxLength: 120 },
        ll: { type: 'string', description: 'lng,lat' },
        zoom: { type: 'number', minimum: 0, maximum: 24 },
        mode: { enum: ['before', 'after'] },
        theme: { enum: ['light', 'dark'] },
        taste: { type: 'string', enum: tasteEnum },
        lang: { type: 'string', minLength: 2, maxLength: 16, description: 'BCP 47 language tag for caption language' },
      },
      anyOf: [{ required: ['place'] }, { required: ['ll'] }],
      additionalProperties: false,
    },
  },
  {
    name: 'preview_info',
    description: 'Locate the local MapLibre showcase',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
] as const;

function requireTaste(value: unknown): TasteName {
  if (typeof value !== 'string' || !isTaste(value)) {
    throw new Error(value === undefined ? 'Missing taste' : `Unknown taste: ${String(value)}`);
  }
  return value;
}

/** Run one MCP tool. Throws on unknown tools and invalid arguments. */
export async function callTool(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  switch (name) {
    case 'list_tastes':
      return tasteCatalog();
    case 'taste_tokens':
      return tasteDocument(tastes[requireTaste(args.taste)]);
    case 'taste_example':
      return tasteSpecimen(requireTaste(args.taste));
    case 'check_taste': {
      const taste = typeof args.taste === 'string' && isTaste(args.taste) ? args.taste : undefined;
      const pack = args.pack === 'global' || args.pack === 'cn' ? args.pack : undefined;
      if (args.taste !== undefined && !taste) throw new Error('Unknown taste');
      if (args.pack !== undefined && !pack) throw new Error('Unknown pack');
      return check((args.style ?? JSON.parse(String(args.styleJson))) as Record<string, unknown>, {
        ...(taste ? { taste: taste as TasteName } : {}),
        ...(pack ? { pack } : {}),
      });
    }
    case 'apply_taste': {
      const taste = requireTaste(args.taste);
      if (args.out === undefined) return { taste, ...scaffoldTaste(taste) };
      if (typeof args.out !== 'string' || !args.out.trim()) throw new Error('out must be a directory');
      const wrote = await writeScaffold(taste, args.out);
      return { taste, ...scaffoldTaste(taste), wrote };
    }
    case 'validate_style':
      return validateStyle(args.style);
    case 'preview_place':
      return buildPreviewUrl(args as PreviewArgs);
    case 'preview_info':
      return { showcasePath: 'showcase/', how: 'cd showcase && pnpm install && pnpm dev', note: 'Open local Vite MapLibre showcase' };
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
