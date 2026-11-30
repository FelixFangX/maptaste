# Maptaste launch drafts (paste-ready — nothing posted)

> Status: drafts only. Do not publish without explicit go-ahead.
> Main line: Agents ship the same default rainbow MapLibre look everywhere → pick one of 6 named cartographic schools (plates, not shared palettes), check style JSON against 15 rules (`MT001`–`MT015`), and inspect it live in a WebGL city studio.
> Verified: npm + GitHub at **0.0.2** (MIT, Node 20+); 6 named tastes (`ink-paper`, `night-ops`, `civic`, `editorial`, `cn-metro`, `terrain-quiet`); 15 rules (`MT001`–`MT015`); `hsl()`/`hsla()` (comma + CSS Color 4 space syntax), hex, `rgb()`/`rgba()`, named colors, and honest `MT014` unresolved reporting; 8 stdio MCP tools; live WebGL showcase at https://maptaste.ledring.dev (OpenFreeMap tiles, zero API keys).
> Attach when posting: `showcase/public/og.png` (1280×640 before/after OG card), `docs/demo.gif`, or a 15s WebGL studio clip (`before` → `after` + taste switch).
> Do not invent download counts, stars, or claim full MapLibre Style Spec validation. Rules are static style-JSON heuristics; a 100/100 score means zero heuristic findings in the checked subset, not a full spec pass or rendered cartographic proof.

**Package:** `maptaste` · **version:** `0.0.2` · **license:** MIT  
**Repo:** https://github.com/FelixFangX/maptaste  
**Live studio:** https://maptaste.ledring.dev  
**npm:** https://www.npmjs.com/package/maptaste  
**Install skill:** `npx skills add FelixFangX/maptaste --skill maptaste` (selector; aliases `maptaste-global` / `maptaste-cn`)  
**Check:** `npx maptaste check style.json --taste ink-paper`  
**MCP server:** `npx -y maptaste mcp` (`list_tastes`, `taste_tokens`, `taste_example`, `check_taste`, `apply_taste`, `validate_style`, `preview_place`, `preview_info`)  
**Taste family:** sibling `dashtaste` for dashboards/ECharts (https://github.com/FelixFangX/dashtaste · https://dashtaste.ledring.dev)

Ready files under `launch/ready/`.

---

## One-line pitch

EN: Pick a named MapLibre taste (plate + tokens), check style JSON against 15 rules (`MT001`–`MT015`), and preview it live in WebGL via CLI, MCP, or Agent Skills.

ZH: 给 Agent 的 MapLibre 制图流派闭环：6 种构图流派（含 `cn-metro`）+ 15 条样式启发式规则（`MT001`–`MT015`）+ 8 个 MCP 工具 + 免 key 实时 WebGL 城市试色台。

---

## Channel map

| Channel           | Lead with                                                                 | File                         |
| ----------------- | ------------------------------------------------------------------------- | ---------------------------- |
| Show HN           | Live WebGL studio + 6 plates + 15 rules + honest `MT014` limits + sibling | `ready/show-hn-title.txt`, `ready/show-hn-comment.txt` |
| X (`@ColeFangX`)  | Artifact-led single post for 1280×640 OG card / 15s WebGL clip            | `ready/x-post.txt`           |
| Reddit            | `r/gis` + `r/ClaudeAI` variants (cartographic plate rules + MCP loop)     | `ready/reddit-gis-claude.md` |
| V2EX `/go/create` | `cn-metro` + WebGL 城市实时试色（含 `外滩`）+ 与 `dashtaste` 配套          | `ready/v2ex.md`              |

---

## Do not lead with

- "AI-powered map design" or "automatically makes maps beautiful"
- Star or download counts
- "One shared palette" (each school changes road grammar, label ranks, typeface, extrusion, hillshade, and camera — not just hex values)
- "Full MapLibre validator" (explicitly state it is static style-JSON heuristics; `MT014` marks anything unreadable rather than silently passing)

---

## Suggested post order (when ready)

1. X (`@ColeFangX`) with `showcase/public/og.png` or 15s WebGL studio clip
2. Show HN (link to `https://maptaste.ledring.dev`, paste `ready/show-hn-comment.txt` as first comment)
3. V2EX `/go/create`
4. `r/gis` and `r/ClaudeAI`
