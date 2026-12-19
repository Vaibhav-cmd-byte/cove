// Cars, a tractor and a timber truck, built from code: flat panels with painted colours, no model files.
// Every vehicle: nose towards +z, wheels on the ground at y = 0, metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = h => new THREE.Color(h), TYRE = C(0x17181a), RIM = C(0xb9bcc0), GLASS = C(0x1d2a33), SHINE = C(0x3d5563), TRIM = C(0x1f2124), CHROME = C(0xc7cacd), LAMP = C(0xfff0c4), TAIL = C(0xa01c12), WOOD = C(0x8a5f38), PLATE = C(0xe6e3d6), AMBER = C(0xd9791c);

class Kit {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col) { for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.c.push(col.r, col.g, col.b); } return this; }
  quad(a, b, c, d, col) { return this.tri(a, b, c, col).tri(a, c, d, col); }
  box(x, y, z, w, h, l, col, top = col) { const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - l / 2, z + l / 2], v = (i, j, k) => [X[i], Y[j], Z[k]];
    this.quad(v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), col).quad(v(1, 0, 0), v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), col).quad(v(1, 0, 1), v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), col).quad(v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0), col).quad(v(0, 1, 1), v(1, 1, 1), v(1, 1, 0), v(0, 1, 0), top).quad(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1), col); return this; }
  // a hull from front to back: stations [z, half width, bottom, shoulder, top, half width at the top]
  hull(st, col, deck = col, low = col) {
    const ring = ([z, w, y0, ys, yt, wt]) => [[-w * .94, y0, z], [-w, (y0 + ys) / 2, z], [-w, ys, z], [-wt, yt, z], [wt, yt, z], [w, ys, z], [w, (y0 + ys) / 2, z], [w * .94, y0, z]], R = st.map(ring), paint = [low, col, col, deck, col, col, low];
    for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < 7; j++) this.quad(R[i][j], R[i][j + 1], R[i + 1][j + 1], R[i + 1][j], paint[j]);
    for (const [r, f] of [[R[0], 1], [R[R.length - 1], 0]]) for (let j = 1; j < 7; j++) f ? this.tri(r[0], r[j + 1], r[j], col) : this.tri(r[0], r[j], r[j + 1], col);
    return this;
  }
  // a cabin: base rectangle, roof rectangle, dark glass set into painted pillars
  cabin({ z0, z1, t0, t1, w, wt, y0, y1, col, roof = col, posts = [], rearGlass = 1 }) {   // z0 front foot, z1 back foot, t0, t1 the roof's front and back
    const F = [[-w, y0, z0], [w, y0, z0], [wt, y1, t0], [-wt, y1, t0]], B = [[w, y0, z1], [-w, y0, z1], [-wt, y1, t1], [wt, y1, t1]], Rr = [[w, y0, z0], [w, y0, z1], [wt, y1, t1], [wt, y1, t0]], L = [[-w, y0, z1], [-w, y0, z0], [-wt, y1, t0], [-wt, y1, t1]];
    const at = (q, u, v, o) => { const m = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), p = m(m(q[0], q[1], u), m(q[3], q[2], u), v), e = q[1].map((x, i) => x - q[0][i]), f = q[3].map((x, i) => x - q[0][i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); return p.map((x, i) => x + n[i] / l * o); };
    const pane = (q, u0, u1, v0 = .1, v1 = .88) => { const a = at(q, u0, v0, .012), b = at(q, u1, v0, .012), c = at(q, u1, v1, .012), d = at(q, u0, v1, .012); this.quad(a, b, c, d, GLASS); const g = (u, v) => at(q, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, .016); this.quad(g(.12, .08), g(.3, .08), g(.52, .92), g(.34, .92), SHINE); };
    for (const q of [F, B, Rr, L]) this.quad(...q, col);
    pane(F, .06, .94); if (rearGlass) pane(B, .1, .9, .16, .86);
    const cut = [0, ...posts, 1]; for (let i = 0; i + 1 < cut.length; i++) { const a = cut[i] + .035, b = cut[i + 1] - .035; pane(Rr, a, b); pane(L, 1 - b, 1 - a); }
    const o = .05, h = .07, t = [[-wt - .03, y1, t0 + o], [wt + .03, y1, t0 + o], [wt + .03, y1, t1 - o], [-wt - .03, y1, t1 - o]], T = t.map(v => [v[0] * .94, v[1] + h, v[2] + (v[2] > (t0 + t1) / 2 ? -.08 : .08)]);
    for (let i = 0; i < 4; i++) this.quad(t[i], t[(i + 1) % 4], T[(i + 1) % 4], T[i], roof); this.quad(T[0], T[1], T[2], T[3], roof); return this;
  }
  // dark wheel arch with a painted lip, standing a little proud of the side
  arch(x, y, z, r, col) { const s = Math.sign(x), N = 9, P = (k, q, o) => { const a = k / N * Math.PI; return [x + s * o, Math.max(.2, y + Math.sin(a) * q), z + Math.cos(a) * q]; };
    for (let k = 0; k < N; k++) { const a = P(k, r, .02), b = P(k + 1, r, .02), c = [x + s * .02, y, z], A = P(k, r * 1.16, .045), B = P(k + 1, r * 1.16, .045), a2 = P(k, r, .045), b2 = P(k + 1, r, .045), A0 = P(k, r * 1.2, -.03), B0 = P(k + 1, r * 1.2, -.03); s > 0 ? this.tri(c, b, a, TRIM).quad(a2, b2, B, A, col).quad(A, B, B0, A0, col) : this.tri(c, a, b, TRIM).quad(b2, a2, A, B, col).quad(B, A, A0, B0, col); } return this; }
  tube(a, b, r, col, n = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), u = new THREE.Vector3(Math.abs(d.y) > .9 ? 1 : 0, Math.abs(d.y) > .9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u), P = (o, k) => { const q = k / n * 6.2832; return [o.x + (u.x * Math.cos(q) + v.x * Math.sin(q)) * r, o.y + (u.y * Math.cos(q) + v.y * Math.sin(q)) * r, o.z + (u.z * Math.cos(q) + v.z * Math.sin(q)) * r]; };
    for (let k = 0; k < n; k++) { this.quad(P(A, k), P(A, k + 1), P(B, k + 1), P(B, k), col); this.tri(a, P(A, k + 1), P(A, k), col).tri(b, P(B, k), P(B, k + 1), col); } return this; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; }
}

