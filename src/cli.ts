#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { classifyChoropleth, type ClassificationMethod } from './classify.js';
import { check } from './engine.js';
import { fixTaste } from './fix.js';
import { writeScaffold } from './scaffold.js';
import { tasteSpecimen } from './specimens.js';
import { isTaste, packAlias, tasteCatalog, tasteDocument, tasteNames, tastes, type Taste } from './tastes.js';
import type { Finding, PackName, TasteName } from './types.js';

const usage = [
  'Usage: maptaste tastes [--format json|text]',
  '       maptaste tokens [--taste <name>] [--format json|text]',
  '       maptaste example --taste <name>',
  '       maptaste apply --taste <name> [--out <dir>]',
  '       maptaste check <file.json> [--format json|text] [--taste <name>] [--pack global|cn]',
  '       maptaste fix <file.json> [--format json|text] [--taste <name>] [--pack global|cn] [--write] [--out <file.json>]',
  '       maptaste classify [<file.json>] [--values <n1,n2,...>] [--method jenks|quantile|equal] [--classes <2..9>] [--taste <name>] [--pack global|cn] [--property <name>] [--format json|text]',
  '       maptaste mcp',
  '',
  `Tastes: ${tasteNames.join(', ')}`,
  'Pack aliases: --pack global = ink-paper, --pack cn = cn-metro',
].join('\n');

