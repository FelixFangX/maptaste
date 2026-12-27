import { sampleTasteRamp } from './classify.js';
import { check } from './engine.js';
import { backgroundColor, readPaint } from './rules/read.js';
import {
  contrast,
  layers,
  luminance,
  object,
  painted,
  rgb,
  saturatedHues,
  saturation,
  shown,
} from './rules/utils.js';
import { resolveTaste, tastes, type Taste } from './tastes.js';
import type { CheckOptions, CheckResult, StyleDoc, TasteName } from './types.js';

export interface FixChange {
  ruleId: string;
  path: string;
  summary: string;
}

export interface FixResult {
  style: StyleDoc;
  applied: FixChange[];
  before: CheckResult;
  after: CheckResult;
  taste: TasteName;
}

function deepClone<T>(value: T, seen = new WeakMap<object, unknown>()): T {
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value) as T;
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const entry of value) copy.push(deepClone(entry, seen));
    return copy as T;
  }
  const copy: Record<string, unknown> = {};
  seen.set(value, copy);
  for (const [key, entry] of Object.entries(value)) copy[key] = deepClone(entry, seen);
  return copy as T;
}

function rgbToHex(r: number, g: number, b: number): string {
  const ch = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const offset = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return rgbToHex(r + offset, g + offset, b + offset);
}

/** Reduce a color's HSL saturation to <= maxSat while preserving its hue and lightness. */
function desaturateTo(color: string, maxSat: number): string {
  const channels = rgb(color);
  if (!channels) return color;
  const [r, g, b] = channels as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return rgbToHex(r, g, b);
  const currentSat = d / (1 - Math.abs(2 * l - 1));
  if (currentSat <= maxSat) return color;
  const h = (
    max === r ? ((g - b) / d + 6) % 6
      : max === g ? (b - r) / d + 2
        : (r - g) / d + 4
  ) * 60;

  let target = Math.max(0, Math.min(currentSat, maxSat - 0.015));
  let candidate = hslToHex(h, target, l);
  while (target > 0 && (saturation(candidate) ?? 0) > maxSat) {
    target = Math.max(0, target - 0.02);
    candidate = hslToHex(h, target, l);
  }
  return candidate;
}

function oneDirection(values: readonly number[]): boolean {
  let sign = 0;
  for (let i = 1; i < values.length; i++) {
    const delta = values[i]! - values[i - 1]!;
    if (Math.abs(delta) < 0.008) continue;
    const next = Math.sign(delta);
    if (sign && next !== sign) return false;
    sign = next;
  }
  return true;
}

function worstContrast(text: readonly string[], partners: readonly string[]): number | undefined {
  let low: number | undefined;
  for (const ink of text) {
    for (const ground of partners) {
      const ratio = contrast(ink, ground);
      if (ratio === undefined) return undefined;
      if (low === undefined || ratio < low) low = ratio;
    }
  }
  return low;
}

function isRampExpression(value: unknown): boolean {
  if (!Array.isArray(value) || typeof value[0] !== 'string') return false;
  const op = value[0];
  return op === 'interpolate' || op === 'interpolate-hcl' || op === 'interpolate-lab' || op === 'step';
}

