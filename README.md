# Cove

A small, good-looking lake you drive a boat around. No rush, just water. Built with three.js, runs in the browser, on Android and on iPhone.

**[▶ Play on itch.io](https://vaibhav-cmd-byte.itch.io/cove)** · **[⬇ Android APK](https://github.com/Vaibhav-cmd-byte/cove/releases/latest/download/Cove.apk)**

**Features**
- Realistic water: Gerstner waves, planar reflections, screen-space refraction, depth-based colour, caustics, shore foam, live ripple wake simulation
- See-through sea-blue water: stones, weed, schools of fish with shadows and winding deep trenches below the boat, day and night
- Islands, forests that sway in the wind, shoreline rocks, lotus shallows, birds, drifting clouds, sun glow and soft shadows
- The boat (a 12 m fishing trawler with a calm angler on the aft deck) floats on the waves, banks into turns and can't leave the water
- Procedural sound: motor hum, lapping water, hull slaps, wind, songbirds, a koel and insects
- A yoga mat on the home jetty: sit down and Sukoon opens, a full-screen place to just sit quietly by the lake (`www/yoga/`)
- Runs on phones, tablets and PCs: the first start times your device and picks a quality level (Settings → **Auto** does it again), far-away things are drawn simpler, and frame rate can be set to save battery, smooth or max
- Graphics presets Lite, Low, Medium, High and Ultra, a separate World detail level, plus custom settings (resolution, reflections, refraction, shadows, wave detail, forest density, glow, clouds, anti-aliasing, FPS counter)

### Helm view
Tap **helm view** (or press **V**) to stand at the bow behind a wooden ship's wheel with a brass compass. Drag across the lower part of the screen to turn the wheel (it eases back to centre on its own) and drag higher up to look around. Pick **stop**, **slow** or **steady** to set the throttle and just steer. The horizon stays level while the boat rolls under you. Tap **chase view** to go back.

### Day and night
- Five vibes: Sunrise, Day, Golden, Dusk and Night (Settings → Vibe)
- With **Time flows** on, the lake moves through them by itself: sunrise → day → golden hour → dusk → night → sunrise, roughly a 17 minute loop
- The **night** button fades straight to a starry sky with a moon and the Milky Way. At night the wake, the shoreline and your taps glow with bioluminescence, fish jump, fireflies come out, lotus flowers glow and the boat's lantern lights up. Tap it again to go back to the time you were at

### Living world
- **Family camp**: a tent, a crackling campfire with embers and smoke, and a family sitting round it on logs. The fire glows brighter as it gets dark, and you hear it when you sail close
- **Deer** graze and wander down to drink on the far shore. Get too close and they look up, then bolt back into the forest
- **Passing showers** roll in every few minutes and last about a minute: rain streaks, ripples on the water, heavier mist, darker clouds and the sound of rain
- **The lake road**: a 1.6 km country road all the way round, with a small tunnel, a waterfall and a car park behind home camp. Tap **drive the road** any time, pick a pickup, old wagon, jeep or classic, or press **cruise** and just look out of the window. **Back to boat** takes you to the water again
- **The map**: a rolled-up scroll in the corner. Tap it (or press **M**) to unroll a hand-drawn map with you, your boat, the car and the deer on it. Switch it off or change its sharpness under Settings → Map
- **Somewhere behind the trees, water is falling**: tie up at the quiet landing, follow the stream, and look behind the waterfall
- **Morning mist** hangs low over the water, thickest at sunrise

Each of these has an on/off switch under Settings → World.

### Music and sound
Chill lo-fi music is generated live: slow overlapping pads (Fmaj7, Em7, Dm9, Cmaj7) with the odd soft pluck through a warm echo, so it never loops or cuts out. Master, engine, water and nature, and music each have their own slider in Settings → Sound, and **motor on/off** mutes the engine.

### Cruise and zen mode
- **cruise** turns on an autopilot that slowly floats you around the lake
- **zen** hides the title, speed and buttons so it's just the view. Tap the faded zen button to bring them back

### Controls
- Phone: hold the left side of the screen to steer and throttle, drag the right side to look
- Keyboard: W A S D or arrows, Shift to boost, drag the mouse to look, V to switch between chase and helm view
- Helm view: drag low to turn the wheel, drag high to look, stop / slow / steady for throttle

### Swim and dive
- From the boat: wherever the lake is deep enough, tap **dive in** (or **fish or dive** when stopped) to jump over the side and straight under. Swim back to the hull and tap **climb aboard**, or swim ashore and the boat comes in to that mooring
- From the jetty: push the joystick to its edge (or hold Shift) to run. Near the end, tap **dive in** for a running leap
- Under water you swim where you look; a breath lasts about 38 seconds, then you drift up

## Play

- **Play in your browser: [Cove: A Quiet Lake on itch.io](https://vaibhav-cmd-byte.itch.io/cove)** (phone, tablet or PC, nothing to install)
- Web (self-hosted): GitHub Pages (Settings → Pages → Source: **GitHub Actions**, once)
- Android: **[download Cove.apk](https://github.com/Vaibhav-cmd-byte/cove/releases/latest/download/Cove.apk)** (always the latest version) and install it (allow installs from your browser), or open the web version in Chrome and tap **Install app**
- iPhone: Actions tab → **Build iOS IPA** → **Run workflow**. When it finishes, download `Cove.ipa` from the latest `ios-v…` release and install it with Sideloadly using your Apple ID (free ID = re-install every 7 days). Or just open the web version in Safari → Share → **Add to Home Screen**

## Build locally

```bash
npm install
npm run vendor          # copies three.js into www/vendor
npx serve www           # or any static server
```

Android APK: `npx cap add android && npx cap sync android && cd android && ./gradlew assembleDebug`
