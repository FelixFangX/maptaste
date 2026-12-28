import { luminance, mixHex, shown } from './rules/utils.js';
import { resolveTaste, tastes, type Taste } from './tastes.js';
import type { PackName, TasteName } from './types.js';

export type ClassificationMethod = 'jenks' | 'quantile' | 'equal';

export interface ClassifyOptions {
  method?: ClassificationMethod;
  classes?: number;
  taste?: TasteName;
  pack?: PackName;
  property?: string;
  noDataColor?: string;
}

export interface ChoroplethBin {
  index: number;
  min: number;
  max: number;
  count: number;
  color: string;
}

export interface ClassifyStats {
  count: number;
  uniqueCount: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  skewness: number;
  zeroFraction: number;
}

export interface ClassifyResult {
  taste: TasteName;
  property: string;
  method: ClassificationMethod;
  requestedMethod: ClassificationMethod;
  classes: number;
  requestedClasses: number;
  breaks: number[];
  colors: string[];
  noDataColor: string;
  bins: ChoroplethBin[];
  stats: ClassifyStats;
  warnings: string[];
  stepExpression: unknown[];
  expression: unknown[];
}

const VALID_METHODS = new Set<ClassificationMethod>(['jenks', 'quantile', 'equal']);

function cleanNumber(value: number): number {
  if (Object.is(value, -0) || value === 0) return 0;
  return Number(value.toPrecision(12));
}

function roundStat(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Math.round(value * 10000) / 10000;
}

/** Sample `count` ordered colors from a taste ramp, interpolating smoothly when `count > colors.length`. */
export function sampleTasteRamp(colors: readonly string[], count: number): string[] {
  if (colors.length === 0) return [];
  if (count <= 1) return [colors[Math.floor(colors.length / 2)]!];
  if (count <= colors.length) {
    return Array.from({ length: count }, (_, i) =>
      colors[Math.round((i * (colors.length - 1)) / (count - 1))]!,
    );
  }
  return Array.from({ length: count }, (_, i) => {
    const pos = (i * (colors.length - 1)) / (count - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(colors.length - 1, Math.ceil(pos));
    return mixHex(colors[lo]!, colors[hi]!, pos - lo);
  });
}

/** Pick a neutral no-data color that matches the taste ground and preserves monotonic lightness with the ramp. */
function defaultNoDataColor(taste: Taste, ramp: readonly string[]): string {
  if (taste.composition.ground === 'dark') return taste.tokens.void;
  const firstL = luminance(ramp[0]) ?? 1;
  const paperL = luminance(taste.tokens.paper) ?? 1;
  if (paperL >= firstL - 0.005) return taste.tokens.paper;
  for (let t = 0.25; t <= 0.9; t += 0.1) {
    const candidate = mixHex(taste.tokens.paper, '#ffffff', t);
    if ((luminance(candidate) ?? 0) >= firstL) return candidate;
  }
  return '#f7f7f7';
}

function percentile(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0]!;
  const pos = p * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

function computeStats(sorted: readonly number[], uniqueCount: number): {
  stats: ClassifyStats;
  iqr: number;
  q1: number;
  q3: number;
  extremeOutliers: number;
} {
  const n = sorted.length;
  const min = sorted[0]!;
  const max = sorted[n - 1]!;
  const median = percentile(sorted, 0.5);
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const iqr = q3 - q1;

  let sum = 0;
  let zeros = 0;
  for (let i = 0; i < n; i++) {
    const v = sorted[i]!;
    sum += v;
    if (v === 0) zeros += 1;
  }
  const mean = sum / n;

  let m2 = 0;
  let m3 = 0;
  for (let i = 0; i < n; i++) {
    const d = sorted[i]! - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
  }
  const variance = m2 / n;
  const stdDev = Math.sqrt(variance);
  const skewness = stdDev > 0 && n >= 3 ? (m3 / n) / (stdDev * stdDev * stdDev) : 0;

  let extremeOutliers = 0;
  if (iqr > 0 && n >= 4) {
    const loFence = q1 - 3 * iqr;
    const hiFence = q3 + 3 * iqr;
    for (let i = 0; i < n; i++) {
      const v = sorted[i]!;
      if (v < loFence || v > hiFence) extremeOutliers += 1;
    }
  }

  return {
    stats: {
      count: n,
      uniqueCount,
      min,
      max,
      mean: roundStat(mean),
      median: roundStat(median),
      stdDev: roundStat(stdDev),
      skewness: roundStat(skewness),
      zeroFraction: roundStat(zeros / n),
    },
    iqr,
    q1,
    q3,
    extremeOutliers,
  };
}

/**
 * Exact Fisher-Jenks natural breaks via divide-and-conquer DP on weighted unique values.
 * Runs in O(k * m log m) where m is the number of unique values, always returning k - 1
 * strictly increasing lower-bound thresholds compatible with MapLibre `step`.
 */
function jenksBreaks(unique: readonly number[], weights: readonly number[], k: number): number[] {
  const m = unique.length;
  if (k <= 1 || m <= 1) return [];
  if (k >= m) return unique.slice(1);

  const shift = unique[0]!;
  const pw = new Float64Array(m + 1);
  const px = new Float64Array(m + 1);
  const px2 = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const w = weights[i]!;
    const x = unique[i]! - shift;
    pw[i + 1] = pw[i]! + w;
    px[i + 1] = px[i]! + w * x;
    px2[i + 1] = px2[i]! + w * x * x;
  }

  const ssd = (a: number, b: number): number => {
    const w = pw[b + 1]! - pw[a]!;
    if (w <= 0) return 0;
    const s = px[b + 1]! - px[a]!;
    const s2 = px2[b + 1]! - px2[a]!;
    const v = s2 - (s * s) / w;
    return v > 0 ? v : 0;
  };

  let prevDp = new Float64Array(m);
  for (let j = 0; j < m; j++) prevDp[j] = ssd(0, j);

  const splits: Int32Array[] = [];
  for (let c = 2; c <= k; c++) {
    const currDp = new Float64Array(m);
    const split = new Int32Array(m);
    currDp.fill(Infinity);

    const solve = (jLo: number, jHi: number, pLo: number, pHi: number): void => {
      if (jLo > jHi) return;
      const jMid = (jLo + jHi) >> 1;
      const lo = Math.max(c - 1, pLo);
      const hi = Math.min(jMid, pHi);
      let bestCost = Infinity;
      let bestP = lo;
      for (let p = lo; p <= hi; p++) {
        const candidate = prevDp[p - 1]! + ssd(p, jMid);
        if (candidate < bestCost) {
          bestCost = candidate;
          bestP = p;
        }
      }
      currDp[jMid] = bestCost;
      split[jMid] = bestP;
      solve(jLo, jMid - 1, pLo, bestP);
      solve(jMid + 1, jHi, bestP, pHi);
    };

    solve(c - 1, m - 1, c - 1, m - 1);
    splits.push(split);
    prevDp = currDp;
  }

  const starts: number[] = new Array(k - 1);
  let end = m - 1;
  for (let c = k; c >= 2; c--) {
    const p = splits[c - 2]![end]!;
    starts[c - 2] = p;
    end = p - 1;
  }
  return starts.map(idx => unique[idx]!);
}