function mapColorLeaves(
  value: unknown,
  fn: (color: string, index: number) => string,
  state = { index: 0 },
  depth = 0,
): unknown {
  if (depth > 6) return value;
  if (typeof value === 'string' && rgb(value)) {
    const next = fn(value, state.index);
    state.index += 1;
    return next;
  }
  if (!Array.isArray(value) || typeof value[0] !== 'string') return value;
  const op = value[0];
  if (op === 'interpolate' || op === 'interpolate-hcl' || op === 'interpolate-lab') {
    if (value.length < 5 || (value.length - 3) % 2 !== 0) return value;
    const copy = [...value];
    for (let i = 3; i < copy.length; i += 2) {
      copy[i + 1] = mapColorLeaves(copy[i + 1], fn, state, depth + 1);
    }
    return copy;
  }
  if (op === 'step') {
    if (value.length < 3 || (value.length - 3) % 2 !== 0) return value;
    const copy = [...value];
    copy[2] = mapColorLeaves(copy[2], fn, state, depth + 1);
    for (let i = 3; i < copy.length; i += 2) {
      copy[i + 1] = mapColorLeaves(copy[i + 1], fn, state, depth + 1);
    }
    return copy;
  }
  if (op === 'match') {
    if (value.length < 4 || (value.length - 3) % 2 !== 0) return value;
    const copy = [...value];
    for (let i = 2; i < copy.length - 1; i += 2) {
      copy[i + 1] = mapColorLeaves(copy[i + 1], fn, state, depth + 1);
    }
    copy[copy.length - 1] = mapColorLeaves(copy[copy.length - 1], fn, state, depth + 1);
    return copy;
  }
  if (op === 'case') {
    if (value.length < 4 || value.length % 2 !== 0) return value;
    const copy = [...value];
    for (let i = 1; i < copy.length - 1; i += 2) {
      copy[i + 1] = mapColorLeaves(copy[i + 1], fn, state, depth + 1);
    }
    copy[copy.length - 1] = mapColorLeaves(copy[copy.length - 1], fn, state, depth + 1);
    return copy;
  }
  if (op === 'coalesce') {
    if (value.length < 2) return value;
    const copy = [...value];
    copy[1] = mapColorLeaves(copy[1], fn, state, depth + 1);
    return copy;
  }
  if (op === 'literal' && value.length === 2) {
    return ['literal', mapColorLeaves(value[1], fn, state, depth + 1)];
  }
  return value;
}

function mapNumberLeaves(
  value: unknown,
  fn: (num: number) => number,
  depth = 0,
): unknown {
  if (depth > 6) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return fn(value);
  if (!Array.isArray(value) || typeof value[0] !== 'string') return value;
  const op = value[0];
  if (op === 'interpolate' || op === 'interpolate-hcl' || op === 'interpolate-lab') {
    if (value.length < 5 || (value.length - 3) % 2 !== 0) return value;
    const copy = [...value];
    for (let i = 3; i < copy.length; i += 2) {
      copy[i + 1] = mapNumberLeaves(copy[i + 1], fn, depth + 1);
    }
    return copy;
  }
  if (op === 'step') {
    if (value.length < 3 || (value.length - 3) % 2 !== 0) return value;
    const copy = [...value];
    copy[2] = mapNumberLeaves(copy[2], fn, depth + 1);
    for (let i = 3; i < copy.length; i += 2) {
      copy[i + 1] = mapNumberLeaves(copy[i + 1], fn, depth + 1);
    }
    return copy;
  }
  if (op === 'match') {
    if (value.length < 4 || (value.length - 3) % 2 !== 0) return value;
    const copy = [...value];
    for (let i = 2; i < copy.length - 1; i += 2) {
      copy[i + 1] = mapNumberLeaves(copy[i + 1], fn, depth + 1);
    }
    copy[copy.length - 1] = mapNumberLeaves(copy[copy.length - 1], fn, depth + 1);
    return copy;
  }
  if (op === 'case') {
    if (value.length < 4 || value.length % 2 !== 0) return value;
    const copy = [...value];
    for (let i = 1; i < copy.length - 1; i += 2) {
      copy[i + 1] = mapNumberLeaves(copy[i + 1], fn, depth + 1);
    }
    copy[copy.length - 1] = mapNumberLeaves(copy[copy.length - 1], fn, depth + 1);
    return copy;
  }
  if (op === 'coalesce') {
    if (value.length < 2) return value;
    const copy = [...value];
    copy[1] = mapNumberLeaves(copy[1], fn, depth + 1);
    return copy;
  }
  if (op === 'literal' && value.length === 2) {
    return ['literal', mapNumberLeaves(value[1], fn, depth + 1)];
  }
  return value;
}