// a wheel lying along x: chunky tyre, shaped rim, hub and spokes on both faces
function wheel(r, w, rim = RIM, hub = TRIM) {
  const k = new Kit(), N = 16, prof = [[-w / 2, r * .62], [-w / 2, r * .9], [-w * .36, r], [w * .36, r], [w / 2, r * .9], [w / 2, r * .62]], P = (i, [x, q]) => { const a = i / N * 6.2832; return [x, Math.sin(a) * q, Math.cos(a) * q]; };
  for (let i = 0; i < N; i++) { for (let j = 0; j + 1 < prof.length; j++) k.quad(P(i, prof[j]), P(i, prof[j + 1]), P(i + 1, prof[j + 1]), P(i + 1, prof[j]), TYRE);
    for (const s of [-1, 1]) { const a = P(i, [s * w * .5, r * .62]), b = P(i + 1, [s * w * .5, r * .62]), c = P(i, [s * w * .3, r * .5]), d = P(i + 1, [s * w * .3, r * .5]), e = P(i, [s * w * .42, r * .2]), f = P(i + 1, [s * w * .42, r * .2]), h = [s * w * .46, 0, 0], col = i % 4 < 2 ? rim : rim.clone().multiplyScalar(.45); s > 0 ? k.quad(a, c, d, b, rim).quad(c, e, f, d, col).tri(e, h, f, hub) : k.quad(a, b, d, c, rim).quad(c, d, f, e, col).tri(e, f, h, hub); } }
  return k.geo();
}
const lamps = (k, x, y, z, s, round) => { for (const q of [-1, 1]) { round ? k.tube([q * x, y, z - .05], [q * x, y, z + .045], s, CHROME, 10).tube([q * x, y, z], [q * x, y, z + .06], s * .78, LAMP, 10) : k.box(q * x, y - s * .6, z, s * 1.9, s * 1.2, .05, LAMP); } };
const mirrors = (k, x, y, z, col) => { for (const s of [-1, 1]) k.box(s * (x + .12), y, z, .2, .15, .08, col); };

