# Cove code layout

- `main.js`: boot, renderer, the world as it exists today (being moved out piece by piece as each phase touches it)
- `audio.js`: all procedural sound
- `core/`: `events.js` (event bus), `save.js` (one save file), `modes.js` (one active mode at a time)
- `world/`: `terrain-height.js` (the lake shape: heights, islands)
- `world/underwater.js`: what you see through the water (stones, weed, fish), on its own layer
- `world/diving-view.js`: what the lake looks like with your eyes under it (bent light, haze, sunbeams, silt, bubbles); every number to tune is in `CFG`
- `world/dive-garden.js`: pondweed, eelgrass, boulders and stones that grow around the diver; `player/swim-arms.js`: your arms in first person
- `world/hidden-falls.js`: the quiet landing's trail, the waterfall and the cave behind it (the glen itself is carved in `terrain-height.js`, `SITE`)
- `world/train-valley.js`: the valley at the far end of the cave: forest, mountains, railway, bridge, train. Drawn on its own layer (`VALLEY`), so while you're there the lake isn't drawn at all
- `ui/`: `context-button.js` (the one action button)
- `data/`: `species.js` (wildlife for the binoculars and journal)
- `modes/`, `activities/`: new modes and rituals land here, one file each, from phase 1 on
- `core/device.js`: first guess at what a device can draw, the timing test behind Auto, and even frame pacing
- `core/perf.js`: frame-speed helpers (tiles and groves skipped when out of view, auto sharpness)
- `activities/yoga.js`: the mat on the jetty; opens `www/yoga/index.html` (Sukoon, one self-contained file) and pauses Cove while it is open
