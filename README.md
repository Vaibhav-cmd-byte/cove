# Cove

A small, good-looking lake you drive a boat around. Built with three.js, runs in the browser and on Android.

**Features**
- Realistic water: Gerstner waves, planar reflections, screen-space refraction, depth-based colour, caustics, shore foam, live ripple wake simulation
- Islands, forests that sway in the wind, shoreline rocks, birds, drifting clouds, sun glow and soft shadows
- The boat floats on the waves, banks into turns and can't leave the water
- Procedural sound: outboard motor, lapping water, hull slaps, wind, songbirds, a koel and insects
- Graphics presets Low, Medium, High and Ultra, plus custom settings (resolution, reflections, refraction, shadows, wave detail, forest density, glow, clouds, anti-aliasing, FPS counter)

**Controls**
- Phone: hold the left side of the screen to steer and throttle, drag the right side to look
- Keyboard: W A S D or arrows, Shift to boost, drag the mouse to look

## Play

- Web: GitHub Pages (Settings → Pages → Source: **GitHub Actions**, once)
- Android: download `Cove.apk` from the latest release and install it (allow installs from your browser), or open the web version in Chrome and tap **Install app**
- iPhone: Actions tab → **Build iOS IPA** → **Run workflow**. When it finishes, download `Cove.ipa` from the latest `ios-v…` release and install it with Sideloadly using your Apple ID (free ID = re-install every 7 days). Or just open the web version in Safari → Share → **Add to Home Screen**

## Build locally

```bash
npm install
npm run vendor          # copies three.js into www/vendor
npx serve www           # or any static server
```

Android APK: `npx cap add android && npx cap sync android && cd android && ./gradlew assembleDebug`

## Code layout

Plain ES modules in `www/js`, no build step. `main.js` imports them in the order the scene is built.

| File | What it holds |
| --- | --- |
| `settings.js` | quality presets, saved settings, `$` helper |
| `core.js` | renderer, scene, camera, shared colours and shader uniforms, the sound engine |
| `sky.js` | sky dome, sun and fill light, moods and the time-of-day cycle (`onMood` hooks) |
| `terrain.js` | height function `H`, lake bed and hills, trees, rocks, lily pads |
| `world.js` | motes, birds, family camp, deer, mist, showers |
| `water.js` | depth map, wake sim, reflection/refraction, water shader |
| `boat.js` | boat model, lantern, helm, angler, spray, boat state `st` |
| `fish.js` | jumping fish |
| `post.js` | bloom and colour grade |
| `ui.js` | settings panel |
| `main.js` | apply settings, buttons, input, boat physics and camera, frame loop |
| `audio.js` | procedural Web Audio |

When you change any file in `www`, bump `CACHE` in `www/sw.js` (and add new files to its list).
