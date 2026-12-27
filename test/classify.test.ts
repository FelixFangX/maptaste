import { describe, expect, it } from 'vitest';
import { check, classifyChoropleth, tasteNames, tastes, type StyleDoc } from '../src/index.js';

/** Evaluate a MapLibre `step` expression `['step', ['get', prop], c0, b0, c1, ...]` on one numeric value. */
function evalStep(stepExpr: readonly unknown[], value: number): string {
  let color = stepExpr[2] as string;
  for (let i = 3; i < stepExpr.length; i += 2) {
    const threshold = stepExpr[i] as number;
    if (value >= threshold) color = stepExpr[i + 1] as string;
    else break;
  }
  return color;
}

describe('classifyChoropleth', () => {
  it('computes optimal deterministic Fisher-Jenks natural breaks regardless of input order', () => {
    const clustered = [201, 2, 51, 200, 1, 52, 3, 202, 50];
    const res = classifyChoropleth(clustered, { method: 'jenks', classes: 3, taste: 'civic', property: 'density' });

    expect(res.taste).toBe('civic');
    expect(res.property).toBe('density');
    expect(res.method).toBe('jenks');
    expect(res.classes).toBe(3);
    expect(res.breaks).toEqual([50, 200]);
    expect(res.bins.map(b => b.count)).toEqual([3, 3, 3]);
    expect(res.colors).toHaveLength(3);
    expect(res.stats.min).toBe(1);
    expect(res.stats.max).toBe(202);
    expect(res.stats.median).toBe(51);
    expect(res.stats.count).toBe(9);
    expect(res.stats.uniqueCount).toBe(9);

    // Order-independent determinism
    const reversed = classifyChoropleth([...clustered].reverse(), { method: 'jenks', classes: 3, taste: 'civic', property: 'density' });
    expect(reversed).toEqual(res);

    // MapLibre step expression matches bin counts exactly
    const simulated = new Map<string, number>();
    for (const v of clustered) {
      const c = evalStep(res.stepExpression, v);
      simulated.set(c, (simulated.get(c) ?? 0) + 1);
    }
    for (const bin of res.bins) {
      expect(simulated.get(bin.color)).toBe(bin.count);
    }
  });

  it('computes balanced quantile breaks and strictly increasing thresholds', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const res = classifyChoropleth(values, { method: 'quantile', classes: 5 });

    expect(res.method).toBe('quantile');
    expect(res.classes).toBe(5);
    expect(res.breaks).toEqual([3, 5, 7, 9]);
    expect(res.bins.map(b => b.count)).toEqual([2, 2, 2, 2, 2]);
    expect(res.warnings).toEqual([]);
  });

  it('computes equal interval breaks accurately', () => {
    const values = [0, 10, 25, 40, 55, 75, 100];
    const res = classifyChoropleth(values, { method: 'equal', classes: 4 });

    expect(res.method).toBe('equal');
    expect(res.classes).toBe(4);
    expect(res.breaks).toEqual([25, 50, 75]);
    expect(res.bins.reduce((sum, b) => sum + b.count, 0)).toBe(values.length);
    for (let i = 1; i < res.breaks.length; i++) {
      expect(res.breaks[i]!).toBeGreaterThan(res.breaks[i - 1]!);
    }
  });

  it('clamps classes to 2..9 and warns when classes exceed taste maxFillStops', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    const low = classifyChoropleth(values, { classes: 1 });
    expect(low.requestedClasses).toBe(2);
    expect(low.classes).toBe(2);

    const high = classifyChoropleth(values, { classes: 20, taste: 'editorial' });
    expect(high.requestedClasses).toBe(9);
    expect(high.classes).toBe(9);
    expect(high.colors).toHaveLength(9);
    expect(high.breaks).toHaveLength(8);
    expect(high.warnings.some(w => w.includes('editorial caps choropleth fills at 4'))).toBe(true);
  });

  it('detects heavy tails, extreme outliers, and zero-inflated distributions with warnings', () => {
    const heavyTail = [1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 500];
    const tailRes = classifyChoropleth(heavyTail, { method: 'jenks', classes: 4 });
    expect(tailRes.stats.skewness).toBeGreaterThan(1.5);
    expect(tailRes.warnings.some(w => /Heavy-tailed/i.test(w))).toBe(true);

    const zeroInflated = [0, 0, 0, 0, 0, 0, 2, 5, 10, 25];
    const zeroRes = classifyChoropleth(zeroInflated, { method: 'quantile', classes: 5 });
    expect(zeroRes.stats.zeroFraction).toBe(0.6);
    expect(zeroRes.warnings.some(w => /Zero-inflated/i.test(w))).toBe(true);
    // Breaks remain strictly increasing despite heavy ties
    for (let i = 1; i < zeroRes.breaks.length; i++) {
      expect(zeroRes.breaks[i]!).toBeGreaterThan(zeroRes.breaks[i - 1]!);
    }
  });

  it('handles constant, single-value, and few-unique-value arrays gracefully', () => {
    const single = classifyChoropleth([42]);
    expect(single.classes).toBe(1);
    expect(single.breaks).toEqual([]);
    expect(single.bins).toHaveLength(1);
    expect(single.bins[0]!.count).toBe(1);
    expect(single.warnings.some(w => /identical/i.test(w))).toBe(true);
    expect(single.stepExpression).toEqual(['step', ['get', 'value'], single.colors[0]]);

    const constant = classifyChoropleth([7, 7, 7, 7]);
    expect(constant.classes).toBe(1);
    expect(constant.breaks).toEqual([]);
    expect(constant.bins[0]!.count).toBe(4);
    expect(constant.stats.skewness).toBe(0);

    const fewUnique = classifyChoropleth([10, 10, 20, 30, 30], { classes: 5, method: 'jenks' });
    expect(fewUnique.classes).toBe(3);
    expect(fewUnique.breaks).toEqual([20, 30]);
    expect(fewUnique.bins.map(b => b.count)).toEqual([2, 1, 2]);
    expect(fewUnique.warnings.some(w => /Only 3 unique values/i.test(w))).toBe(true);
  });

  it('emits MapLibre step and null-safe case expressions that pass maptaste check across all 6 tastes', () => {
    const values = [-25, -10, 0, 5, 12, 18, 27, 45, 63, 88, 120, 150];
    for (const tasteName of tasteNames) {
      const taste = tastes[tasteName];
      const maxForCase = Math.max(2, taste.composition.maxFillStops - 1);
      const res = classifyChoropleth(values, { taste: tasteName, classes: maxForCase, property: 'metric' });

      expect(res.expression[0]).toBe('case');
      expect(res.expression[1]).toEqual(['==', ['get', 'metric'], null]);
      expect(res.expression[2]).toBe(res.noDataColor);
      expect(res.expression[3]).toEqual(res.stepExpression);

      const ground = taste.composition.ground === 'dark' ? taste.tokens.void : taste.tokens.paper;
      const style: StyleDoc = {
        version: 8,
        metadata: { 'maptaste:themes': ['light', 'dark'] },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': ground } },
          {
            id: 'choropleth',
            type: 'fill',
            paint: {
              'fill-color': res.expression,
              ...(taste.composition.fillOpacityMax != null ? { 'fill-opacity': 0.72 } : {}),
            },
          },
        ],
      };

      const report = check(style, { taste: tasteName });
      expect(report.findings, `${tasteName}: ${JSON.stringify(report.findings)}`).toEqual([]);
      expect(report.score, tasteName).toBe(100);
    }
  });

  it('validates invalid arguments cleanly', () => {
    expect(() => classifyChoropleth([] as number[])).toThrow(/at least one finite number/);
    expect(() => classifyChoropleth([NaN, Infinity])).toThrow(/at least one finite number/);
    expect(() => classifyChoropleth('bad' as never)).toThrow(/array of numbers/);
    expect(() => classifyChoropleth([1, 2, 3], { method: 'kmeans' as never })).toThrow(/Unknown classification method/);
    expect(() => classifyChoropleth([1, 2, 3], { taste: 'nope' as never })).toThrow(/Unknown taste/);
    expect(() => classifyChoropleth([1, 2, 3], { property: '  ' })).toThrow(/non-empty string/);
  });
});
