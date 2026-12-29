import badStyle from '../../test/fixtures/bad-style.json';
import { classifyChoropleth, type ClassificationMethod } from '../../src/classify.js';
import { fixTaste, type FixChange } from '../../src/fix.js';
import type { StyleDoc, TasteName } from '../../src/types.js';
import { tr, type Lang } from './locale.js';

// Skewed urban density sample (persons/ha) — exercises Jenks vs Quantile vs Equal differences.
const SAMPLE_VALUES = [4, 8, 12, 15, 22, 29, 41, 58, 95, 140, 210, 380] as const;
const SAMPLE_PROPERTY = 'density';

function extractRampColors(style: StyleDoc): string[] {
  const layers = Array.isArray(style.layers) ? style.layers : [];
  const fillLayer = layers.find(
    layer => layer && typeof layer === 'object' && (layer as Record<string, unknown>).type === 'fill',
  ) as Record<string, unknown> | undefined;
  const paint = fillLayer?.paint as Record<string, unknown> | undefined;
  const expr = paint?.['fill-color'];
  if (!Array.isArray(expr)) return [];
  const colors: string[] = [];
  for (const item of expr) {
    if (typeof item === 'string' && item.startsWith('#')) colors.push(item);
  }
  return colors;
}

function extractBackground(style: StyleDoc): string {
  const layers = Array.isArray(style.layers) ? style.layers : [];
  const bg = layers.find(
    layer => layer && typeof layer === 'object' && (layer as Record<string, unknown>).type === 'background',
  ) as Record<string, unknown> | undefined;
  const paint = bg?.paint as Record<string, unknown> | undefined;
  return typeof paint?.['background-color'] === 'string' ? paint['background-color'] : '#ffffff';
}

function extractFirstLabel(style: StyleDoc): { color: string; halo?: string } {
  const layers = Array.isArray(style.layers) ? style.layers : [];
  const sym = layers.find(
    layer => layer && typeof layer === 'object' && (layer as Record<string, unknown>).type === 'symbol',
  ) as Record<string, unknown> | undefined;
  const paint = sym?.paint as Record<string, unknown> | undefined;
  return {
    color: typeof paint?.['text-color'] === 'string' ? paint['text-color'] : '#000000',
    halo: typeof paint?.['text-halo-color'] === 'string' ? paint['text-halo-color'] : undefined,
  };
}

function groupChanges(changes: readonly FixChange[]): { ruleId: string; count: number; summary: string; path: string }[] {
  const grouped: { ruleId: string; count: number; summary: string; path: string }[] = [];
  for (const change of changes) {
    const existing = grouped.find(item => item.ruleId === change.ruleId && item.summary === change.summary);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.push({ ruleId: change.ruleId, count: 1, summary: change.summary, path: change.path });
    }
  }
  return grouped;
}

function renderSwatches(container: HTMLElement, colors: readonly string[]) {
  container.replaceChildren();
  for (const color of colors) {
    const swatch = document.createElement('i');
    swatch.style.background = color;
    swatch.title = color;
    container.append(swatch);
  }
}

export interface ToolkitController {
  update(taste: TasteName): void;
  setLang(lang: Lang): void;
}

