# Cove code layout

- `main.js`: boot, renderer, the world as it exists today (being moved out piece by piece as each phase touches it)
- `audio.js`: all procedural sound
- `core/`: `events.js` (event bus), `save.js` (one save file), `modes.js` (one active mode at a time)
- `world/`: `terrain-height.js` (the lake shape: heights, islands)
- `world/underwater.js`: what you see through the water (stones, weed, fish), on its own layer
- `ui/`: `context-button.js` (the one action button)
- `data/`: `species.js` (wildlife for the binoculars and journal)
- `modes/`, `activities/`: new modes and rituals land here, one file each, from phase 1 on
- `core/perf.js`: frame-speed helpers (tiles and groves skipped when out of view, auto sharpness)
- `activities/yoga.js`: the mat on the jetty; opens `www/yoga/index.html` (Sukoon, one self-contained file) and pauses Cove while it is open
