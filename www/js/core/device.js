// Works out what this device can comfortably draw, and keeps frames evenly spaced.
// Phones, tablets and PCs all run the same game; only the starting quality, pixel count and frame pacing differ.

export const TIERS = ['lite', 'low', 'medium', 'high', 'ultra'];

// a first guess from what the browser tells us; a short timing test on the start screen then corrects it
export function guessTier(gl, touch) {
  let gpu = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) {}
  const mem = navigator.deviceMemory || 0, cores = navigator.hardwareConcurrency || 4, g = gpu.toLowerCase(); let t;
  const num = re => { const m = g.match(re); return m ? +m[1] : 0; };
  const adreno = num(/adreno[^0-9]*(\d{3})/), mali = num(/mali-g(\d+)/), immortal = /immortalis/.test(g);
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) t = 0;
  else if (adreno) t = adreno >= 730 ? 3 : adreno >= 640 ? 2 : adreno >= 610 ? 1 : 0;
  else if (immortal) t = 3;
  else if (mali) t = [710, 715, 720, 725].includes(mali) || mali === 78 || mali === 77 || mali === 610 || mali === 615 ? 2 : mali === 57 || mali === 68 || mali === 76 ? 1 : mali < 57 ? 0 : 1;
  else if (/mali|powervr|videocore|tegra/.test(g)) t = 0;
  else if (/xclipse/.test(g)) t = 3;
  else if (/apple/.test(g)) t = touch ? 2 : 4;                                    // iPhone, iPad, Mac (Safari hides the exact chip)
  else if (/nvidia|geforce|rtx|quadro/.test(g)) t = /rtx|gtx 1[06][678]0/.test(g) ? 4 : /\bmx\d|gt \d|9[0-4]0m|8[0-4]0m/.test(g) ? 2 : 3;
  else if (/radeon/.test(g)) t = /rx \d{4}|rx [5-9]\d0/.test(g) ? 4 : 2;
  else if (/intel/.test(g)) t = /arc/.test(g) ? 3 : /iris|uhd graphics 7/.test(g) ? 2 : 1;
  else t = touch ? 1 : 2;                                                         // unknown: start careful, the timing test can raise it
  if (mem && mem <= 2) t = Math.min(t, 0); else if (mem && mem <= 3) t = Math.min(t, 1);
  if (cores <= 2) t = Math.min(t, 1);
  return { tier: TIERS[t], gpu };
}

// how long the graphics chip really takes for one picture: draw a few, and wait for each to be finished
export function timeFrames(gl, draw, n = 4) {
  const px = new Uint8Array(4), one = () => { const t0 = performance.now(); draw(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t0; };
  one(); one(); const xs = []; for (let i = 0; i < n; i++) xs.push(one()); return xs.sort((a, b) => a - b)[n >> 1];
}

// Frame pacing: on a 120 or 144 Hz screen, drawing every second frame is perfectly even, cooler and easier on the battery.
// It only ever skips whole screen refreshes, so motion never stutters.
export function createPacer() {
  let last = 0, hz = 60, xs = [], k = 0, every = 1;
  return {
    get hz() { return hz; }, get every() { return every; },
    // target: frames per second you would like (0 = every refresh). Returns false when this refresh should be skipped.
    tick(now, target) {
      const d = now - last; last = now;
      if (d > 2 && d < 60) { xs.push(d); if (xs.length >= 90) { xs.sort((a, b) => a - b); hz = Math.max(hz * .5, Math.min(240, 1000 / xs[xs.length >> 2])); xs = []; } }
      every = target ? Math.max(1, Math.floor(hz / target + .2)) : 1;
      return ++k % every === 0;
    },
  };
}