export function initToolkit(initialTaste: TasteName, initialLang: Lang = 'en'): ToolkitController {
  let currentTaste: TasteName = initialTaste;
  let currentLang: Lang = initialLang;
  let method: ClassificationMethod = 'jenks';
  let classes = 5;

  const fixBeforeScore = document.querySelector<HTMLElement>('#fix-before-score')!;
  const fixAfterScore = document.querySelector<HTMLElement>('#fix-after-score')!;
  const fixCount = document.querySelector<HTMLElement>('#fix-count')!;
  const fixBeforeRamp = document.querySelector<HTMLElement>('#fix-before-ramp')!;
  const fixAfterRamp = document.querySelector<HTMLElement>('#fix-after-ramp')!;
  const fixBeforeLabel = document.querySelector<HTMLElement>('#fix-before-label')!;
  const fixAfterLabel = document.querySelector<HTMLElement>('#fix-after-label')!;
  const fixChanges = document.querySelector<HTMLOListElement>('#fix-changes')!;
  const fixCmd = document.querySelector<HTMLElement>('#fix-cmd')!;

  const methodButtons = document.querySelectorAll<HTMLButtonElement>('[data-classify-method]');
  const classButtons = document.querySelectorAll<HTMLButtonElement>('[data-classify-classes]');
  const classifyStats = document.querySelector<HTMLElement>('#classify-stats')!;
  const classifyRamp = document.querySelector<HTMLElement>('#classify-ramp')!;
  const classifyBins = document.querySelector<HTMLOListElement>('#classify-bins')!;
  const classifyWarnings = document.querySelector<HTMLElement>('#classify-warnings')!;
  const classifyExpr = document.querySelector<HTMLElement>('#classify-expr')!;
  const classifyCopy = document.querySelector<HTMLButtonElement>('#copy-classify')!;
  const classifyCmd = document.querySelector<HTMLElement>('#classify-cmd')!;

  function renderFix(taste: TasteName) {
    const input = badStyle as unknown as StyleDoc;
    const result = fixTaste(input, { taste });

    fixBeforeScore.textContent = String(result.before.score);
    fixAfterScore.textContent = String(result.after.score);
    fixCount.textContent = tr(
      currentLang,
      `${result.applied.length} ${result.applied.length === 1 ? 'fix' : 'fixes'} applied`,
      `已应用 ${result.applied.length} 项修复`,
    );

    renderSwatches(fixBeforeRamp, extractRampColors(input));
    renderSwatches(fixAfterRamp, extractRampColors(result.style));

    const beforeBg = extractBackground(input);
    const afterBg = extractBackground(result.style);
    const beforeLabel = extractFirstLabel(input);
    const afterLabel = extractFirstLabel(result.style);

    fixBeforeLabel.style.background = beforeBg;
    fixBeforeLabel.style.color = beforeLabel.color;
    fixBeforeLabel.style.textShadow = 'none';
    fixBeforeLabel.textContent = tr(
      currentLang,
      `Aa · ${beforeLabel.color} on ${beforeBg}`,
      `注记 Aa · ${beforeLabel.color} / 底色 ${beforeBg}`,
    );

    fixAfterLabel.style.background = afterBg;
    fixAfterLabel.style.color = afterLabel.color;
    fixAfterLabel.style.textShadow = afterLabel.halo
      ? `0 0 2px ${afterLabel.halo}, 0 0 2px ${afterLabel.halo}`
      : 'none';
    fixAfterLabel.textContent = tr(
      currentLang,
      `Aa · ${afterLabel.color} on ${afterBg}`,
      `注记 Aa · ${afterLabel.color} / 底色 ${afterBg}`,
    );

    fixChanges.replaceChildren();
    for (const item of groupChanges(result.applied)) {
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'fix-row-head';
      const rule = document.createElement('span');
      rule.className = 'rule';
      rule.textContent = item.ruleId;
      head.append(rule);
      if (item.count > 1) {
        const badge = document.createElement('span');
        badge.className = 'fix-badge';
        badge.textContent = tr(currentLang, `×${item.count} layers`, `×${item.count} 个图层`);
        head.append(badge);
      } else {
        const path = document.createElement('code');
        path.className = 'fix-path';
        path.textContent = item.path;
        head.append(path);
      }
      const desc = document.createElement('p');
      desc.textContent = item.summary;
      li.append(head, desc);
      fixChanges.append(li);
    }

    fixCmd.textContent = `npx maptaste fix style.json --taste ${taste} --write`;
  }

  function renderClassify(taste: TasteName) {
    methodButtons.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.classifyMethod === method));
    });
    classButtons.forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.classifyClasses) === classes));
    });

    const result = classifyChoropleth([...SAMPLE_VALUES], {
      taste,
      method,
      classes,
      property: SAMPLE_PROPERTY,
    });

    classifyStats.textContent = tr(
      currentLang,
      `n=${result.stats.count} · min=${result.stats.min} · median=${result.stats.median} · max=${result.stats.max} · skew=${result.stats.skewness}`,
      `样本 n=${result.stats.count} · 最小 ${result.stats.min} · 中位 ${result.stats.median} · 最大 ${result.stats.max} · 偏度 ${result.stats.skewness}`,
    );

    renderSwatches(classifyRamp, result.colors);

    classifyBins.replaceChildren();
    result.bins.forEach((bin, idx) => {
      const li = document.createElement('li');
      const swatch = document.createElement('i');
      swatch.className = 'bin-swatch';
      swatch.style.background = bin.color;
      const range = document.createElement('span');
      range.className = 'bin-range';
      range.textContent = `[${bin.min}, ${bin.max}${idx === result.bins.length - 1 ? ']' : ')'}`;
      const count = document.createElement('span');
      count.className = 'bin-count';
      count.textContent = `n=${bin.count}`;
      const hex = document.createElement('code');
      hex.className = 'bin-hex';
      hex.textContent = bin.color;
      li.append(swatch, range, count, hex);
      classifyBins.append(li);
    });

    if (result.warnings.length > 0) {
      classifyWarnings.hidden = false;
      classifyWarnings.textContent = result.warnings[0]!;
    } else {
      classifyWarnings.hidden = true;
      classifyWarnings.textContent = '';
    }

    classifyExpr.textContent = JSON.stringify(result.stepExpression);
    classifyCmd.textContent =
      `npx maptaste classify data.geojson --property ${SAMPLE_PROPERTY} --method ${method} --classes ${classes} --taste ${taste}`;
  }

  methodButtons.forEach(button => {
    button.addEventListener('click', () => {
      const next = button.dataset.classifyMethod as ClassificationMethod | undefined;
      if (!next) return;
      method = next;
      renderClassify(currentTaste);
    });
  });

  classButtons.forEach(button => {
    button.addEventListener('click', () => {
      const next = Number(button.dataset.classifyClasses);
      if (!Number.isFinite(next)) return;
      classes = next;
      renderClassify(currentTaste);
    });
  });

  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  classifyCopy.addEventListener('click', async () => {
    const text = classifyExpr.textContent ?? '';
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
    classifyCopy.textContent = copied ? tr(currentLang, 'Copied', '已复制') : tr(currentLang, 'Copy', '复制');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      classifyCopy.textContent = tr(currentLang, 'Copy', '复制');
    }, 1500);
  });

  const controller: ToolkitController = {
    update(taste: TasteName) {
      currentTaste = taste;
      renderFix(taste);
      renderClassify(taste);
    },
    setLang(lang: Lang) {
      currentLang = lang;
      classifyCopy.textContent = tr(currentLang, 'Copy', '复制');
      renderFix(currentTaste);
      renderClassify(currentTaste);
    },
  };

  controller.update(initialTaste);
  return controller;
}
