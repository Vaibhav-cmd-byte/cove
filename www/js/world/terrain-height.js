// [roads] H now cuts a level bench for the lake road; Hraw is the original Cove ground.
// The lake's shape: hashed value noise, fbm, and the terrain height function shared by meshes, collision and wildlife.
export function hash(i, j) { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1; for (let k = 0; k < o; k++) { s += a * noise(x * f + k * 17.3, y * f - k * 9.1); f *= 2.03; a *= .5; } return s; }
export const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export const ISLANDS = [[30, -120, 30, 18], [-95, 40, 20, 9], [120, 30, 16, 7], [-60, -175, 14, 6], [70, 110, 10, 4]];
export function H0(x, z) {
  const R = Math.hypot(x, z), edge = 240 + fbm(x * .0045 + 7, z * .0045 - 3) * 80;
  let h = -9 + 11 * sstep(edge - 120, edge + 15, R);
  h += sstep(edge - 10, edge + 260, R) * (35 + 110 * (fbm(x * .005, z * .005) * .5 + .5));
  h += fbm(x * .03, z * .03, 3) * 1.2;
  for (const [cx, cz, r, top] of ISLANDS) {
    const d2 = ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
    const ih = -9 + (top + 9) * Math.exp(-1.6 * d2) + fbm(x * .05, z * .05, 3) * 1.6 * Math.exp(-d2);
    if (ih > h) h = ih;
  }
  const open = sstep(-4.5, -7.5, h);   // only the open water: shores, docks and camps keep their shape
  if (open > 0) {
    h += open * 3.4 * sstep(.08, .42, fbm(x * .017 + 60, z * .017, 2));                     // pale sandy rises
    const cut = sstep(.15, .035, Math.abs(fbm(x * .0075 + 31, z * .0075 - 12, 3)));         // winding trenches
    h -= open * cut * (12 + 3 * noise(x * .02, z * .02));
  }
  return h;
}

// ---- the hidden glen: a landing on the steep shore, a trail through the trees, and a bowl cut into the hillside where the
// waterfall comes down. A ridge is left standing between it and the lake, so from the water you only ever hear it.
// Local frame of the glen: u runs along the cliff, w runs into the hill; (0, 0) is the cave mouth.
const ang = 5.6, D = [Math.cos(ang), Math.sin(ang)], P = [-D[1], D[0]], E = [D[0] * 194, D[1] * 194], ax = ang + .87, d = [Math.cos(ax), Math.sin(ax)], p = [-d[1], d[0]];
const at = (along, side) => [E[0] + D[0] * along + P[0] * side, E[1] + D[1] * along + P[1] * side], C = at(46, 0), M = [C[0] + d[0] * 11, C[1] + d[1] * 11], FLOOR = 8;
export const SITE = {
  edge: E, dir: D, mouth: M, axis: d, side: p, centre: C, floor: FLOOR,
  toLocal: (x, z) => [(x - M[0]) * p[0] + (z - M[1]) * p[1], (x - M[0]) * d[0] + (z - M[1]) * d[1]],
  toWorld: (u, w) => [M[0] + p[0] * u + d[0] * w, M[1] + p[1] * u + d[1] * w],
  trail: [[...at(0, 0), .5], [...at(8, -4), 1.1], [...at(16, -10.5), 2.6], [...at(24, -16.5), 4.8], [...at(32, -17), 6.9], [...at(39, -10.5), 7.9], [...at(43, -4), FLOOR]],   // x, z, height. It bends on purpose: no straight look in from the lake
};
// nearest point on the trail: how far away it is, how high the trail is there, and how far along you are
export function trailAt(x, z) {
  let best = 1e9, h = 0, s = 0, side = 0; const T = SITE.trail;
  for (let i = 0; i < T.length - 1; i++) {
    const a = T[i], b = T[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], k = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), ox = x - a[0] - dx * k, oz = z - a[1] - dz * k, q = Math.hypot(ox, oz);
    if (q < best) { best = q; h = a[2] + (b[2] - a[2]) * k; s = i + k; side = Math.sign(ox * dz - oz * dx); }
  }
  return { d: best, h, s, side };
}
// Cove's ground with the hidden glen, before the lake road is cut into it
export function Hraw(x, z) {
  let h = H0(x, z); const far = Math.hypot(x - C[0], z - C[1]); if (far > 90) return h;
  const [u, w] = SITE.toLocal(x, z), q = Math.min(far - 16, Math.hypot(Math.max(Math.abs(u) - 29, 0), Math.max(w - 29, -13 - w, 0)));   // how far outside the glen
  const ring = sstep(1, 10, q) * (1 - sstep(13, 33, q)) * sstep(-.3, 2.5, h); if (ring > 0) h = Math.max(h, h + (FLOOR + 10 + 3 * noise(x * .06, z * .06) - h) * ring);   // wooded hills all around it
  const tr = trailAt(x, z), kp = 1 - sstep(4.6, 12, tr.d); if (kp > 0) h += (tr.h - h) * kp * sstep(-1.5, .4, h);   // the trail cuts through; the lake bed in front of the landing stays as it was
  return h + (FLOOR + .12 * noise(x * .4, z * .4) * sstep(2, -3, w) - h) * (1 - sstep(0, 9, q));
}
// nothing big grows here: the trail, the glen and the cliff
export const siteClear = (x, z) => { if (Math.hypot(x - C[0], z - C[1]) > 80) return false; const [u, w] = SITE.toLocal(x, z); return trailAt(x, z).d < 5.2 || Math.hypot(x - C[0], z - C[1]) < 18 || (Math.abs(u) < 33 && w > -16 && w < 33); };

