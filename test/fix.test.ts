import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { check, fixTaste, tasteNames, tasteSpecimen, type StyleDoc, type TasteName } from '../src/index.js';

const loadFixture = (path: string): StyleDoc =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as StyleDoc;

describe('fixTaste', () => {
  it('fixes bad-style.json without mutating input, eliminates blocking errors, and is idempotent', () => {
    const original = loadFixture('./fixtures/bad-style.json');
    const snapshot = JSON.stringify(original);

    const first = fixTaste(original, { taste: 'ink-paper' });
    expect(JSON.stringify(original)).toBe(snapshot);
    expect(first.taste).toBe('ink-paper');
    expect(first.before.coverage.blockingErrors).toBe(1);
    expect(first.after.coverage.blockingErrors).toBe(0);
    expect(first.after.coverage.blockingErrors).toBeLessThanOrEqual(first.before.coverage.blockingErrors);
    expect(first.after.score).toBeGreaterThan(first.before.score);
    expect(first.applied.some(c => c.ruleId === 'MT001')).toBe(true);
    expect(first.applied.some(c => c.ruleId === 'MT002')).toBe(true);

    // Non-fixable structural/metadata findings remain intact (no deleted layers, no fabricated metadata)
    expect((first.style.layers as unknown[]).length).toBe((original.layers as unknown[]).length);
    expect(first.after.findings.some(f => f.id === 'MT004')).toBe(true);
    expect(first.after.findings.some(f => f.id === 'MT003')).toBe(true);
    expect(first.style.metadata).toBeUndefined();

    // Idempotent second pass
    const second = fixTaste(first.style, { taste: 'ink-paper' });
    expect(second.applied).toEqual([]);
    expect(second.style).toEqual(first.style);
    expect(second.after).toEqual(first.after);
  });

  it('leaves clean specimens for all 6 tastes completely untouched', () => {
    for (const taste of tasteNames) {
      const specimen = tasteSpecimen(taste);
      const result = fixTaste(specimen, taste);
      expect(result.applied, taste).toEqual([]);
      expect(result.before.score, taste).toBe(100);
      expect(result.after.score, taste).toBe(100);
      expect(result.style, taste).toEqual(specimen);
    }
  });

  it('fixes ground luminance (MT005) and label contrast (MT002) for dark and muted tastes', () => {
    const nightBroken: StyleDoc = {
      version: 8,
      metadata: { 'maptaste:themes': ['dark'] },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#f4f1ea' } },
        {
          id: 'lbl',
          type: 'symbol',
          layout: { 'text-field': '{name}', 'text-font': ['Noto Sans Bold'], 'text-size': 15 },
          paint: { 'text-color': '#334433' },
        },
      ],
    };
    const res = fixTaste(nightBroken, { taste: 'night-ops' });
    expect(res.before.findings.some(f => f.id === 'MT005')).toBe(true);
    expect(res.applied.some(c => c.ruleId === 'MT005')).toBe(true);
    expect(res.applied.some(c => c.ruleId === 'MT002')).toBe(true);
    expect(res.after.score).toBe(100);
    expect(res.after.findings).toEqual([]);
  });

  it('preserves high-contrast author text-color when adding a taste halo is sufficient', () => {
    const style: StyleDoc = {
      version: 8,
      metadata: { 'maptaste:themes': ['light', 'dark'] },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#ebe7df' } },
        {
          id: 'lbl',
          type: 'symbol',
          layout: { 'text-field': '{name}', 'text-size': 13 },
          paint: { 'text-color': '#112233', 'text-halo-color': '#223344', 'text-halo-width': 1.5 },
        },
      ],
    };
    const res = fixTaste(style, { taste: 'ink-paper' });
    expect(res.before.findings.some(f => f.id === 'MT002')).toBe(true);
    const lblPaint = (res.style.layers as { paint: Record<string, unknown> }[])[1]!.paint;
    expect(lblPaint['text-color']).toBe('#112233');
    expect(lblPaint['text-halo-color']).toBe('#ebe7df');
    expect(res.after.score).toBe(100);
  });

  it('desaturates solid hsl() fills (MT006) without wiping layer identity', () => {
    const hslFixture = loadFixture('./fixtures/hsl-fill.json');
    const res = fixTaste(hslFixture, { taste: 'ink-paper' });
    expect(res.before.findings.some(f => f.id === 'MT006')).toBe(true);
    expect(res.applied.some(c => c.ruleId === 'MT006')).toBe(true);
    expect(res.after.findings.some(f => f.id === 'MT006')).toBe(false);
    expect(res.after.coverage.blockingErrors).toBe(0);
    expect(fixTaste(res.style, { taste: 'ink-paper' }).applied).toEqual([]);
  });

  it('uses diverging ramp for night-ops when rainbow stops span negative to positive', () => {
    const style: StyleDoc = {
      version: 8,
      metadata: { 'maptaste:themes': ['dark'] },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#0c1210' } },
        {
          id: 'delta',
          type: 'fill',
          paint: {
            'fill-color': [
              'interpolate', ['linear'], ['get', 'delta'],
              -100, '#ff0000',
              -50, '#ffff00',
              0, '#00ff00',
              50, '#00ffff',
              100, '#0000ff',
            ],
          },
        },
      ],
    };
    const res = fixTaste(style, { taste: 'night-ops' });
    expect(res.applied.some(c => c.ruleId === 'MT001' && c.summary.includes('diverging'))).toBe(true);
    expect(res.after.score).toBe(100);
  });

  it('clamps fill-opacity (MT010), line-width (MT009), line-chroma (MT011), and scale-domain (MT015)', () => {
    const style: StyleDoc = {
      version: 8,
      metadata: { 'maptaste:themes': ['light', 'dark'] },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#e4e0d8' } },
        {
          id: 'terrain-fill',
          type: 'fill',
          paint: {
            'fill-color': [
              'interpolate', ['linear'], ['get', 'elev'],
              0, '#efe8dc',
              500, '#c9cbb8',
              250, '#8b927c',
              1000, '#5c6550',
            ],
            'fill-opacity': 0.96,
          },
        },
        {
          id: 'r1',
          type: 'line',
          paint: { 'line-color': '#cc2222', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 6] },
        },
        { id: 'r2', type: 'line', paint: { 'line-color': '#22aa33', 'line-width': 3.5 } },
        { id: 'r3', type: 'line', paint: { 'line-color': '#2244cc', 'line-width': 1 } },
        { id: 'r4', type: 'line', paint: { 'line-color': '#aa22aa', 'line-width': 1 } },
      ],
    };

    const res = fixTaste(style, { taste: 'terrain-quiet' });
    expect(res.applied.some(c => c.ruleId === 'MT015')).toBe(true);
    expect(res.applied.some(c => c.ruleId === 'MT010')).toBe(true);
    expect(res.applied.some(c => c.ruleId === 'MT009')).toBe(true);
    expect(res.applied.some(c => c.ruleId === 'MT011')).toBe(true);
    expect(res.after.score).toBe(100);
    expect(res.after.findings).toEqual([]);

    // Zoom progression preserved proportionally on r1
    const r1Width = ((res.style.layers as { paint: Record<string, unknown> }[])[2]!.paint['line-width']) as unknown[];
    expect(r1Width[4]).toBeLessThan(r1Width[6] as number);
    expect(r1Width[6]).toBe(1.15);

    // Idempotent
    expect(fixTaste(res.style, { taste: 'terrain-quiet' }).applied).toEqual([]);
  });

  it('does not mutate unresolved expressions (MT014) or hidden layers', () => {
    const unsupported = loadFixture('./fixtures/unsupported-color.json');
    const res = fixTaste(unsupported, { taste: 'ink-paper' });
    expect(res.applied).toEqual([]);
    expect(res.style).toEqual(unsupported);
    expect(res.after.coverage.unresolved).toBeGreaterThan(0);

    const hiddenRainbow: StyleDoc = {
      version: 8,
      metadata: { 'maptaste:themes': ['light', 'dark'] },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#ebe7df' } },
        {
          id: 'hidden',
          type: 'fill',
          layout: { visibility: 'none' },
          paint: {
            'fill-color': ['step', ['get', 'v'], '#ff0000', 1, '#ffff00', 2, '#00ff00', 3, '#0000ff'],
          },
        },
      ],
    };
    const hiddenRes = fixTaste(hiddenRainbow, { taste: 'ink-paper' });
    expect(hiddenRes.applied).toEqual([]);
    expect(hiddenRes.style).toEqual(hiddenRainbow);
  });

  it('improves or preserves score and never increases errors across all 10 eval corpus slop scenarios', () => {
    const scenarios = JSON.parse(
      readFileSync(new URL('../evals/scenarios.json', import.meta.url), 'utf8'),
    ) as { id: string; taste: TasteName; style: StyleDoc }[];

    for (const scenario of scenarios) {
      const res = fixTaste(scenario.style, { taste: scenario.taste });
      expect(res.after.coverage.blockingErrors, scenario.id).toBeLessThanOrEqual(
        res.before.coverage.blockingErrors,
      );
      expect(res.after.score, scenario.id).toBeGreaterThanOrEqual(res.before.score);
      expect(check(res.style, { taste: scenario.taste }), scenario.id).toEqual(res.after);
      // Idempotency
      const second = fixTaste(res.style, { taste: scenario.taste });
      expect(second.applied, `${scenario.id} idempotency`).toEqual([]);
    }
  });

  it('rejects non-object style input', () => {
    expect(() => fixTaste([] as never)).toThrow(/Style must be a JSON object/);
    expect(() => fixTaste(null as never)).toThrow(/Style must be a JSON object/);
  });
});