function pairs(args: string[], booleanFlags: readonly string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; ) {
    const key = args[i];
    if (!key?.startsWith('--')) throw new Error(`Invalid option: ${key ?? ''}`.trim());
    if (key in out) throw new Error(`Invalid option: ${key}`);
    if (booleanFlags.includes(key)) {
      out[key] = 'true';
      i += 1;
      continue;
    }
    const value = args[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Invalid option: ${key} ${value ?? ''}`.trim());
    out[key] = value;
    i += 2;
  }
  return out;
}

function formatOf(opts: Record<string, string>, allowed: string[]): 'json' | 'text' {
  const extra = Object.keys(opts).filter(key => !allowed.includes(key));
  if (extra.length) throw new Error(`Invalid option: ${extra[0]} ${opts[extra[0]!] ?? ''}`);
  const format = opts['--format'] ?? 'text';
  if (format !== 'json' && format !== 'text') throw new Error(`Invalid option: --format ${format}`);
  return format;
}

function tastePackOf(opts: Record<string, string>): { pack?: PackName; taste?: TasteName } {
  const pack = opts['--pack'];
  const taste = opts['--taste'];
  if (pack !== undefined && pack !== 'global' && pack !== 'cn') throw new Error(`Invalid option: --pack ${pack}`);
  if (taste !== undefined && !isTaste(taste)) throw new Error(`Unknown taste: ${taste}`);
  if (taste && pack && packAlias[pack] !== taste) throw new Error(`Pack ${pack} aliases ${packAlias[pack]}, not ${taste}`);
  return {
    ...(pack ? { pack } : {}),
    ...(taste ? { taste } : {}),
  };
}

function formatFinding(finding: Finding): string {
  const lines = [`${finding.severity.toUpperCase()} ${finding.id} ${finding.path ?? ''}: ${finding.message}`];
  if (finding.evidence) lines.push(`  evidence: ${finding.evidence}`);
  if (finding.remedy) lines.push(`  remedy: ${finding.remedy}`);
  return lines.join('\n');
}

function requireTaste(opts: Record<string, string>): TasteName {
  const name = opts['--taste'];
  if (!name || !isTaste(name)) throw new Error(name ? `Unknown taste: ${name}` : 'Missing --taste');
  return name;
}

function printTastes(format: 'json' | 'text') {
  const catalog = tasteCatalog();
  if (format === 'json') return JSON.stringify(catalog, null, 2);
  return catalog.map(taste => `${taste.id.padEnd(16)}${taste.summary}${taste.packAlias ? `  (--pack ${taste.packAlias})` : ''}`).join('\n');
}

function printTokens(format: 'json' | 'text', taste?: Taste) {
  const rows = (taste ? [taste] : tasteNames.map(id => tastes[id])).map(tasteDocument);
  if (format === 'json') return JSON.stringify(taste ? rows[0] : rows, null, 2);
  return rows.map(item => [
    item.id,
    `  school: ${item.school}`,
    `  paper: ${item.tokens.paper}`,
    `  ink: ${item.tokens.ink}`,
    `  void: ${item.tokens.void}`,
    `  accent: ${item.tokens.accent}`,
    `  halo: ${item.tokens.halo}`,
    `  sequential: ${item.tokens.sequential.join(' ')}`,
    item.tokens.diverging ? `  diverging: ${item.tokens.diverging.join(' ')}` : '',
    item.tokens.categorical ? `  categorical: ${item.tokens.categorical.join(' ')}` : '',
    `  rules: ${item.rules}`,
  ].filter(Boolean).join('\n')).join('\n\n');
}

function parseValuesList(raw: string): number[] {
  const parts = raw.split(',').map(part => part.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Invalid option: --values must contain comma-separated numbers');
  return parts.map(part => {
    const n = Number(part);
    if (!Number.isFinite(n)) throw new Error(`Invalid number in --values: ${part}`);
    return n;
  });
}

function extractValuesFromJson(data: unknown, property: string): number[] {
  if (Array.isArray(data)) {
    if (data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
      return data
        .map(item => (item as Record<string, unknown>)[property])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    }
    return data as number[];
  }
  if (
    data &&
    typeof data === 'object' &&
    (data as Record<string, unknown>).type === 'FeatureCollection' &&
    Array.isArray((data as Record<string, unknown>).features)
  ) {
    const features = (data as { features: unknown[] }).features;
    return features
      .map(feature => {
        const props = feature && typeof feature === 'object' ? (feature as Record<string, unknown>).properties : undefined;
        return props && typeof props === 'object' ? (props as Record<string, unknown>)[property] : undefined;
      })
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  }
  throw new Error('Input JSON must be a number array, object array, or GeoJSON FeatureCollection');
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') { console.log(usage); return; }
  if (command === 'mcp') {
    if (rest.length) throw new Error(usage);
    await import('./mcp/server.js');
    return;
  }
  if (command === 'tastes') {
    console.log(printTastes(formatOf(pairs(rest), ['--format'])));
    return;
  }
  if (command === 'tokens') {
    const opts = pairs(rest);
    const format = formatOf(opts, ['--format', '--taste']);
    const taste = opts['--taste'] ? requireTaste(opts) : undefined;
    console.log(printTokens(format, taste ? tastes[taste] : undefined));
    return;
  }
  if (command === 'example') {
    const opts = pairs(rest);
    formatOf(opts, ['--taste']);
    console.log(JSON.stringify(tasteSpecimen(requireTaste(opts)), null, 2));
    return;
  }
  if (command === 'apply') {
    const opts = pairs(rest);
    formatOf(opts, ['--taste', '--out']);
    const written = await writeScaffold(requireTaste(opts), opts['--out'] ?? 'maptaste');
    console.log(written.join('\n'));
    return;
  }
  if (command === 'fix') {
    if (!rest[0] || rest[0].startsWith('--')) throw new Error(usage);
    const file = rest[0];
    const opts = pairs(rest.slice(1), ['--write']);
    const format = formatOf(opts, ['--format', '--taste', '--pack', '--write', '--out']);
    const tp = tastePackOf(opts);
    const writeInPlace = opts['--write'] === 'true';
    const outPath = opts['--out'];
    if (writeInPlace && outPath) throw new Error('Cannot combine --write and --out');
    const result = fixTaste(JSON.parse(await readFile(file, 'utf8')), tp);
    const wrote = writeInPlace ? file : outPath;
    if (wrote) await writeFile(wrote, `${JSON.stringify(result.style, null, 2)}\n`, 'utf8');
    if (format === 'json') {
      console.log(JSON.stringify({ ...result, ...(wrote ? { wrote } : {}) }, null, 2));
    } else {
      const lines = [
        ...result.applied.map(change => `FIXED ${change.ruleId} ${change.path}: ${change.summary}`),
        ...(wrote ? [`Wrote: ${wrote}`] : []),
        ...result.after.findings.map(formatFinding),
        `Taste: ${result.taste}`,
        `Fixed: ${result.applied.length}`,
        `Score: ${result.before.score}/100 -> ${result.after.score}/100 — ${result.after.summary}`,
        `Coverage: ${result.after.coverage.statement}`,
      ];
      console.log(lines.join('\n'));
    }
    process.exitCode = result.after.findings.some(f => f.severity === 'error') ? 1 : 0;
    return;
  }
  if (command === 'classify') {
    const hasFile = Boolean(rest[0] && !rest[0].startsWith('--'));
    const file = hasFile ? rest[0] : undefined;
    const opts = pairs(hasFile ? rest.slice(1) : rest);
    const format = formatOf(opts, ['--values', '--method', '--classes', '--taste', '--pack', '--property', '--no-data-color', '--format']);
    const tp = tastePackOf(opts);
    if (file && opts['--values']) throw new Error('Provide either a file path or --values, not both');
    if (!file && !opts['--values']) throw new Error('classify requires a JSON file path or --values <n1,n2,...>');
    const property = opts['--property'] ?? 'value';
    const method = opts['--method'] as ClassificationMethod | undefined;
    if (method !== undefined && method !== 'jenks' && method !== 'quantile' && method !== 'equal') {
      throw new Error(`Invalid option: --method ${method}`);
    }
    const classes = opts['--classes'] !== undefined ? Number(opts['--classes']) : undefined;
    if (classes !== undefined && !Number.isFinite(classes)) {
      throw new Error(`Invalid option: --classes ${opts['--classes']}`);
    }
    const values = opts['--values']
      ? parseValuesList(opts['--values'])
      : extractValuesFromJson(JSON.parse(await readFile(file!, 'utf8')), property);
    const result = classifyChoropleth(values, {
      ...tp,
      ...(method ? { method } : {}),
      ...(classes !== undefined ? { classes } : {}),
      property,
      ...(opts['--no-data-color'] ? { noDataColor: opts['--no-data-color'] } : {}),
    });
    if (format === 'json') {
      console.log(JSON.stringify(result, null, 2));
    } else {
      const lines = [
        `Taste: ${result.taste} | Method: ${result.method} | Classes: ${result.classes} | Property: ${result.property}`,
        `Stats: n=${result.stats.count} unique=${result.stats.uniqueCount} min=${result.stats.min} median=${result.stats.median} max=${result.stats.max} skewness=${result.stats.skewness}`,
        ...result.bins.map((bin, idx) =>
          `  [${bin.min}, ${bin.max}${idx === result.bins.length - 1 ? ']' : ')'}  n=${bin.count}  ${bin.color}`,
        ),
        ...result.warnings.map(warning => `WARN: ${warning}`),
        `Expression: ${JSON.stringify(result.expression)}`,
      ];
      console.log(lines.join('\n'));
    }
    return;
  }
  if (command !== 'check' || !rest[0] || rest[0].startsWith('--')) throw new Error(usage);
  const opts = pairs(rest.slice(1));
  const format = formatOf(opts, ['--format', '--taste', '--pack']);
  const tp = tastePackOf(opts);
  const result = check(JSON.parse(await readFile(rest[0], 'utf8')), tp);
  console.log(format === 'json'
    ? JSON.stringify(result, null, 2)
    : [...result.findings.map(formatFinding), `Taste: ${result.taste}`, `Score: ${result.score}/100 — ${result.summary}`, `Coverage: ${result.coverage.statement}`].join('\n'));
  process.exitCode = result.findings.some(f => f.severity === 'error') ? 1 : 0;
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 2; });