/** Sort strictly distinct unsorted numeric stops in interpolate/step expressions ascending. */
function sortDistinctStops(value: unknown, depth = 0): { value: unknown; changed: boolean } {
  if (depth > 6 || !Array.isArray(value) || typeof value[0] !== 'string') {
    return { value, changed: false };
  }
  const op = value[0];
  if (op === 'interpolate' || op === 'interpolate-hcl' || op === 'interpolate-lab' || op === 'step') {
    const minLen = op === 'step' ? 5 : 5;
    if (value.length < minLen || (value.length - 3) % 2 !== 0) return { value, changed: false };
    const pairs: { stop: number; output: unknown }[] = [];
    let changed = false;
    for (let i = 3; i < value.length; i += 2) {
      const stop = value[i];
      if (typeof stop !== 'number' || !Number.isFinite(stop)) return { value, changed: false };
      const nested = sortDistinctStops(value[i + 1], depth + 1);
      if (nested.changed) changed = true;
      pairs.push({ stop, output: nested.value });
    }
    const copy = [...value];
    if (op === 'step') {
      const nestedDefault = sortDistinctStops(copy[2], depth + 1);
      if (nestedDefault.changed) {
        copy[2] = nestedDefault.value;
        changed = true;
      }
    }
    const uniqueStops = new Set(pairs.map(p => p.stop));
    let unsorted = false;
    for (let i = 1; i < pairs.length; i++) {
      if (!(pairs[i]!.stop > pairs[i - 1]!.stop)) {
        unsorted = true;
        break;
      }
    }
    if (unsorted && uniqueStops.size === pairs.length) {
      pairs.sort((a, b) => a.stop - b.stop);
      changed = true;
    }
    if (!changed) return { value, changed: false };
    for (let i = 0; i < pairs.length; i++) {
      copy[3 + i * 2] = pairs[i]!.stop;
      copy[4 + i * 2] = pairs[i]!.output;
    }
    return { value: copy, changed: true };
  }
  if (op === 'case' && value.length >= 4 && value.length % 2 === 0) {
    const copy = [...value];
    let changed = false;
    for (let i = 1; i < copy.length - 1; i += 2) {
      const nested = sortDistinctStops(copy[i + 1], depth + 1);
      if (nested.changed) { copy[i + 1] = nested.value; changed = true; }
    }
    const last = sortDistinctStops(copy[copy.length - 1], depth + 1);
    if (last.changed) { copy[copy.length - 1] = last.value; changed = true; }
    return { value: changed ? copy : value, changed };
  }
  if (op === 'match' && value.length >= 4 && (value.length - 3) % 2 === 0) {
    const copy = [...value];
    let changed = false;
    for (let i = 2; i < copy.length - 1; i += 2) {
      const nested = sortDistinctStops(copy[i + 1], depth + 1);
      if (nested.changed) { copy[i + 1] = nested.value; changed = true; }
    }
    const last = sortDistinctStops(copy[copy.length - 1], depth + 1);
    if (last.changed) { copy[copy.length - 1] = last.value; changed = true; }
    return { value: changed ? copy : value, changed };
  }
  return { value, changed: false };
}

function ensureBag(layer: Record<string, unknown>, where: 'paint' | 'layout'): Record<string, unknown> {
  const existing = layer[where];
  if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
    return existing as Record<string, unknown>;
  }
  const created: Record<string, unknown> = {};
  layer[where] = created;
  return created;
}

const DOMAIN_WATCHED: { where: 'paint' | 'layout'; types: readonly string[]; keys: readonly string[] }[] = [
  {
    where: 'paint',
    types: ['background', 'fill', 'fill-extrusion', 'line', 'symbol'],
    keys: [
      'background-color', 'background-opacity', 'fill-color', 'fill-extrusion-color',
      'fill-opacity', 'line-color', 'line-width', 'line-opacity',
      'text-color', 'text-halo-color', 'text-halo-width',
    ],
  },
  { where: 'layout', types: ['symbol'], keys: ['text-size'] },
];