// ---- the four cars you can drive ----
const build = {
  pickup() {
    const k = new Kit(), m = C(0xd08a1c), d = C(0xb87412), W = .93;
    k.hull([[2.36, .84, .42, .78, .86, .78], [2.28, W, .36, .86, .98, .84], [.95, W, .34, .92, 1.06, .86], [.5, W, .34, .95, 1.08, .88], [-.42, W, .34, .95, 1.08, .88]], m, m, d);
    k.hull([[-.42, W, .34, .95, 1.02, .9], [-2.3, W, .36, .95, 1.02, .9], [-2.38, .88, .42, .92, 1, .86]], m, TRIM, d);   // the bed, open on top
    for (const s of [-1, 1]) { k.box(s * .88, .98, -1.4, .1, .2, 1.94, m); k.quad([s * .82, 1.17, -.45], [s * .82, 1.17, -2.35], [s * .82, 1.02, -2.35], [s * .82, 1.02, -.45], d).quad([s * .82, 1.02, -.45], [s * .82, 1.02, -2.35], [s * .82, 1.17, -2.35], [s * .82, 1.17, -.45], d); } k.box(0, .98, -2.34, 1.84, .2, .08, m);
    k.cabin({ z0: .92, z1: -.4, t0: .36, t1: -.3, w: .86, wt: .7, y0: 1.06, y1: 1.7, col: m, posts: [], roof: C(0xefe3c8) });
    k.box(0, .52, 2.36, 1.5, .26, .06, TRIM); for (let i = 0; i < 4; i++) k.box(0, .55 + i * .055, 2.4, 1.42, .02, .02, CHROME); k.box(0, .3, 2.42, 1.9, .17, .16, CHROME); k.box(0, .3, -2.43, 1.86, .16, .14, CHROME);
    lamps(k, .72, .74, 2.34, .13, 1); for (const s of [-1, 1]) { k.box(s * .8, .62, -2.39, .16, .28, .05, TAIL); k.box(s * .8, .45, 2.4, .16, .07, .04, AMBER); k.box(s * .945, .62, -.2, .02, .06, 3.1, C(0xefe3c8)); k.box(s * .95, .98, -.18, .03, .035, .16, CHROME); }
    k.box(0, .62, -2.4, .5, .13, .03, PLATE); k.box(0, .33, 2.51, .46, .12, .02, PLATE); mirrors(k, .86, 1.12, .7, TRIM);
    const crate = (x, z, s, h) => { k.box(x, 1.02, z, s, h, s, WOOD, C(0xa5764a)); for (const q of [.15, .5, .85]) k.box(x, 1.02 + h * q - .02, z, s + .03, .035, s + .03, C(0x6b4626)); }; crate(-.38, -.95, .62, .5); crate(.36, -1.1, .5, .34); crate(.3, -1.85, .56, .42); k.tube([-.62, 1.16, -1.85], [.0, 1.16, -1.95], .14, C(0x9a8f7a), 8);
    return { k, r: .39, w: .26, axle: [1.5, -1.45], track: .84, col: m, rim: C(0xe9e6dc) };
  },
  wagon() {
    const k = new Kit(), m = C(0x24425f), d = C(0x1b3349), W = .92, wood = C(0x8d5c33);
    k.hull([[2.34, .8, .42, .74, .82, .74], [2.24, W, .34, .82, .92, .82], [.95, W, .32, .88, 1.0, .85], [-2.2, W, .34, .88, 1.0, .86], [-2.34, .86, .42, .84, .96, .8]], m, m, d);
    k.cabin({ z0: 1.02, z1: -2.22, t0: .34, t1: -1.98, w: .85, wt: .68, y0: .98, y1: 1.55, col: m, posts: [.36, .68], roof: C(0xdfe3e2) });
    for (const s of [-1, 1]) { k.box(s * .925, .56, -.55, .025, .27, 2.0, wood); for (const z of [.44, -1.55]) k.box(s * .932, .54, z, .03, .31, .04, C(0xc79a63)); for (const y of [.53, .83]) k.box(s * .932, y, -.55, .03, .035, 2.02, C(0xc79a63)); k.box(s * .56, 1.66, -.85, .04, .05, 2.0, CHROME); k.box(s * .77, .56, -2.35, .2, .24, .05, TAIL); k.box(s * .94, .9, .2, .03, .03, .16, CHROME); }
    for (const z of [-.1, -1.6]) k.box(0, 1.66, z, 1.2, .04, .05, CHROME); k.box(-.1, 1.7, -.95, .8, .18, .95, C(0xa4532e)); k.box(.34, 1.7, -1.35, .3, .24, .4, C(0x5c6b48)); for (const z of [-.7, -1.2]) k.box(-.1, 1.7, z, .83, .2, .05, C(0x4b2f1c));   // luggage on the roof
    k.box(0, .5, 2.33, 1.36, .24, .05, TRIM); for (let i = 0; i < 9; i++) k.box(-.6 + i * .15, .52, 2.36, .025, .2, .02, CHROME); k.box(0, .28, 2.4, 1.84, .15, .14, CHROME); k.box(0, .28, -2.4, 1.84, .15, .14, CHROME); lamps(k, .7, .68, 2.3, .125, 1); k.box(0, .6, -2.37, .5, .13, .03, PLATE); k.box(0, .3, 2.48, .46, .12, .02, PLATE); mirrors(k, .84, 1.04, .78, CHROME);
    return { k, r: .36, w: .23, axle: [1.45, -1.42], track: .83, col: m, rim: CHROME };
  },
  jeep() {
    const k = new Kit(), m = C(0xa8321f), d = C(0x84240f), W = .78;
    k.hull([[2.02, .62, .5, .98, 1.06, .56], [1.96, .66, .48, 1.0, 1.1, .6], [.72, .74, .48, 1.06, 1.16, .68], [.66, W, .46, 1.08, 1.14, W - .04], [-1.86, W, .46, 1.08, 1.14, W - .04], [-1.92, W - .04, .5, 1.04, 1.1, W - .08]], m, m, d);
    k.cabin({ z0: .62, z1: -1.84, t0: .48, t1: -1.78, w: .74, wt: .68, y0: 1.13, y1: 1.8, col: C(0xe4d9bd), posts: [.36, .7], roof: C(0xd8caa6) });
    for (const s of [-1, 1]) { for (const [z, l] of [[1.38, 1.04], [-1.2, 1.0]]) { k.box(s * .88, .9, z, .28, .07, l, TRIM); k.box(s * .88, .62, z + l / 2 - .03, .28, .3, .06, TRIM); k.box(s * .88, .62, z - l / 2 + .03, .28, .3, .06, TRIM); } k.box(s * .86, .44, .1, .22, .06, 1.2, TRIM); k.box(s * .7, .78, -1.94, .14, .2, .05, TAIL); k.box(s * .86, .97, 1.8, .12, .06, .12, AMBER); }
    for (let i = 0; i < 7; i++) k.box(-.3 + i * .1, .62, 2.03, .045, .34, .03, TRIM); k.tube([0, .98, -2.12], [0, .98, -1.92], .38, TYRE, 14).tube([0, .98, -2.15], [0, .98, -2.0], .2, CHROME, 10); k.box(0, .42, 2.2, 1.62, .18, .2, TRIM); k.box(0, .42, -2.06, 1.5, .16, .16, TRIM); lamps(k, .48, .84, 2.0, .125, 1); k.box(0, .46, 2.31, .46, .12, .02, PLATE); mirrors(k, .78, 1.2, .55, TRIM);
    for (const s of [-.45, -.15, .15, .45]) k.tube([s, 1.97, .36], [s, 1.97, .46], .085, LAMP, 8); k.box(0, 1.87, .36, 1.2, .03, .06, TRIM); k.tube([-.4, 1.9, -1.0], [.4, 1.9, -1.0], .12, C(0x6f7d52), 8); for (const z of [-.2, -1.5]) k.box(0, 1.87, z, 1.36, .035, .05, TRIM);
    return { k, r: .44, w: .28, axle: [1.36, -1.2], track: .82, col: null, rim: C(0xd9d3c4) };
  },
  classic() {
    const k = new Kit(), m = C(0x3f9a93), d = C(0x2d7671), cream = C(0xf1e8d2), W = .87;
    k.hull([[2.2, .66, .4, .58, .68, .56], [2.06, .82, .32, .7, .8, .68], [1.35, W, .28, .76, .88, .74], [.6, W, .28, .78, .92, .78], [-1.0, W, .28, .78, .92, .78], [-1.75, W - .02, .3, .74, .84, .7], [-2.16, .74, .4, .62, .7, .58]], m, m, cream);
    k.cabin({ z0: .78, z1: -1.12, t0: .16, t1: -.62, w: .77, wt: .58, y0: .9, y1: 1.34, col: m, posts: [.62], roof: cream });
    for (const s of [-1, 1]) { k.box(s * .88, .56, -.1, .022, .045, 3.0, CHROME); k.box(s * .24, .875, .98, .22, .03, .8, cream); k.tube([s * .62, .6, -2.13], [s * .62, .6, -2.2], .085, TAIL, 10); k.box(s * .885, .72, -.35, .03, .03, .14, CHROME); }
    k.box(0, .44, 2.16, .95, .18, .07, TRIM); for (let i = 0; i < 3; i++) k.box(0, .47 + i * .055, 2.21, .9, .016, .02, CHROME); k.box(0, .28, 2.22, 1.56, .11, .12, CHROME); k.box(0, .28, -2.2, 1.52, .11, .12, CHROME); lamps(k, .53, .54, 2.2, .1, 1); k.box(0, .42, -2.2, .46, .12, .03, PLATE); mirrors(k, .74, .94, .55, CHROME);
    return { k, r: .34, w: .2, axle: [1.32, -1.28], track: .79, col: m, rim: CHROME };
  },
};
export function buildCar(id) {
  const { k, r, w, axle, track, col, rim } = build[id]();
  for (const z of axle) for (const s of [-1, 1]) if (col) k.arch(s * (track + w * .28), r, z, r * 1.13, col);
  const g = wheel(r, w, rim), W = []; for (const [z, front] of [[axle[0], true], [axle[1], false]]) for (const s of [-1, 1]) W.push({ x: s * (track + w * .02 + (col ? .09 : .05)), y: r, z, front });
  k.box(0, r * .8, (axle[0] + axle[1]) / 2, .9, .16, axle[0] - axle[1], TRIM);
  return { body: k.geo(), wheel: g, r, wheels: W };
}

