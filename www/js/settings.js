// Settings: quality presets, saved player settings and a tiny DOM helper.
export const $ = id => document.getElementById(id);

export const PRESETS = {
  low:    { res: .55, refl: 0,   refr: 0,  shadow: 0,    detail: 3, trees: .3,  bloom: 0, clouds: 0, aa: 0 },
  medium: { res: .75, refl: .35, refr: .5, shadow: 0,    detail: 5, trees: .6,  bloom: 1, clouds: 1, aa: 0 },
  high:   { res: .85, refl: .7,  refr: .5, shadow: 1024, detail: 7, trees: 1,   bloom: 1, clouds: 1, aa: 1 },
  ultra:  { res: 1,   refl: .7,  refr: 1,  shadow: 2048, detail: 9, trees: 1,   bloom: 1, clouds: 1, aa: 1 },
};
export const touch = matchMedia('(pointer:coarse)').matches;
export const S = Object.assign({ preset: touch ? 'medium' : 'high', fps: 0, master: .8, engine: .15, nature: .8, music: .35, mood: 'golden', cruise: 0, motor: 1, v: 3, view: 'chase', helmThr: 1, cycle: 1, mist: 1, rain: 1, camp: 1, deer: 1 }, PRESETS[touch ? 'medium' : 'high']);
try { Object.assign(S, JSON.parse(localStorage.getItem('cove.settings') || '{}')); } catch (e) {}
if (!(S.v >= 3)) { S.engine = .15; S.motor = 1; S.v = 3; }
export const save = () => { try { localStorage.setItem('cove.settings', JSON.stringify(S)); } catch (e) {} };
