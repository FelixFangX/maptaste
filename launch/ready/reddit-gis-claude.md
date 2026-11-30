# Reddit drafts (`r/gis` & `r/ClaudeAI`)

---

## Variant A — `r/gis`

**Title:** I built a live WebGL MapLibre taste studio + 15-rule cartographic style linter (`maptaste`, MIT)

**Body:**

When I use coding agents (or even quick templates) to generate MapLibre GL styles, they usually produce the same cartographic mistakes: rainbow choropleths, low-contrast labels, heavy road casings competing with thematic fills, and too many text layers.

I put together **maptaste** (`v0.0.2`, MIT) as a small open-source workbench and CLI/MCP checker built around six named cartographic plates rather than a single color palette:

- **`ink-paper`** — flat print plate, hairline uncased roads, roman labels (`--pack global`)
- **`night-ops`** — near-black ground, extruded buildings, bold type, contrast ≥ 7
- **`civic`** — north-up open-data choropleth, boundaries heavier than streets, admin labels
- **`editorial`** — magazine story plate, street network stripped (≤ 2 line layers, ≤ 3 text layers), one italic headline
- **`cn-metro`** — thick multi-hue transit routes, minor streets hidden, bold admin labels (`--pack cn`)
- **`terrain-quiet`** — muted hillshade ground, translucent fills (≤ 0.85 opacity), quiet roads

**Live WebGL studio (OpenFreeMap tiles, no API key):** https://maptaste.ledring.dev  
You can flip Before/After on San Francisco, Tokyo, 上海, 外滩, London, Paris (or search any place), drag live classes/size/labels/stroke sliders, watch the 15-rule score update on the active map style, and copy the MapLibre JSON.

**CLI:**
```sh
npx maptaste check style.json --taste ink-paper
npx maptaste apply --taste civic
```

**Scope and honest caveats:**  
The 15 rules (`MT001`–`MT015`) are static heuristics on style JSON — not a full MapLibre Style Spec validator, and not a substitute for inspecting the rendered map. It reads hex, `rgb()`/`rgba()`, `hsl()`/`hsla()` (comma and CSS Color 4 space syntax), and basic named colors across `step`/`interpolate`/`match`/`case` outputs. Unreadable branches (`oklch()`, `get`, `feature-state`, missing background) emit `MT014` (`unresolved`) so they never silently count as a pass.

Repo: https://github.com/FelixFangX/maptaste  
(Sibling project for ECharts dashboards: [dashtaste](https://github.com/FelixFangX/dashtaste).)

Curious what cartographers here think: which heuristic thresholds feel off, and what MapLibre style smells bite you most?

---

## Variant B — `r/ClaudeAI`

**Title:** Gave Claude an 8-tool MCP server + Agent Skill to stop it shipping rainbow MapLibre maps (`maptaste`)

**Body:**

Claude writes valid MapLibre GL style JSON fast, but left to its own defaults it ships rainbow choropleths, low-contrast labels, and cluttered street/label stacks — none of which fail unit tests.

I built **maptaste** (`v0.0.2`, MIT) so Claude Code / Claude Desktop can pick a named cartographic school, pull clean starter tokens/styles, and check its own style JSON in a loop:

- **Live WebGL studio (no API key):** https://maptaste.ledring.dev
- **MCP server (8 stdio tools):**
  ```json
  {
    "mcpServers": {
      "maptaste": {
        "command": "npx",
        "args": ["-y", "maptaste", "mcp"]
      }
    }
  }
  ```
  Tools: `list_tastes`, `taste_tokens`, `taste_example`, `check_taste`, `apply_taste`, `validate_style`, `preview_place`, `preview_info`.
- **Agent Skill:** `npx skills add FelixFangX/maptaste --skill maptaste`

**How the loop works:**
1. Pick one of 6 schools (`ink-paper`, `night-ops`, `civic`, `editorial`, `cn-metro`, `terrain-quiet`) — each defines road grammar, label caps, typeface, extrusion/hillshade, and tokens.
2. Fetch `taste_tokens` / `taste_example` (or scaffold files with `apply_taste`).
3. Run `check_taste` against 15 rules (`MT001`–`MT015`), including `hsl()`/`hsla()` support and `MT014` unresolved reporting so unreadable expressions (`oklch()`, `get`, `feature-state`) are surfaced honestly instead of scored as a pass.
4. Call `preview_place` to open the live WebGL preview at `https://maptaste.ledring.dev`.

Same MCP workflow as its sibling for ECharts dashboards, [dashtaste](https://github.com/FelixFangX/dashtaste) ([dashtaste.ledring.dev](https://dashtaste.ledring.dev)).

Honest note: `check_taste` runs static style-JSON heuristics (it prints `"Not a MapLibre style validation."` in `coverage.statement`), so you still want to look at the rendered map.

Repo: https://github.com/FelixFangX/maptaste