// ---- things that just stand about ----
export function buildTractor() {
  const k = new Kit(), m = C(0xb23a22), y = C(0xe0b24a), G = []; const add = (g, x, yy, z) => G.push(g.translate(x, yy, z));
  k.hull([[1.72, .28, .72, 1.12, 1.2, .24], [1.6, .34, .68, 1.2, 1.3, .28], [.1, .36, .66, 1.24, 1.34, .3]], m, m, TRIM); k.box(0, .6, -.5, .7, .5, 1.3, TRIM); for (let i = 0; i < 4; i++) k.box(0, .78 + i * .1, 1.73, .42, .03, .03, y); k.box(0, .98, .8, .72, .05, 1.2, y);
  for (const s of [-1, 1]) { k.box(s * .68, 1.36, -.72, .42, .07, 1.3, m); k.box(s * .68, 1.0, -1.36, .42, .42, .07, m); k.box(s * .22, 1.02, 1.72, .12, .12, .06, LAMP); for (const z of [.02, -1.2]) k.tube([s * .48, 1.3, z], [s * .44, 2.2, z - .04], .035, TRIM); }
  k.box(0, 2.2, -.6, 1.2, .07, 1.5, y); k.box(0, 1.1, -.8, .5, .12, .46, C(0x3a2a1c)); k.box(0, 1.2, -1.05, .5, .45, .08, C(0x3a2a1c)); k.tube([0, 1.3, .1], [0, 1.52, -.12], .03, TRIM).tube([0, 1.5, -.1], [0, 1.54, -.14], .2, TRIM, 10); k.tube([.2, 1.3, 1.1], [.2, 2.0, 1.1], .045, CHROME);
  for (const s of [-1, 1]) { add(wheel(.78, .42, y), s * .74, .78, -.78); add(wheel(.42, .24, y), s * .56, .42, 1.2); }
  k.tube([0, .5, -1.2], [0, .5, -2.3], .05, TRIM); k.box(0, .74, -3.7, 1.7, .1, 2.8, WOOD); for (const s of [-1, 1]) { for (const h of [.9, 1.14]) k.box(s * .84, h, -3.7, .05, .16, 2.8, C(0x9a6b40)); for (const z of [-2.4, -3.7, -5.0]) k.box(s * .88, .78, z, .07, .56, .08, C(0x5d3e24)); add(wheel(.42, .22, y), s * .78, .42, -3.9); } for (const z of [-2.32, -5.08]) for (const h of [.9, 1.14]) k.box(0, h, z, 1.7, .16, .05, C(0x9a6b40));
  for (let i = 0; i < 6; i++) k.box((i % 2 ? .4 : -.4), .84 + (i > 3 ? .42 : 0), -2.85 - (i % 4 >> 1) * .95 - (i > 3 ? .45 : 0), .74, .42, .86, C(i % 3 ? 0xcfae58 : 0xbd9a45));   // hay bales
  G.push(k.geo()); return finish(G);
}
export function buildLogger() {
  const k = new Kit(), m = C(0x3f6b4d), G = []; const add = (g, x, y, z) => G.push(g.translate(x, y, z));
  k.hull([[4.9, .98, .7, 1.5, 1.6, .9], [4.8, 1.08, .62, 1.6, 1.72, 1.0], [3.1, 1.08, .62, 1.66, 1.76, 1.02]], m, m, TRIM); k.cabin({ z0: 4.72, z1: 3.12, t0: 4.4, t1: 3.2, w: 1.03, wt: .94, y0: 1.72, y1: 2.6, col: m, posts: [.62], roof: C(0xdad6c6) });
  k.box(0, .8, -.6, .8, .26, 8.2, TRIM); k.box(0, .55, 4.94, 2.2, .26, .16, CHROME); for (let i = 0; i < 5; i++) k.box(0, .92 + i * .11, 4.92, 1.2, .04, .03, CHROME); lamps(k, .82, 1.14, 4.86, .14, 1); for (const s of [-1, 1]) { k.box(s * .8, .95, -4.68, .22, .14, .05, TAIL); k.tube([s * .98, 1.5, 2.95], [s * .98, 3.0, 2.95], .07, CHROME, 8); }
  for (const z of [1.6, -.4, -2.4, -4.2]) { k.box(0, 1.06, z, 2.3, .12, .16, TRIM); for (const s of [-1, 1]) k.box(s * 1.1, 1.06, z, .09, 1.5, .12, TRIM); }
  const bark = [0x5b402a, 0x6a4b30, 0x4e3623], cut = C(0xd8b684); let i = 0; for (const [y, xs] of [[1.4, [-.78, -.26, .26, .78]], [1.84, [-.52, 0, .52]], [2.26, [-.26, .26]]]) for (const x of xs) { const l = 6.3 + (i * 37 % 10) * .09, r = .22 + (i * 53 % 7) * .006, z = -1.35 + (i * 29 % 9 - 4) * .06; k.tube([x, y, z - l / 2], [x, y, z + l / 2], r, C(bark[i++ % 3]), 9); for (const s of [-1, 1]) k.tube([x, y, z + s * l / 2], [x, y, z + s * (l / 2 + .012)], r * .86, cut, 9); }
  for (const z of [4.0, 1.5, .5, -3.2, -4.15]) for (const s of [-1, 1]) add(wheel(.5, .32, C(0xc9c4b4)), s * .98, .5, z);
  G.push(k.geo()); return finish(G);
}
const finish = list => mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)));

