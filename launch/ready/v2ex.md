标题：
[开源] maptaste：给 Coding Agent 的 MapLibre 制图流派台 + 15 条样式检查规则（附免 Key 实时 WebGL 城市试色）

正文：
用 Coding Agent 写 MapLibre 地图很快，但默认出来的样式几乎千篇一律：彩虹色专题填色、低对比度无描边标注、密密麻麻的路网和十几个文字图层互相打架。语法没错、测试全绿，根本拦不住。

写了 **maptaste**（`v0.0.2`，MIT），把地图审美拆成「选构图流派 + 静态检查 + 实时预览」的闭环，而不是换一套共享色板：

1. **实时 WebGL 城市试色台（免 API Key，OpenFreeMap 矢量瓦片）**：https://maptaste.ledring.dev
   内置 6 个预设城市（含 `上海`、`外滩`、San Francisco、Tokyo、London、Paris），也支持直接输中英文地名，拖动分级数、字号、标注数、线宽滑块，旁边实时跑同样的样式评分并可一键复制 MapLibre JSON。
2. **6 种命名流派（每种改的是构图，不只是换色）**：
   - `cn-metro`（`--pack cn`）：国内城市/轨交盘面，隐藏次级毛细路网，保留粗线路与高饱和分类色、加粗行政标注；
   - `ink-paper`（`--pack global`）：印刷感平面图，细线无路壳，正体标注；
   - `night-ops`：深黑底色、建筑 3D 拉伸、大倾角、标注对比度 ≥ 7；
   - `civic`：正北向开放数据专题图，行政边界重于街道；
   - `editorial`：杂志叙事图，抽掉街道网，最多 3 个文字层 + 1 个斜体主标题；
   - `terrain-quiet`：山体阴影底图，低饱和底色与半透明填充（opacity ≤ 0.85）。
3. **15 条规则（`MT001`–`MT015`）+ CLI / MCP / Skill**：
   - CLI：`npx maptaste check style.json --taste cn-metro`（支持 hex、`rgb()`/`rgba()`、`hsl()`/`hsla()` 及常见命名色，`MT001` 彩虹专题色在所有流派直接报错）；
   - MCP：`npx -y maptaste mcp`，暴露 8 个 stdio 工具（`list_tastes`、`taste_tokens`、`taste_example`、`check_taste`、`apply_taste`、`validate_style`、`preview_place`、`preview_info`）；
   - Agent Skill：`npx skills add FelixFangX/maptaste --skill maptaste`。

和同系列做 ECharts 看板的兄弟项目 **dashtaste**（https://dashtaste.ledring.dev · https://github.com/FelixFangX/dashtaste）共用同一套 MCP 工具命名和 Skill 闭环，一个管地图，一个管看板。

先说清楚边界：这 15 条规则是对 MapLibre Style JSON 的静态启发式检查，**不是**完整的 MapLibre Style Spec 校验器，也看不到真实矢量要素或渲染帧。遇到 `oklch()`/`lab()` 或依赖数据字段的 `get`/`feature-state` 分支会如实报 `MT014`（unresolved），不会悄悄算通过。拿到 100 分后仍然建议看一眼渲染图。

在线试色：https://maptaste.ledring.dev  
外滩 + `cn-metro` 直达：https://maptaste.ledring.dev/?place=%E5%A4%96%E6%BB%A9&taste=cn-metro  
GitHub：https://github.com/FelixFangX/maptaste  
npm：`maptaste@0.0.2`

欢迎拍砖：哪些规则阈值不合理、国内地图样式还有哪些常见坑值得加进规则里？