function fixScaleDomains(style: StyleDoc, applied: FixChange[]): void {
  const list = layers(style);
  list.forEach((layer, index) => {
    if (!painted(layer)) return;
    const type = typeof layer.type === 'string' ? layer.type : '';
    for (const group of DOMAIN_WATCHED) {
      if (!group.types.includes(type)) continue;
      const bag = group.where === 'paint' ? object(layer.paint) : object(layer.layout);
      for (const key of group.keys) {
        if (!(key in bag)) continue;
        const path = `layers[${index}].${group.where}.${key}`;
        const beforeRead = readPaint(bag[key]);
        if (beforeRead.domain === 'unsorted') {
          const sorted = sortDistinctStops(bag[key]);
          if (sorted.changed) {
            ensureBag(layer, group.where)[key] = sorted.value;
            applied.push({
              ruleId: 'MT015',
              path,
              summary: 'sorted stops in ascending order',
            });
          }
        }
        const read = readPaint(object(layer[group.where])[key]);
        if (read.state !== 'known' || read.numbers.length === 0 || read.colors.length > 0) continue;
        const isOpacity = key.endsWith('opacity');
        const isNonNegative = key === 'line-width' || key === 'text-size' || key === 'text-halo-width';
        if (isOpacity && read.numbers.some(v => v < 0 || v > 1)) {
          ensureBag(layer, group.where)[key] = mapNumberLeaves(
            object(layer[group.where])[key],
            v => Math.min(1, Math.max(0, v)),
          );
          applied.push({
            ruleId: 'MT015',
            path,
            summary: `clamped ${key} to 0–1`,
          });
        } else if (isNonNegative && read.numbers.some(v => v < 0)) {
          ensureBag(layer, group.where)[key] = mapNumberLeaves(
            object(layer[group.where])[key],
            v => Math.max(0, v),
          );
          applied.push({
            ruleId: 'MT015',
            path,
            summary: `clamped negative ${key} to >= 0`,
          });
        }
      }
    }
  });
}

function fixGround(style: StyleDoc, taste: Taste, applied: FixChange[]): void {
  const c = taste.composition;
  const bg = backgroundColor(style);
  if (bg.state !== 'known' || bg.colors.length === 0) return;
  const lights = bg.colors
    .map(color => luminance(color))
    .filter((y): y is number => y !== undefined);
  if (lights.length !== bg.colors.length) return;

  const fails = c.ground === 'dark'
    ? lights.some(y => y > c.groundMaxL)
    : c.ground === 'muted'
      ? lights.some(y => y < c.groundMinL || y > c.groundMaxL)
      : lights.some(y => y < c.groundMinL);
  if (!fails) return;

  const list = layers(style);
  const index = list.findIndex(item => item.type === 'background' && painted(item));
  if (index < 0) return;
  const groundColor = c.ground === 'dark' ? taste.tokens.void : taste.tokens.paper;
  ensureBag(list[index]!, 'paint')['background-color'] = groundColor;
  applied.push({
    ruleId: 'MT005',
    path: `layers[${index}].paint.background-color`,
    summary: `set background-color to ${taste.id} ground ${groundColor}`,
  });
}