// ---- roadside ----
export function buildBarrier() {   // one 4.36 m length of steel rail on two wooden posts. The road is on the -z side
  const k = new Kit(), S = C(0x9fa5a6), D = C(0x6f7677), prof = [[-.02, .44], [-.09, .50], [-.09, .57], [-.02, .61], [-.09, .65], [-.09, .72], [-.02, .78]], L = 2.18;
  for (let i = 0; i + 1 < prof.length; i++) { const [z0, y0] = prof[i], [z1, y1] = prof[i + 1], c = i % 3 === 1 ? S : D; k.quad([L, y0, z0], [-L, y0, z0], [-L, y1, z1], [L, y1, z1], c).quad([-L, y0, z0 + .012], [L, y0, z0 + .012], [L, y1, z1 + .012], [-L, y1, z1 + .012], D); }
  for (const x of [-1.09, 1.09]) { k.box(x, -.2, .09, .15, 1.06, .16, C(0x6d5237), C(0x8a6a49)); k.box(x, .585, -.1, .1, .07, .02, C(0xe08a1e)); } return k.geo();
}
export function buildPole() {   // a timber pole with a cross-arm along x
  const k = new Kit(), W = C(0x6b4b31), P = C(0xb7c3c0); k.tube([0, -.6, 0], [0, 11.2, 0], .15, W, 8); k.box(0, 10.1, 0, 3.9, .16, .15, C(0x5c4029)); for (const s of [-1, 1]) k.tube([s * 1.1, 10.1, 0], [0, 9.2, .02], .035, TRIM, 5); for (const [x, y] of [[-1.72, 10.26], [1.72, 10.26], [0, 11.2]]) { k.tube([x, y, 0], [x, y + .16, 0], .045, TRIM, 6); k.tube([x, y + .12, 0], [x, y + .26, 0], .1, P, 8); } for (let i = 0; i < 8; i++) k.box(i % 2 ? .17 : -.17, 2.6 + i * .55, 0, .16, .03, .03, TRIM); return k.geo();
}
export function signTexture(kind) {   // drawn here, sharp at any distance
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round';
  if (kind === 'limit') { g.fillStyle = '#b91d1d'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#f7f4ea'; g.beginPath(); g.arc(128, 128, 96, 0, 7); g.fill(); g.fillStyle = '#16181a'; g.font = '700 118px "Red Hat Display",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('30', 128, 136); }
  else { const tri = q => { g.beginPath(); g.moveTo(128, 22 + q * 1.9); g.lineTo(250 - q * 1.65, 236 - q); g.lineTo(6 + q * 1.65, 236 - q); g.closePath(); }; g.fillStyle = '#b91d1d'; tri(0); g.fill(); g.fillStyle = '#f7f4ea'; tri(21); g.fill(); g.strokeStyle = g.fillStyle = '#16181a'; g.lineWidth = 15;
    if (kind === 'winding') { g.beginPath(); g.moveTo(128, 206); g.bezierCurveTo(128, 178, 98, 178, 104, 154); g.bezierCurveTo(110, 130, 152, 138, 144, 108); g.stroke(); g.beginPath(); g.moveTo(146, 84); g.lineTo(162, 114); g.lineTo(127, 112); g.fill(); }
    else if (kind === 'tunnel') { g.beginPath(); g.moveTo(84, 204); g.lineTo(84, 158); g.arc(128, 158, 44, Math.PI, 0); g.lineTo(172, 204); g.closePath(); g.fill(); g.fillStyle = '#f7f4ea'; g.beginPath(); g.moveTo(112, 204); g.lineTo(123, 152); g.lineTo(133, 152); g.lineTo(144, 204); g.fill(); }
    else { g.fillRect(100, 112, 56, 30); g.fillRect(86, 138, 84, 26); g.fillRect(92, 160, 16, 12); g.fillRect(148, 160, 16, 12); g.lineWidth = 8; for (const x of [100, 156]) { g.beginPath(); g.moveTo(x, 178); g.bezierCurveTo(x + 14, 186, x - 14, 194, x, 206); g.stroke(); } } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function buildSign(kind) {   // {post, face}: the post is painted geometry, the face a textured plate looking at +z
  const k = new Kit(); k.tube([0, -.2, 0], [0, 2.35, 0], .035, C(0x8d9294), 8);
  const shape = kind === 'limit' ? new THREE.CircleGeometry(.36, 28) : (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, .4, 0, -.46, -.4, 0, .46, -.4, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([.5, .914, .023, .078, .977, .078], 2)); g.setIndex([0, 1, 2]); return g; })();
  const back = shape.index ? shape.toNonIndexed() : shape, p = back.attributes.position; for (let i = 0; i < p.count; i += 3) { const v = j => [p.getX(i + j), p.getY(i + j) + 2.02, .04]; k.tri(v(0), v(2), v(1), C(0x7b8183)); }
  return { post: k.geo(), face: shape.translate(0, 2.02, .05) };
}
