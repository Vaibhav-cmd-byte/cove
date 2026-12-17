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
export function H(x, z) {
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