function fixFills(style: StyleDoc, taste: Taste, applied: FixChange[]): void {
  const c = taste.composition;
  const list = layers(style);
  list.forEach((layer, index) => {
    if (!painted(layer)) return;
    const key = layer.type === 'fill'
      ? 'fill-color'
      : layer.type === 'fill-extrusion'
        ? 'fill-extrusion-color'
        : '';
    if (!key) return;
    const paint = object(layer.paint);
    const raw = paint[key];
    const read = readPaint(raw);
    if (read.state !== 'known' || read.colors.length === 0) return;

    const path = `layers[${index}].paint.${key}`;
    const hueSectors = new Set(
      read.colors.flatMap(item => saturatedHues(item)).map(hue => Math.floor(hue / 60)),
    );
    const isRainbow = hueSectors.size >= 4;
    const peakSat = read.colors.reduce((max, color) => Math.max(max, saturation(color) ?? 0), 0);
    const overSat = peakSat > c.maxFillSaturation;
    const uniqueCount = new Set(read.colors.map(color => color.toLowerCase())).size;
    const lights = read.colors.map(luminance).filter((v): v is number => v !== undefined);
    const tooMany = uniqueCount > c.maxFillStops;
    const nonMonotonic = c.monotonicLightness && lights.length >= 3 && !oneDirection(lights);

    if (!isRainbow && !overSat && !tooMany && !nonMonotonic) return;

    const isRamp = isRampExpression(raw);
    if (isRainbow || tooMany || nonMonotonic || (overSat && isRamp)) {
      const stopsSpanZero = Boolean(
        read.stops && read.stops.length >= 2 && read.stops[0]! < 0 && read.stops[read.stops.length - 1]! > 0,
      );
      const baseRamp = stopsSpanZero && taste.tokens.diverging
        ? taste.tokens.diverging
        : taste.tokens.sequential;
      const slotCount = read.colors.length;
      const distinctCount = Math.max(1, Math.min(slotCount, c.maxFillStops));
      const ramp = sampleTasteRamp(baseRamp, distinctCount);
      const replaced = mapColorLeaves(raw, (_color, idx) => {
        const rampIdx = slotCount <= 1 ? 0 : Math.min(distinctCount - 1, Math.floor((idx * distinctCount) / slotCount));
        return ramp[rampIdx]!;
      });
      ensureBag(layer, 'paint')[key] = replaced;

      const scaleKind = stopsSpanZero && taste.tokens.diverging ? 'diverging' : 'sequential';
      if (isRainbow) {
        applied.push({
          ruleId: 'MT001',
          path,
          summary: `replaced rainbow choropleth ramp with ${taste.id} ${scaleKind} ramp (${distinctCount} colors)`,
        });
      }
      if (overSat && !isRainbow) {
        applied.push({
          ruleId: 'MT006',
          path,
          summary: `replaced over-saturated fill ramp with ${taste.id} ${scaleKind} ramp`,
        });
      }
      if ((tooMany || nonMonotonic) && !isRainbow) {
        applied.push({
          ruleId: 'MT007',
          path,
          summary: `aligned fill ramp to ${taste.id} ${scaleKind} discipline (${distinctCount} classes)`,
        });
      }
      return;
    }

    // Solid fill or non-ramp match/case violating saturation only: preserve hue & lightness.
    const desaturated = mapColorLeaves(raw, color =>
      (saturation(color) ?? 0) > c.maxFillSaturation ? desaturateTo(color, c.maxFillSaturation) : color,
    );
    ensureBag(layer, 'paint')[key] = desaturated;
    applied.push({
      ruleId: 'MT006',
      path,
      summary: `desaturated ${key} to <= ${c.maxFillSaturation} for ${taste.id}`,
    });
  });
}

