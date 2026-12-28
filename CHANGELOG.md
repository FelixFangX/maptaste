# Changelog

## 0.1.0

- Added deterministic style autofix (`maptaste fix`, `fixTaste()`, and MCP `fix_taste`) to repair safe mechanical violations (rainbow/oversaturated choropleths, ground luminance, fill opacity, line weight, line hues, label contrast, and unsorted/out-of-range scale domains) without fabricating data or deleting layers.
- Added statistical choropleth binning (`maptaste classify`, `classifyChoropleth()`, and MCP `classify_choropleth`) with Fisher-Jenks natural breaks, Quantile, and Equal interval classification, distribution stats, skewness/outlier warnings, taste ramp sampling, and ready-to-use MapLibre `step` and null-safe `case` expressions.
- Added deterministic evaluation corpus (`pnpm eval`, 10 slop fixtures + 6 taste plates) and live Autofix & Choropleth Binning interactive panels on `maptaste.ledring.dev`.

## 0.0.3

- Added spec-accurate `hsl()` / `hsla()` color parsing (legacy comma syntax and CSS Color 4 space/angle syntax) so real OpenFreeMap/MapTiler/OSM Liberty styles check cleanly instead of emitting `MT014` unresolved findings.
- Added `taste_tokens`, `taste_example`, and `apply_taste` to the stdio MCP server (8 MCP tools total, aligned with CLI and `dashtaste`).
- Added Official MCP Registry (`server.json`, `mcpName`) and Glama (`glama.json`) manifests, 1280×640 Before/After OG card & meta tags on `maptaste.ledring.dev`, above-the-fold README visuals, and `CONTRIBUTING.md` / `SECURITY.md`.

## 0.0.2

- A named taste is a plate: which roads stay, the type, and how many labels. It is not only a color array.
- Findings can carry `evidence` and `remedy`. `coverage` counts blocking taste errors and unresolved values. The score is not a MapLibre validation.
- The checker reads a supported color and stop subset. `0` and negative stops are real. Omitted opacity and an omitted background color use the MapLibre defaults. A layer with `visibility` set to `none` is not painted.
- The showcase checks the style object on the map. A style specimen below the map is a separate document.

## 0.0.1

First published package.