function quantileBreaks(sorted: readonly number[], unique: readonly number[], k: number): number[] {
  const n = sorted.length;
  const min = sorted[0]!;
  const max = sorted[n - 1]!;
  if (k <= 1 || unique.length <= 1) return [];
  const raw: number[] = [];
  for (let c = 1; c < k; c++) {
    const idx = Math.min(n - 1, Math.floor((c * n) / k));
    let candidate = sorted[idx]!;
    if (candidate <= min) candidate = unique[1]!;
    raw.push(candidate);
  }
  const dedup: number[] = [];
  for (const b of raw) {
    if (b > min && b <= max && (dedup.length === 0 || b > dedup[dedup.length - 1]!)) {
      dedup.push(b);
    }
  }
  return dedup;
}

function equalBreaks(min: number, max: number, k: number): number[] {
  if (k <= 1 || max <= min) return [];
  const step = (max - min) / k;
  const out: number[] = [];
  for (let c = 1; c < k; c++) {
    const b = cleanNumber(min + c * step);
    if (b > min && b < max && (out.length === 0 || b > out[out.length - 1]!)) {
      out.push(b);
    }
  }
  return out;
}

function buildBins(
  sorted: readonly number[],
  breaks: readonly number[],
  colors: readonly string[],
): ChoroplethBin[] {
  const k = colors.length;
  const counts = new Array<number>(k).fill(0);
  let bin = 0;
  for (let i = 0; i < sorted.length; i++) {
    const v = sorted[i]!;
    while (bin < breaks.length && v >= breaks[bin]!) bin += 1;
    counts[bin] = counts[bin]! + 1;
  }
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  return colors.map((color, index) => ({
    index,
    min: index === 0 ? min : breaks[index - 1]!,
    max: index === k - 1 ? max : breaks[index]!,
    count: counts[index]!,
    color,
  }));
}

/**
 * Deterministically classify numeric values into choropleth classes and generate
 * ready-to-use MapLibre `step` and null-safe `case` fill-color expressions using a taste ramp.
 */