function fixFillOpacity(style: StyleDoc, taste: Taste, applied: FixChange[]): void {
  const cap = taste.composition.fillOpacityMax;
  if (cap == null) return;
  const list = layers(style);
  list.forEach((layer, index) => {
    if (!painted(layer) || layer.type !== 'fill') return;
    const raw = object(layer.paint)['fill-opacity'];
    const read = readPaint(raw);
    if (read.state === 'unknown') return;
    if (read.state === 'known' && (read.numbers.length === 0 || read.numbers.some(v => v < 0 || v > 1) || read.colors.length > 0)) {
      return;
    }
    const maxOpacity = read.state === 'absent' ? 1 : Math.max(...read.numbers);
    if (maxOpacity <= cap) return;
    const path = `layers[${index}].paint.fill-opacity`;
    if (read.state === 'absent' || typeof raw === 'number') {
      ensureBag(layer, 'paint')['fill-opacity'] = cap;
    } else {
      ensureBag(layer, 'paint')['fill-opacity'] = mapNumberLeaves(raw, v => Math.min(cap, v));
    }
    applied.push({
      ruleId: 'MT010',
      path,
      summary: `clamped fill-opacity from ${shown(maxOpacity)} to <= ${cap} for ${taste.id}`,
    });
  });
}

function fixLineWeights(style: StyleDoc, taste: Taste, applied: FixChange[]): void {
  const cap = taste.composition.maxLineWidth;
  const list = layers(style);
  list.forEach((layer, index) => {
    if (!painted(layer) || layer.type !== 'line') return;
    const raw = object(layer.paint)['line-width'];
    const read = readPaint(raw);
    if (read.state === 'unknown') return;
    if (read.state === 'known' && (read.numbers.length === 0 || read.numbers.some(v => v < 0) || read.colors.length > 0)) {
      return;
    }
    const maxWidth = read.state === 'absent' ? 1 : Math.max(...read.numbers);
    if (maxWidth <= cap) return;
    const path = `layers[${index}].paint.line-width`;
    if (read.state === 'absent' || typeof raw === 'number') {
      ensureBag(layer, 'paint')['line-width'] = cap;
    } else {
      const scale = cap / maxWidth;
      ensureBag(layer, 'paint')['line-width'] = mapNumberLeaves(raw, v =>
        Math.min(cap, Math.round(v * scale * 1000) / 1000),
      );
    }
    applied.push({
      ruleId: 'MT009',
      path,
      summary: `capped line-width from ${shown(maxWidth)} to <= ${cap} for ${taste.id}`,
    });
  });
}

function fixLineChroma(style: StyleDoc, taste: Taste, applied: FixChange[]): void {
  const cap = taste.composition.maxLineHues;
  const list = layers(style);
  const allSectors = new Set<number>();
  for (const layer of list) {
    if (!painted(layer) || layer.type !== 'line') continue;
    const read = readPaint(object(layer.paint)['line-color']);
    if (read.state !== 'known') continue;
    for (const hue of read.colors.flatMap(color => saturatedHues(color))) {
      allSectors.add(Math.floor(hue / 60));
    }
  }
  if (allSectors.size <= cap) return;

  const inkSectors = new Set(saturatedHues(taste.tokens.ink).map(h => Math.floor(h / 60)));
  const fallbackColor = inkSectors.size <= cap ? taste.tokens.ink : taste.tokens.void;
  const fallbackSectors = new Set(saturatedHues(fallbackColor).map(h => Math.floor(h / 60)));
  const keptSectors = new Set<number>(fallbackSectors);

  list.forEach((layer, index) => {
    if (!painted(layer) || layer.type !== 'line') return;
    const raw = object(layer.paint)['line-color'];
    const read = readPaint(raw);
    if (read.state !== 'known' || read.colors.length === 0) return;

    const layerSectors = new Set(read.colors.flatMap(color => saturatedHues(color)).map(h => Math.floor(h / 60)));
    const union = new Set([...keptSectors, ...layerSectors]);
    if (union.size <= cap) {
      for (const s of layerSectors) keptSectors.add(s);
      return;
    }

    const updated = mapColorLeaves(raw, color => {
      const hues = saturatedHues(color).map(h => Math.floor(h / 60));
      if (hues.length === 0 || hues.every(s => keptSectors.has(s))) return color;
      return fallbackColor;
    });
    ensureBag(layer, 'paint')['line-color'] = updated;
    applied.push({
      ruleId: 'MT011',
      path: `layers[${index}].paint.line-color`,
      summary: `reassigned excess line hue to ${fallbackColor} (cap ${cap} hues for ${taste.id})`,
    });
  });
}

