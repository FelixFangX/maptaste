import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { describe, expect, it } from 'vitest';
import { callTool, mcpTools } from '../src/mcp/tools.js';
import { tasteSpecimen } from '../src/specimens.js';
import { tasteDocument, tasteNames, tastes } from '../src/tastes.js';

describe('MCP tools', () => {
  it('registers all 10 tools including fix_taste and classify_choropleth', () => {
    expect(mcpTools.map((tool) => tool.name)).toEqual([
      'list_tastes',
      'taste_tokens',
      'taste_example',
      'check_taste',
      'fix_taste',
      'classify_choropleth',
      'apply_taste',
      'validate_style',
      'preview_place',
      'preview_info',
    ]);
  });

  it('taste_tokens returns structured tokens matching tasteDocument for every taste', async () => {
    for (const name of tasteNames) {
      const payload = await callTool('taste_tokens', { taste: name });
      expect(payload).toEqual(tasteDocument(tastes[name]));
    }
    const editorial = (await callTool('taste_tokens', { taste: 'editorial' })) as {
      id: string;
      school: string;
      tokens: { paper: string; accent: string };
      composition: { maxLabelLayers: number };
      stage: { type: string };
      rules: string;
    };
    expect(editorial.id).toBe('editorial');
    expect(editorial.school).toBe('Magazine story map');
    expect(editorial.composition.maxLabelLayers).toBe(3);
    expect(editorial.stage.type).toBe('italic-headline');
    expect(editorial.rules).toContain('3 text layers');
  });

  it('taste_tokens rejects missing and unknown tastes', async () => {
    await expect(callTool('taste_tokens', {})).rejects.toThrow(/Missing taste/);
    await expect(callTool('taste_tokens', { taste: 'not-a-taste' })).rejects.toThrow(/Unknown taste: not-a-taste/);
  });

  it('taste_example returns a clean MapLibre style scoring 100 for every taste', async () => {
    for (const name of tasteNames) {
      const example = await callTool('taste_example', { taste: name });
      expect(example).toEqual(tasteSpecimen(name));
      const report = (await callTool('check_taste', { taste: name, style: example })) as {
        taste: string;
        score: number;
        findings: unknown[];
      };
      expect(report.taste).toBe(name);
      expect(report.score).toBe(100);
      expect(report.findings).toEqual([]);
    }
  });

  it('taste_example rejects missing and unknown tastes', async () => {
    await expect(callTool('taste_example', {})).rejects.toThrow(/Missing taste/);
    await expect(callTool('taste_example', { taste: 'rainbow' })).rejects.toThrow(/Unknown taste: rainbow/);
  });

  it('apply_taste returns the scaffold bundle and optionally writes files to disk', async () => {
    const bundle = (await callTool('apply_taste', { taste: 'cn-metro' })) as {
      taste: string;
      tokens: { id: string; stage: { roads: string }; rules: string };
      style: { metadata: Record<string, unknown> };
      wrote?: string[];
    };
    expect(bundle.taste).toBe('cn-metro');
    expect(bundle.tokens.id).toBe('cn-metro');
    expect(bundle.tokens.stage.roads).toBe('routes');
    expect(bundle.style.metadata['maptaste:taste']).toBe('cn-metro');
    expect(bundle.wrote).toBeUndefined();

    const checked = (await callTool('check_taste', { taste: 'cn-metro', style: bundle.style })) as {
      score: number;
      findings: unknown[];
    };
    expect(checked.score).toBe(100);
    expect(checked.findings).toEqual([]);

    const dir = mkdtempSync(join(tmpdir(), 'maptaste-mcp-'));
    try {
      const written = (await callTool('apply_taste', { taste: 'civic', out: dir })) as {
        taste: string;
        tokens: { id: string; stage: { roads: string } };
        style: Record<string, unknown>;
        wrote: string[];
      };
      const expectedTokensPath = join(dir, 'civic.tokens.json');
      const expectedStylePath = join(dir, 'civic.style.json');
      expect(written.taste).toBe('civic');
      expect(written.wrote).toEqual([expectedTokensPath, expectedStylePath]);
      expect(JSON.parse(readFileSync(expectedTokensPath, 'utf8'))).toEqual(written.tokens);
      expect(JSON.parse(readFileSync(expectedStylePath, 'utf8'))).toEqual(written.style);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('apply_taste rejects unknown taste and blank out directory', async () => {
    await expect(callTool('apply_taste', {})).rejects.toThrow(/Missing taste/);
    await expect(callTool('apply_taste', { taste: 'nope' })).rejects.toThrow(/Unknown taste: nope/);
    await expect(callTool('apply_taste', { taste: 'ink-paper', out: '   ' })).rejects.toThrow(/out must be a directory/);
  });

  it('fix_taste mechanically repairs rainbow styles and accepts styleJson', async () => {
    const rainbow = tasteSpecimen('rainbow');
    const fixed = (await callTool('fix_taste', {
      taste: 'ink-paper',
      styleJson: JSON.stringify(rainbow),
    })) as {
      taste: string;
      applied: { ruleId: string }[];
      before: { score: number; coverage: { blockingErrors: number } };
      after: { score: number; coverage: { blockingErrors: number } };
      style: Record<string, unknown>;
    };
    expect(fixed.taste).toBe('ink-paper');
    expect(fixed.before.coverage.blockingErrors).toBe(1);
    expect(fixed.after.coverage.blockingErrors).toBe(0);
    expect(fixed.after.score).toBe(100);
    expect(fixed.applied.some(c => c.ruleId === 'MT001')).toBe(true);
    await expect(callTool('fix_taste', { taste: 'ink-paper' })).rejects.toThrow(/style or styleJson is required/);
    await expect(callTool('fix_taste', { taste: 'unknown', style: rainbow })).rejects.toThrow(/Unknown taste/);
  });

  it('classify_choropleth returns breaks, bins, stats, and MapLibre expressions', async () => {
    const payload = (await callTool('classify_choropleth', {
      values: [1, 2, 3, 50, 51, 52, 200, 201, 202],
      method: 'jenks',
      classes: 3,
      taste: 'civic',
      property: 'density',
    })) as {
      taste: string;
      method: string;
      classes: number;
      breaks: number[];
      bins: { count: number }[];
      stepExpression: unknown[];
      expression: unknown[];
    };
    expect(payload.taste).toBe('civic');
    expect(payload.method).toBe('jenks');
    expect(payload.classes).toBe(3);
    expect(payload.breaks).toEqual([50, 200]);
    expect(payload.bins.map(b => b.count)).toEqual([3, 3, 3]);
    expect(payload.stepExpression[0]).toBe('step');
    expect(payload.expression[0]).toBe('case');
    await expect(callTool('classify_choropleth', { values: [1, 2], method: 'bad' })).rejects.toThrow(/Unknown classification method/);
    await expect(callTool('classify_choropleth', { values: [] })).rejects.toThrow(/at least one finite number/);
  });

  it('answers tools/list and tool calls over MCP stdio', async () => {
    execFileSync('pnpm', ['build']);
    const child = spawn(process.execPath, ['dist/cli.js', 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const lines = createInterface({ input: child.stdout! });
    const pending = new Map<number, (message: { result?: { tools?: { name: string }[]; isError?: boolean; content?: { text?: string }[] }; error?: unknown }) => void>();
    lines.on('line', line => {
      const message = JSON.parse(line) as { id?: number; result?: { tools?: { name: string }[]; isError?: boolean; content?: { text?: string }[] }; error?: unknown };
      if (typeof message.id === 'number') pending.get(message.id)?.(message);
    });
    const call = (id: number, body: unknown) => new Promise<{ result?: { tools?: { name: string }[]; isError?: boolean; content?: { text?: string }[] }; error?: unknown }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no response ${id}`)), 8000);
      pending.set(id, message => { clearTimeout(timer); resolve(message); });
      child.stdin!.write(`${JSON.stringify(body)}\n`);
    });
    try {
      await call(1, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'maptaste-test', version: '0' } } });
      child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);

      const listed = await call(2, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      expect(listed.result?.tools?.map(tool => tool.name)).toEqual([
        'list_tastes',
        'taste_tokens',
        'taste_example',
        'check_taste',
        'fix_taste',
        'classify_choropleth',
        'apply_taste',
        'validate_style',
        'preview_place',
        'preview_info',
      ]);

      const response = await call(3, {
        jsonrpc: '2.0', id: 3, method: 'tools/call',
        params: { name: 'check_taste', arguments: { taste: 'ink-paper', style: { version: 8, layers: [{ id: 'values', type: 'fill', paint: { 'fill-color': 'oklch(62.8% 0.258 29.2)' } }] } } },
      });
      expect(response.result?.isError).not.toBe(true);
      const body = JSON.parse(response.result?.content?.[0]?.text ?? '{}') as { findings: { id: string; evidence?: string }[]; score: number; coverage: { statement: string; unresolved: number; blockingErrors: number } };
      expect(body.findings.some(finding => finding.id === 'MT001')).toBe(false);
      expect(body.findings.some(finding => finding.id === 'MT014')).toBe(true);
      expect(body.score).toBeLessThan(100);
      expect(body.coverage.blockingErrors).toBe(0);
      expect(body.coverage.unresolved).toBeGreaterThan(0);
      expect(body.coverage.statement).toContain('Not a MapLibre style validation.');

      const tokensRes = await call(4, {
        jsonrpc: '2.0', id: 4, method: 'tools/call',
        params: { name: 'taste_tokens', arguments: { taste: 'night-ops' } },
      });
      expect(tokensRes.result?.isError).not.toBe(true);
      expect(JSON.parse(tokensRes.result?.content?.[0]?.text ?? '{}').id).toBe('night-ops');

      const badRes = await call(5, {
        jsonrpc: '2.0', id: 5, method: 'tools/call',
        params: { name: 'taste_example', arguments: { taste: 'unknown-school' } },
      });
      expect(badRes.result?.isError).toBe(true);
      expect(badRes.result?.content?.[0]?.text).toContain('Unknown taste: unknown-school');

      const fixRes = await call(6, {
        jsonrpc: '2.0', id: 6, method: 'tools/call',
        params: { name: 'fix_taste', arguments: { taste: 'ink-paper', style: tasteSpecimen('rainbow') } },
      });
      expect(fixRes.result?.isError).not.toBe(true);
      const fixBody = JSON.parse(fixRes.result?.content?.[0]?.text ?? '{}') as { after: { score: number }; applied: unknown[] };
      expect(fixBody.after.score).toBe(100);
      expect(fixBody.applied.length).toBeGreaterThan(0);

      const classifyRes = await call(7, {
        jsonrpc: '2.0', id: 7, method: 'tools/call',
        params: { name: 'classify_choropleth', arguments: { values: [1, 2, 3, 50, 51, 52], classes: 2, taste: 'ink-paper' } },
      });
      expect(classifyRes.result?.isError).not.toBe(true);
      const classifyBody = JSON.parse(classifyRes.result?.content?.[0]?.text ?? '{}') as { breaks: number[]; expression: unknown[] };
      expect(classifyBody.breaks).toEqual([50]);
      expect(classifyBody.expression[0]).toBe('case');
    } finally {
      child.kill();
    }
  }, 20_000);
});
