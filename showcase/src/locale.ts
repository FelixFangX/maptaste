import type { TasteName } from '../../src/types.js';

export type Lang = 'en' | 'zh';

const STORAGE_KEY = 'maptaste-lang';

export function resolveLang(search: string = location.search): Lang {
  const requested = new URLSearchParams(search).get('lang')?.trim().toLowerCase();
  if (requested === 'zh' || requested === 'zh-cn') return 'zh';
  if (requested === 'en') return 'en';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'zh') return 'zh';
  } catch {
    /* storage may be unavailable */
  }
  return 'en';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* ignore storage errors */
  }
}

export const copy: Record<string, [string, string]> = {
  skip: ['Skip to content', '跳至正文'],
  navTools: ['Tools', '工具'],
  navProjects: ['Projects', '项目'],
  navNotes: ['Notes', '随笔'],
  navHome: ['Home ↗', '主页 ↗'],
  heroEyebrow: ['MapTaste', '6 套制图规范'],
  heroTitle: [
    'Pick a taste. Not a palette.',
    '选一套制图规范，<br>而非一块<em>彩虹色带</em>。',
  ],
  heroLead: [
    'Agents ship the same default MapLibre look everywhere. Choose a named school and check the style against it.',
    '别让 Agent 把同一套默认 MapLibre 样式套在所有地图上。选定一套制图规范，按规校验并应用配色与层级。',
  ],
  studyLabel: ['Live study', '实时对照'],
  modeBefore: ['Before', '调整前'],
  modeAfter: ['After', '调整后'],
  copyStyle: ['Copy style', '复制样式'],
  checkKicker: ['Style on this map', '当前地图样式检查'],
  knobClasses: ['Classes', '色阶档数'],
  knobSize: ['Size', '注记字号'],
  knobLabels: ['Labels', '注记层数'],
  knobStroke: ['Stroke', '线宽'],
  specimenTitle: ['Style specimen', '样式样本校验'],
  specimenNote: [
    'Not drawn on the map. This score checks the JSON below and nothing else.',
    '此处不渲染到地图，仅对下方样式 JSON 执行静态规则检查。',
  ],
  specimenRainbow: ['Rainbow', '彩虹样本'],
  toolkitEyebrow: ['CLI &amp; MCP · v0.1.0', '命令行与 MCP · v0.1.0'],
  toolkitTitle: ['Autofix &amp; choropleth binning', '规则自动修复与分级设色'],
  toolkitNote: [
    'Deterministic repairs and statistical class breaks for the selected taste — running live in this page using the same engine as the CLI and MCP server.',
    '针对所选规范执行规则修复与统计分段——与命令行和 MCP 服务共用同一套引擎，全部在浏览器本地实时运行。',
  ],
  fixTitle: ['Deterministic autofix', '规则自动修复'],
  fixSubPrefix: ['Real output on', '基于'],
  fixBeforeLabel: ['Before · rainbow slop', '修复前 · 默认彩虹色带'],
  fixAfterLabel: ['After · taste plate', '修复后 · 规范图版'],
  classifyTitle: ['Choropleth binning', '色阶分段与配色'],
  methodJenks: ['Jenks', 'Jenks 自然断点'],
  methodQuantile: ['Quantile', '分位数'],
  methodEqual: ['Equal', '等距'],
  exprLabel: ['MapLibre step expression', 'MapLibre step 表达式'],
  copyExpr: ['Copy', '复制'],
  footerQuote: ['A little perspective changes everything.', '换一种尺度，地图随之改观。'],
  footerBuilt: ['Built with MapLibre', '基于 MapLibre 构建'],
};

export const tasteCopy: Record<TasteName, [string, string]> = {
  'ink-paper': ['出版制图', '平面底图 · 极细线 · 衬线注记'],
  'night-ops': ['深色态势', '白模拉伸 · 粗体标注 · 倾角视角'],
  civic: ['政务分层设色', '平面视角 · 清晰边界 · 行政区划'],
  editorial: ['杂志叙事地图', '双层注记 · 斜体标题 · 静谧底图'],
  'cn-metro': ['城市与轨交', '突出主干线 · 弱化支路'],
  'terrain-quiet': ['地形晕渲', '山体阴影 · 克制路网'],
};

export const severityCopy: Record<string, string> = {
  error: '错误',
  warn: '警告',
  info: '提示',
};

export function tr(lang: Lang, en: string, zh: string): string {
  return lang === 'zh' ? zh : en;
}

export function applyDocumentLocale(lang: Lang): void {
  const zh = lang === 'zh';
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  document.title = tr(lang, 'maptaste — Pick a taste.', 'maptaste — 地图制图规范');
  const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (metaDesc) {
    metaDesc.content = tr(
      lang,
      'Stop agents shipping rainbow MapLibre choropleths. Pick one named taste, check a MapLibre style against that school, and use its tokens.',
      '别让 Agent 把默认的彩虹色带套在所有 MapLibre 地图上。6 套制图规范，支持样式检查、规则自动修复与分级设色。',
    );
  }

  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    if (!key || !(key in copy)) return;
    el.innerHTML = copy[key]![zh ? 1 : 0];
  });

  const placeInput = document.querySelector<HTMLInputElement>('#place');
  if (placeInput) {
    placeInput.placeholder = tr(lang, 'Place / 地点', '搜索地点');
    placeInput.setAttribute('aria-label', tr(lang, 'Place', '地点'));
  }

  const ariaTargets: [string, string, string][] = [
    ['header nav', 'LEDRING family', '主导航'],
    ['#gallery', 'Tastes', '制图规范'],
    ['.controls', 'Map controls', '地图控制'],
    ['.mode-control', 'Before and after', '调整前后切换'],
    ['.check', 'Style on this map', '当前地图样式检查'],
    ['#knob-classes', 'Classes', '色阶档数'],
    ['#knob-label-size', 'Label size', '注记字号'],
    ['#knob-labels', 'Labels', '注记层数'],
    ['#knob-line', 'Stroke', '线宽'],
    ['#style-json', 'Style JSON currently on the map', '当前地图样式 JSON'],
    ['.fixture-control[aria-label]', 'Specimen', '样本切换'],
    ['#specimen-json', 'Style specimen JSON, not drawn on the map', '样式样本 JSON（不渲染到地图）'],
    ['.score-shift', 'Score before and after autofix', '自动修复前后得分'],
    ['#fix-before-ramp', 'Before fill color ramp', '修复前填充色带'],
    ['#fix-after-ramp', 'After fill color ramp', '修复后填充色带'],
    ['#classify-ramp', 'Classified taste ramp', '分级设色色带'],
  ];
  for (const [selector, en, cn] of ariaTargets) {
    document.querySelector(selector)?.setAttribute('aria-label', tr(lang, en, cn));
  }
}