// ---- the lake road: the ground is levelled under it and eased back into the hill on both sides ----
import { R as RR, Y as RY } from './road-data.js';
const RN = RR.length, TAU = Math.PI * 2;
const cub = (A, u) => { const i = Math.floor(u), f = u - i, a = A[(i - 1 + RN) % RN], b = A[i % RN], c = A[(i + 1) % RN], d = A[(i + 2) % RN]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
export const ROAD = { half: 3.3, flat: 9.5, park: { a: 2.045, w: 5.5 } };   // half the asphalt; level ground to each side; park: {a, w} = the angle and reach of the car park
// the road at angle a (radians around the lake): centre, height, travel direction (towards larger a)
export function roadAt(a, off = 0) {
  const u = ((a / TAU) % 1 + 1) % 1 * RN, r = cub(RR, u), dr = (cub(RR, (u + .25) % RN) - cub(RR, (u - .25 + RN) % RN)) / (.5 / RN * TAU), c = Math.cos(a), s = Math.sin(a), l = Math.hypot(r, dr);
  const tx = (dr * c - r * s) / l, tz = (dr * s + r * c) / l;
  return { x: c * r + tz * off, z: s * r - tx * off, y: cub(RY, u), tx, tz, l };   // off: metres away from the lake
}
// where a point is relative to the road: d = metres from the centre line (positive = hill side), y = road height there
const rd = { d: 1e9, y: 0, a: 0 };
export function roadNear(x, z) {
  const r = Math.hypot(x, z); if (r < 172 || r > 350) { rd.d = 1e9; return rd; }
  const a = Math.atan2(z, x), u = ((a / TAU) + 1) % 1 * RN, q = cub(RR, u), dr = (cub(RR, (u + .25) % RN) - cub(RR, (u - .25 + RN) % RN)) / (.5 / RN * TAU);
  rd.d = (r - q) * q / Math.hypot(q, dr); rd.y = cub(RY, u); rd.a = a; return rd;
}
export const FALLS = { a: 2.56, h: 11.5 };   // the waterfall: where along the road, and how tall
// [roads] a small gorge cut into the hill above the road for the waterfall
function gorge(h, x, z, n) {
  if (n.d < 8 || n.d > 46) return h; const u = Math.abs(Math.atan2(Math.sin(n.a - FALLS.a), Math.cos(n.a - FALLS.a))) * Math.hypot(x, z); if (u > 24) return h;
  const v = n.d, floor = n.y - .4 * sstep(11, 13, v), cut = sstep(8.5, 11, v) * sstep(28.5, 25.5, v) * sstep(15, 8.5, u); h += (Math.min(h, floor) - h) * cut;
  const top = n.y + FALLS.h, lip = sstep(26, 29, v) * sstep(46, 36, v) * sstep(22, 11, u), want = u < 3 ? top : Math.max(h, top + .5); return h + (want - h) * lip;
}
// [roads] by the quiet landing the road slips through the ridge in a short tunnel, so the hill that hides the glen keeps its shape
export const TUNNEL = { a0: -.69, a1: -.487, reach: 19.5 };
const west = a => a > Math.PI ? a - TAU : a;
export const inTunnel = (a, pad = 0) => { a = west(a); return a > TUNNEL.a0 - pad && a < TUNNEL.a1 + pad; };
export function H(x, z) {
  const h = Hraw(x, z), n = roadNear(x, z), d = Math.abs(n.d); if (d > 34) return gorge(h, x, z, n);
  let flat = ROAD.flat, ease = n.d < 0 ? 8 : 15;
  if (ROAD.park && n.d < 0) flat += ROAD.park.w * sstep(17, 12, Math.abs(Math.atan2(Math.sin(n.a - ROAD.park.a), Math.cos(n.a - ROAD.park.a))) * Math.hypot(x, z));
  const a = west(n.a), k = Math.min(sstep(-1.2, -1.02, a), sstep(-.22, -.40, a)); if (k > 0) { const t = inTunnel(a, .028); flat += ((n.d < 0 ? (t ? 10 : 8.6) : t ? 11 : 8.5) - flat) * k; ease += ((n.d < 0 ? 3.5 : t ? 3 : 3.5) - ease) * k; }   // a narrow shelf between the water and the hill
  return gorge(h + (n.y - h) * (1 - sstep(flat, flat + ease, d)), x, z, n);
}
// the ground you see from above: over the tunnel that's the untouched ridge
export function topH(x, z) { const n = roadNear(x, z); return Math.abs(n.d) < TUNNEL.reach && inTunnel(n.a) ? Hraw(x, z) : H(x, z); }
