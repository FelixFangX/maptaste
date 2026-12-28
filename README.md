# Agents ship the same default MapLibre look everywhere.

Pick one named taste, check and auto-fix a MapLibre style against that school, and classify choropleth bins with its tokens. Not one shared palette.

```sh
npx maptaste check style.json --taste ink-paper
npx maptaste fix style.json --taste ink-paper --write
npx maptaste classify data.geojson --property density --method jenks --classes 5 --taste ink-paper
```

[![npm](https://img.shields.io/npm/v/maptaste)](https://www.npmjs.com/package/maptaste)
[![demo](https://img.shields.io/badge/demo-maptaste.ledring.dev-555555)](https://maptaste.ledring.dev)
[![Glama MCP server](https://glama.ai/mcp/servers/FelixFangX/maptaste/badges/score.svg)](https://glama.ai/mcp/servers/FelixFangX/maptaste)

![Before / After demo](docs/demo.gif)

| Before (rainbow slop · `MT001` error) | After (`ink-paper` · 100/100) |
| :---: | :---: |
| ![Before rainbow slop](docs/example-harsh.png) | ![After ink-paper taste](docs/example-taste.png) |

Taste family: **maptaste** (MapLibre styles) · [dashtaste](https://github.com/FelixFangX/dashtaste) ([demo](https://dashtaste.ledring.dev), dashboards).

## Tastes

| Taste | School | What stays different with the colors removed |
| --- | --- | --- |
| `ink-paper` | Print cartography | Flat plate, hairline roads, no casings, roman labels. `--pack global` |
| `night-ops` | Dark operations | Extruded buildings, bold type, steep pitch, major roads, contrast ≥ 7 |
| `civic` | Open-data choropleth | North-up plan, boundaries heavier than streets, admin labels |
| `editorial` | Magazine story map | Street network removed, one italic headline, ≤ 3 text layers, ≤ 2 line layers |
| `cn-metro` | Chinese city and transit | Thick routes, minor streets hidden, bold admin labels. `--pack cn` |
| `terrain-quiet` | Hillshade | Relief frame, roads nearly gone, translucent fills, muted ground |

```sh
npx maptaste tastes
npx maptaste tokens --taste editorial
npx maptaste example --taste night-ops
npx maptaste apply --taste civic
```

`tastes` lists the catalog. `tokens --taste` prints that school's colors and the rules sentence the checker uses. `example --taste` prints a style that scores 100 under that taste. `apply --taste` writes `<taste>.tokens.json` and `<taste>.style.json` (default directory `maptaste/`). Each taste is a plate: which roads stay, roman or bold or one italic headline, flat or extruded, plus the color tokens. Swapping a color array onto the same street atlas is not the taste.

## Pack aliases

| `--pack` | Taste |
| --- | --- |
| `global` | `ink-paper` |
| `cn` | `cn-metro` |

`--pack` still works. `--taste` and `--pack` together are an error when they name different schools. With neither flag, the check is `ink-paper`.

## Check

```sh
npx maptaste check style.json --taste civic
npx maptaste check style.json --pack cn
npx maptaste check style.json --taste cn-metro --format json
```

Node 20 or newer. The rules are heuristics. Render the map before trusting a score.

From a checkout:

```sh
pnpm install
pnpm build
node dist/cli.js check test/fixtures/bad-style.json --taste ink-paper
```

That fixture prints:

```text
ERROR MT001 layers[1].paint.fill-color: Rainbow choropleth obscures ordering; use a restrained sequential or diverging scale.
  evidence: 6 hue sectors from #ff0000 #ffff00 #00ff00 #00ffff #0000ff #ff00ff
WARN MT002 layers[2].paint: Low-contrast labels need a contrasting halo or stronger text color.
  evidence: 1.92 < 4.5
…
INFO MT003 metadata: Missing dark-mode consideration; provide a dark background or declare theme variants in metadata.
WARN MT004 layers: ink-paper allows 8 text layers; this style has 10. Prioritize places by zoom and reduce large default text sizes.
WARN MT006 layers[1].paint.fill-color: ink-paper keeps fills quiet; a fill here is past saturation 0.55.
  evidence: saturation 1 > 0.55
WARN MT007 layers[1].paint.fill-color: ink-paper uses a sequential scale; fill lightness should move in one direction.
  evidence: lightness 0.213 0.928 0.715 0.787 0.072 0.285
Taste: ink-paper
Score: 50/100 — 1 errors, 13 warnings, 1 info
Coverage: Blocking taste errors: 1. Unresolved values: 0. Not a MapLibre style validation.
```

The skipped lines are the same MT002 warning, each with `evidence: 1.92 < 4.5`, on `layers[3]` through `layers[11]`. `evidence:` is what the document contained. `remedy:` is one edit, and it is omitted when the message already is that edit. `--format json` puts the same fields on each finding, plus `coverage`.

Exit 0 when no finding is an error, 1 when any finding is an error, 2 when the file or the flags are invalid. Warnings and info are printed and leave the exit code at 0. Exit 0 means no blocking taste error. It does not mean the style was validated. `--format json` prints `{ findings, score, summary, taste, coverage }`. `coverage.statement` is the same sentence as the `Coverage:` line. `coverage.unresolved` counts MT014. A finding keeps `id`, `severity`, `message`, and `path`. `evidence` is what the document contained. `remedy` is one edit, when there is a concrete one.

The score starts at 100. Each error subtracts 10, each warning 3, each info 1, with a floor of 0. A score of 100 means this subset raised no finding. The `Coverage:` line is the place to read that: unresolved values are outside the score, and the result is not a MapLibre style validation. The checker never sees features, a legend, or a framebuffer.

Supported colors are `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()` with a 0–1 alpha, `hsl()`, `hsla()` (both comma syntax and CSS Color 4 space syntax), and the names white, black, red, orange, yellow, green, blue, purple, and cyan. Inside `step`, `interpolate`, `interpolate-hcl`, `interpolate-lab`, `match`, and `case`, only the outputs are colors. A `match` label is not a color, even when the label is the word `red`. Stops are the numbers written in the style. `0` is a real stop, and a negative stop is a real stop. Unsupported color formats (`oklch()`, `lab()`) and any branch the subset cannot read (`get`, `feature-state`, `coalesce` into data) are MT014: the score does not prove that property. Omitted `fill-opacity` is the MapLibre default `1`, which is not the same as `0`. Omitted `background-color` on a background layer is `#000000`, not white. A missing background layer is unproven ground, not white. `fill-extrusion-color` is read the same way as `fill-color`: outputs only, not the height expression. A layer whose `visibility` is the literal `none` is not painted. A visibility expression stays in scope.

```ts
import { check } from 'maptaste';

const result = check({ version: 8, layers: [] }, { taste: 'civic' });
```

`{ pack: 'global' }` checks `ink-paper`. `{ pack: 'cn' }` checks `cn-metro`.

## Autofix

Deterministically repair mechanical taste violations — rainbow or oversaturated choropleths (`MT001`, `MT006`, `MT007`), ground luminance (`MT005`), label contrast (`MT002`), line weight & hues (`MT009`, `MT011`), hillshade fill opacity (`MT010`), and unsorted/out-of-range scale domains (`MT015`) — without fabricating data or deleting layers.

```sh
npx maptaste fix style.json --taste ink-paper --write
npx maptaste fix style.json --taste night-ops --out fixed.json
npx maptaste fix style.json --taste civic --format json
```

On `test/fixtures/bad-style.json`, `maptaste fix` lifts the score from `50/100` to `96/100` (0 blocking errors):

```text
FIXED MT001 layers[1].paint.fill-color: replaced rainbow choropleth ramp with ink-paper sequential ramp (6 colors)
FIXED MT002 layers[2].paint: set text-color to #1a2a4a and text-halo-color to #ebe7df for ink-paper contrast
…
Taste: ink-paper
Fixed: 11
Score: 50/100 -> 96/100 — 0 errors, 1 warnings, 1 info
Coverage: No blocking taste errors. Unresolved values: 0. Not a MapLibre style validation.
```

```ts
import { fixTaste } from 'maptaste';

const { style, applied, before, after } = fixTaste(rawStyle, { taste: 'ink-paper' });
```

## Choropleth binning

Classify numeric arrays, object arrays, or GeoJSON `FeatureCollection` properties using **Fisher-Jenks natural breaks** (`jenks`), **Quantile** (`quantile`), or **Equal interval** (`equal`), sample a taste's sequential ramp, and emit ready-to-paste MapLibre `step` and null-safe `case` expressions.

```sh
npx maptaste classify data.geojson --property density --method jenks --classes 5 --taste ink-paper
npx maptaste classify --values 4,8,12,15,22,29,41,58,95,140,210,380 --method jenks --classes 5 --taste ink-paper --property density
npx maptaste classify --values 4,8,12,15,22,29,41,58,95,140,210,380 --method quantile --classes 5 --taste civic --format json
```

```text
Taste: ink-paper | Method: jenks | Classes: 5 | Property: density
Stats: n=12 unique=12 min=4 median=35 max=380 skewness=1.7351
  [4, 41)  n=6  #e4eaf2
  [41, 95)  n=2  #c5d4e6
  [95, 210)  n=2  #6d8fb8
  [210, 380)  n=1  #3d5f8a
  [380, 380]  n=1  #1a2a4a
WARN: Heavy-tailed distribution (skewness 1.735); equal intervals may compress most features into one bin — prefer jenks or quantile.
Expression: ["case",["==",["get","density"],null],"#f0ede7",["step",["get","density"],"#e4eaf2",41,"#c5d4e6",95,"#6d8fb8",210,"#3d5f8a",380,"#1a2a4a"]]
```

```ts
import { classifyChoropleth } from 'maptaste';

const { breaks, bins, stepExpression, expression, warnings } = classifyChoropleth(
  [4, 8, 12, 15, 22, 29, 41, 58, 95, 140, 210, 380],
  { method: 'jenks', classes: 5, taste: 'ink-paper', property: 'density' },
);
```

## Skills

```sh
npx skills add FelixFangX/maptaste --skill maptaste
```

`maptaste` is the selector: it lists the six tastes and tells the agent to check with `--taste`. `maptaste-global` is the `ink-paper` alias (`--pack global`). `maptaste-cn` is the `cn-metro` alias (`--pack cn`).

```sh
npx skills add FelixFangX/maptaste --skill maptaste-global
npx skills add FelixFangX/maptaste --skill maptaste-cn
```

Or copy `skills/maptaste` into the agent's skills directory and tell it to follow that skill.

## Rules

Caps below are the taste's own numbers (`npx maptaste tokens --taste <name>`). MT001 is an error in every taste.

| ID | Default | Name | Heuristic |
| --- | --- | --- | --- |
| MT001 | error | rainbow-choropleth | Painted fill or fill-extrusion colors span at least four saturated hue sectors |
| MT002 | warn | label-contrast | Static label contrast is below the taste minimum (4.5, or 7 for night-ops) |
| MT003 | info | dark-mode | No dark background or theme declaration in metadata |
| MT004 | warn | label-density | More text layers than the taste allows, or 3 or more numeric text sizes of 24 or higher |
| MT005 | warn, error on night-ops | ground | Background luminance disagrees with the taste (paper, night, or muted) |
| MT006 | warn | fill-saturation | A fill color is more saturated than the taste allows |
| MT007 | warn | class-discipline | More distinct fill colors than the taste allows, or sequential lightness reverses |
| MT008 | warn | label-hierarchy | Editorial only: more than one headline, or labels without a size step |
| MT009 | warn | line-weight | A numeric line width is heavier than the taste's stroke cap |
| MT010 | warn | fill-opacity | terrain-quiet only: a fill is too opaque for a hillshade to read |
| MT011 | warn | line-chroma | Line colors span more hue sectors than the taste allows |
| MT012 | warn | line-count | More line layers than the plate allows |
| MT013 | warn | typeface | Declared `text-font` is bold or italic on a roman plate, or not the face that plate asks for |
| MT014 | info | unresolved | A checked value is outside the subset above, or the style has no background layer. Not a pass |
| MT015 | warn | scale-domain | Step or interpolate stops decrease or repeat, an interpolate has fewer than two stops, or a width, size, or opacity is outside the range MapLibre paints |

`ink-paper` allows 8 text layers and 6 line layers, set in roman. `editorial` allows 3 text layers, 2 line layers, and one italic headline. `night-ops` is bold. A style can pass one taste and fail another with the same colors, because the plate is different. Missing `text-font` is not a finding. A face that is set and wrong is.

## Showcase

[maptaste.ledring.dev](https://maptaste.ledring.dev)

The first screen is the catalog: six tastes, each with a before ramp, that taste's after ramp, and a plate mark (stroke weight, label ranks). Choosing one opens the city study on that plate's camera. Before is the noisy rainbow atlas. After drops casings, minor streets, or the whole street network, changes the type, and — for night-ops — stands the buildings up. Terrain opens on the hillshade, not the towers. Classes, label size, label count, and stroke are knobs on the map. The score beside the map checks the style object currently set on that map. The style specimen below is a separate JSON. It is not drawn on the map, and its score does not describe the city.

Tiles, glyphs, and sprites come from OpenFreeMap with no API key. The page needs a network connection and WebGL. Attribution stays on the map.

Presets: San Francisco, Tokyo, 上海, 外滩, London, Paris. Other place names can be English, Chinese, or another local name. `lang` sets the caption language. Workers AI expands informal names, and names Nominatim misses or mismatches (2,000 per day, 40 per IP). Sessions are capped at 5,000 per day and 20 per IP.

- https://maptaste.ledring.dev/?taste=night-ops
- https://maptaste.ledring.dev/?place=Tokyo&taste=editorial
- https://maptaste.ledring.dev/?place=上海&taste=cn-metro
- https://maptaste.ledring.dev/?ll=139.7671,35.6812&place=Tokyo
- https://maptaste.ledring.dev/?place=Paris&lang=zh

Try check runs this same `check` against the selected taste, on the rainbow fixture, that taste's specimen, or style JSON you paste. Below the specimen, the **Autofix & choropleth binning** panel runs `fixTaste` and `classifyChoropleth` live in the browser for the selected taste. Copy style copies the current city and camera as MapLibre style JSON.

```sh
cd showcase
pnpm install
pnpm dev
```

Deploy stays on Wrangler: `pnpm deploy` builds the showcase and runs `wrangler deploy`.

## MCP

Published as `maptaste@0.1.0` (10 stdio MCP tools).

```sh
npx -y maptaste mcp
```

Cursor or Claude Desktop:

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

`maptaste-mcp` is the same server (`npx -y --package maptaste maptaste-mcp`). From a checkout: `pnpm install && pnpm build`, then `node dist/cli.js mcp` or `node dist/mcp/server.js`.

- `list_tastes` returns the catalog: id, school, tokens, composition, stage, and the rules sentence.
- `taste_tokens` takes `{ "taste": "<name>" }` and returns that school's tokens, composition caps, plate stage, and rules sentence (same payload as `maptaste tokens --taste <name> --format json`).
- `taste_example` takes `{ "taste": "<name>" }` and returns a clean MapLibre style scoring 100 under that school (same payload as `maptaste example --taste <name>`).
- `check_taste` takes `{ "style": {} }` or `{ "styleJson": "..." }`, plus optional `taste` and `pack`. The default taste is `ink-paper`.
- `fix_taste` takes `{ "style": {} }` or `{ "styleJson": "..." }`, plus optional `taste` and `pack`; deterministically repairs safe mechanical violations and returns `{ style, applied, before, after, taste }`.
- `classify_choropleth` takes `{ "values": [...] }`, plus optional `method` (`jenks` | `quantile` | `equal`), `classes` (2–9), `taste`, `pack`, `property`, and `noDataColor`; returns bins, stats, warnings, sampled taste ramp colors, and MapLibre `step` / null-safe `case` expressions.
- `apply_taste` takes `{ "taste": "<name>" }` and optional `out`; returns the `<taste>.tokens.json` and `<taste>.style.json` bodies, and writes them to `out` when provided (same as `maptaste apply --taste <name>`).
- `validate_style` checks for an object with `version` and a `layers` array.
- `preview_place` takes `place` or `ll` (`lng,lat`), and optional `zoom`, `mode` (`before` or `after`), `theme` (`light` or `dark`), `taste`, and `lang`. It returns a `https://maptaste.ledring.dev/` URL. A name is resolved in the browser, so `center` is null until then.
- `preview_info` points at the local showcase: `cd showcase && pnpm install && pnpm dev`.

0.1.0. Thresholds can change in any 0.x release. Input is MapLibre style JSON. See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE).