export function classifyChoropleth(
  values: readonly number[],
  options: ClassifyOptions = {},
): ClassifyResult {
  if (!Array.isArray(values)) throw new TypeError('values must be an array of numbers');

  const requestedMethod: ClassificationMethod = options.method ?? 'jenks';
  if (!VALID_METHODS.has(requestedMethod)) {
    throw new TypeError(`Unknown classification method: ${String(requestedMethod)}`);
  }

  const property = options.property ?? 'value';
  if (typeof property !== 'string' || property.trim().length === 0) {
    throw new TypeError('property must be a non-empty string');
  }

  const rawClasses = options.classes ?? 5;
  if (typeof rawClasses !== 'number' || !Number.isFinite(rawClasses)) {
    throw new TypeError('classes must be a finite number');
  }
  const requestedClasses = Math.max(2, Math.min(9, Math.round(rawClasses)));

  const tasteName = resolveTaste({
    ...(options.taste ? { taste: options.taste } : {}),
    ...(options.pack ? { pack: options.pack } : {}),
  });
  const taste = tastes[tasteName];

  const valid: number[] = [];
  let nonFiniteCount = 0;
  for (const item of values) {
    if (typeof item === 'number' && Number.isFinite(item)) valid.push(item);
    else nonFiniteCount += 1;
  }
  if (valid.length === 0) {
    throw new TypeError('values must contain at least one finite number');
  }

  const sorted = [...valid].sort((a, b) => a - b);
  const unique: number[] = [];
  const weights: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const v = sorted[i]!;
    if (unique.length === 0 || v !== unique[unique.length - 1]) {
      unique.push(v);
      weights.push(1);
    } else {
      weights[weights.length - 1] = weights[weights.length - 1]! + 1;
    }
  }

  const { stats, extremeOutliers } = computeStats(sorted, unique.length);
  const warnings: string[] = [];

  if (nonFiniteCount > 0) {
    warnings.push(`Ignored ${nonFiniteCount} non-finite value${nonFiniteCount === 1 ? '' : 's'} during classification.`);
  }

  let method: ClassificationMethod = requestedMethod;
  let breaks: number[];

  if (unique.length === 1) {
    breaks = [];
    warnings.push('All values are identical; choropleth reduces to a single class.');
  } else {
    const targetClasses = Math.min(requestedClasses, unique.length);
    if (unique.length < requestedClasses) {
      warnings.push(
        `Only ${unique.length} unique values for ${requestedClasses} requested classes; reduced to ${targetClasses} classes.`,
      );
      breaks = unique.slice(1);
    } else if (method === 'jenks') {
      breaks = jenksBreaks(unique, weights, targetClasses);
    } else if (method === 'quantile') {
      breaks = quantileBreaks(sorted, unique, targetClasses);
      if (breaks.length + 1 < targetClasses) {
        warnings.push(
          `Tied values reduced quantile classification from ${targetClasses} to ${breaks.length + 1} classes; consider jenks.`,
        );
      }
    } else {
      breaks = equalBreaks(stats.min, stats.max, targetClasses);
    }
  }

  const classes = breaks.length + 1;

  if (stats.count >= 4 && stats.zeroFraction >= 0.3 && unique.length > 1) {
    warnings.push(
      `Zero-inflated distribution (${Math.round(stats.zeroFraction * 100)}% zeros); consider separating zeros from positive values or using jenks.`,
    );
  }

  if (stats.count >= 4 && unique.length > 2 && (Math.abs(stats.skewness) > 1.5 || extremeOutliers > 0)) {
    const detail = extremeOutliers > 0
      ? `skewness ${shown(stats.skewness)}, ${extremeOutliers} extreme outlier${extremeOutliers === 1 ? '' : 's'}`
      : `skewness ${shown(stats.skewness)}`;
    warnings.push(
      `Heavy-tailed distribution (${detail}); equal intervals may compress most features into one bin — prefer jenks or quantile.`,
    );
  }

  if (classes > taste.composition.maxFillStops) {
    warnings.push(
      `${taste.id} caps choropleth fills at ${taste.composition.maxFillStops} classes (MT007); ${classes} classes produced.`,
    );
  }

  const colors = sampleTasteRamp(taste.tokens.sequential, classes);
  const noDataColor = options.noDataColor ?? defaultNoDataColor(taste, colors);
  const bins = buildBins(sorted, breaks, colors);

  const stepExpression: unknown[] = ['step', ['get', property], colors[0]!];
  for (let i = 0; i < breaks.length; i++) {
    stepExpression.push(breaks[i]!, colors[i + 1]!);
  }
  const expression: unknown[] = [
    'case',
    ['==', ['get', property], null],
    noDataColor,
    stepExpression,
  ];

  return {
    taste: tasteName,
    property,
    method,
    requestedMethod,
    classes,
    requestedClasses,
    breaks,
    colors,
    noDataColor,
    bins,
    stats,
    warnings,
    stepExpression,
    expression,
  };
}