function fixLabelContrast(style: StyleDoc, taste: Taste, applied: FixChange[]): void {
  const minimum = taste.composition.contrastMin;
  const bg = backgroundColor(style);
  const list = layers(style);

  list.forEach((layer, index) => {
    if (!painted(layer) || layer.type !== 'symbol' || !object(layer.layout)['text-field']) return;
    const paint = object(layer.paint);
    const text = readPaint(paint['text-color'] === undefined ? '#000000' : paint['text-color']);
    const width = readPaint(paint['text-halo-width']);
    const halo = readPaint(paint['text-halo-color']);
    if (text.state !== 'known' || text.colors.length === 0) return;
    if (width.state === 'unknown') return;
    const widths = width.state === 'absent' ? [0] : width.numbers;
    if (widths.length === 0 || widths.some(v => v < 0)) return;
    const haloOn = widths.some(v => v > 0);
    const haloOff = widths.some(v => v <= 0);
    if (haloOn && haloOff) return;

    let partners: readonly string[] | undefined;
    if (haloOn) {
      if (halo.state === 'unknown') return;
      if (halo.state !== 'known' || halo.colors.length === 0) {
        if (bg.state !== 'known') return;
        partners = bg.colors;
      } else {
        partners = halo.colors;
      }
    } else if (bg.state === 'known') {
      partners = bg.colors;
    }
    if (!partners) return;

    const ratio = worstContrast(text.colors, partners);
    if (ratio === undefined || ratio >= minimum) return;

    const targetPaint = ensureBag(layer, 'paint');
    const path = `layers[${index}].paint`;
    const haloRatio = worstContrast(text.colors, [taste.tokens.halo]);
    if (haloRatio !== undefined && haloRatio >= minimum) {
      targetPaint['text-halo-color'] = taste.tokens.halo;
      if (!haloOn) targetPaint['text-halo-width'] = 1.25;
      applied.push({
        ruleId: 'MT002',
        path,
        summary: `set text-halo-color to ${taste.tokens.halo}${haloOn ? '' : ' with halo width 1.25'} for ${taste.id} contrast`,
      });
    } else {
      targetPaint['text-color'] = taste.tokens.ink;
      targetPaint['text-halo-color'] = taste.tokens.halo;
      if (!haloOn) targetPaint['text-halo-width'] = 1.25;
      applied.push({
        ruleId: 'MT002',
        path,
        summary: `set text-color to ${taste.tokens.ink} and text-halo-color to ${taste.tokens.halo} for ${taste.id} contrast`,
      });
    }
  });
}

/**
 * Pure, deterministic, non-destructive mechanical autofix for safe MapLibre style violations.
 * Never fabricates data, deletes layers, or mutates unresolved expressions; semantic/structural
 * issues remain in `after.findings`.
 */
export function fixTaste(style: StyleDoc, options: CheckOptions | TasteName = {}): FixResult {
  if (!style || typeof style !== 'object' || Array.isArray(style)) {
    throw new TypeError('Style must be a JSON object');
  }
  const checkOptions: CheckOptions = typeof options === 'string' ? { taste: options } : options;
  const tasteName = resolveTaste(checkOptions);
  const taste = tastes[tasteName];
  const before = check(style, checkOptions);
  const fixed = deepClone(style);
  const applied: FixChange[] = [];

  fixScaleDomains(fixed, applied);
  fixGround(fixed, taste, applied);
  fixFills(fixed, taste, applied);
  fixFillOpacity(fixed, taste, applied);
  fixLineWeights(fixed, taste, applied);
  fixLineChroma(fixed, taste, applied);
  fixLabelContrast(fixed, taste, applied);

  const after = check(fixed, checkOptions);
  return { style: fixed, applied, before, after, taste: tasteName };
}
