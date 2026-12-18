// Your own arms in first person under water. The shape is one smooth skin: forearm, palm and fingers are described
// with rounded forms that melt into each other, then turned into a mesh once. They reach, sweep and recover with your strokes.
// Local axes: -Z fingers, +Y back of the hand, thumb toward -X (a right hand; the left one is its mirror image).
import * as THREE from 'three';
import { diveMaterial } from '../world/dive-garden.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const seg = (x, y, z, s) => { const dx = s[3] - s[0], dy = s[4] - s[1], dz = s[5] - s[2], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy + (z - s[2]) * dz) / (dx * dx + dy * dy + dz * dz))); return Math.hypot(x - s[0] - dx * t, y - s[1] - dy * t, z - s[2] - dz * t) - (s[6] + (s[7] - s[6]) * t); };

function handShape() {
  const F = [];   // index to little finger: root, middle joint, tip
  [[-.032, .070, .0086], [-.0108, .081, .0088], [.0108, .076, .0085], [.0315, .058, .0075]].forEach(([x, L, r], i) => {
    const z0 = -.094 + (i === 3 ? .010 : i === 0 ? .004 : 0), sp = (i - 1.4) * .115, c = .12 + i * .035;
    const mx = x + sp * L * .5, my = .002 - c * L * .5, mz = z0 - L * .5, tx = mx + sp * L * .45, ty = my - c * 2.4 * L * .5, tz = mz - L * .47;
    F.push([[x * .9, .002, z0 + .025, mx, my, mz, r * 1.12, r], [mx, my, mz, tx, ty, tz, r, r * .80], [x, .004, z0, r * 1.2]]);
  });
  const T1 = [-.018, -.006, -.022, -.050, -.012, -.056, .0175, .0125], T2 = [-.050, -.012, -.056, -.060, -.016, -.088, .0122, .0092];
  const ARM = [0, 0, -.005, .012, -.006, .30, .0255, .046];
  return (x, y, z) => {
    const w = .034 + .10 * Math.max(-.04, Math.min(.04, -z - .055)) * .6, bx = Math.abs(x) - (w - .004), by = Math.abs(y) - .002, bz = Math.abs(z + .056) - .040;
    let d = Math.hypot(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, by, bz), 0) - .0128;
    let f = 9; for (const [a, b, k] of F) { let q = smin(seg(x, y, z, a), seg(x, y, z, b), .003); q = smin(q, Math.hypot(x - k[0], y - k[1], z - k[2]) - k[3], .008); f = Math.min(f, q); }
    d = smin(smin(d, f, .010), Math.min(seg(x, y, z, T1), seg(x, y, z, T2)), .016);
    // the wrist is wider than it is thick
    return smin(d, seg(x * .88, y * 1.16, z, ARM) * .93, .03);
  };
}
// surface nets: one vertex per cell the skin passes through, joined into quads
function skinMesh(f, lo, hi, h) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n, v = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], idx = [], at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) if (v[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))] < 0) m |= 1 << q; if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, c = 0; for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) { if (q & b) continue; const e = q | b; if ((m >> q & 1) === (m >> e & 1)) continue; const va = v[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))], vb = v[at(i + (e & 1), j + (e >> 1 & 1), k + (e >> 2))], t = va / (va - vb); x += (q & 1) + (b === 1 ? t : 0); y += (q >> 1 & 1) + (b === 2 ? t : 0); z += (q >> 2) + (b === 4 ? t : 0); c++; }
    const X = lo[0] + (i + x / c) * h, Y = lo[1] + (j + y / c) * h, Z = lo[2] + (k + z / c) * h, e = h * .35; id[at(i, j, k)] = pos.length / 3; pos.push(X, Y, Z);
    const a = f(X + e, Y, Z) - f(X - e, Y, Z), b = f(X, Y + e, Z) - f(X, Y - e, Z), g = f(X, Y, Z + e) - f(X, Y, Z - e), l = Math.hypot(a, b, g) || 1; nor.push(a / l, b / l, g / l);
  }
  const face = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) face(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== v[at(i, j + 1, k)] < 0) face(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== v[at(i, j, k + 1)] < 0) face(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

export function createSwimArms({ scene, camera, timeU }) {
  const geo = skinMesh(handShape(), [-.084, -.075, -.205], [.072, .062, .285], .0036);
  const mat = diveMaterial('skin', { color: 0xb27650 }, { frag: `dSoft=2.9;float f=d3(vL*160.)*.5+d3(vL*380.)*.5;a*=.80+.22*f+.14*d3(vL*38.);
    float nk=smoothstep(-.075,-.150,vL.z);a=mix(a,a*vec3(1.10,.88,.82),nk*.6);   // knuckles and fingertips a touch warmer
    n=normalize(n+(vec3(d3(vL*300.),d3(vL*300.+31.),d3(vL*300.+67.))-.5)*.12);tr=.10;gl=.10;` });
  mat.userData.timeU = timeU;
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const arms = [1, -1].map(s => { const m = new THREE.Mesh(geo, mat); m.scale.x = s; m.frustumCulled = false; m.rotation.order = 'YXZ'; group.add(m); return { s, m }; });
  // one stroke: [time, x, y, z, turn out, tilt up, roll], for the right hand; the left mirrors it
  const KEY = [[0, .125, -.150, -.46, -.12, .30, .10], [.30, .135, -.150, -.49, -.08, .26, .12], [.46, .30, -.165, -.45, .55, .22, .55], [.62, .46, -.26, -.27, 1.0, .1, .75], [.76, .26, -.42, -.20, .1, .25, .2], [.90, .11, -.27, -.34, -.22, .42, 0], [1, .125, -.150, -.46, -.12, .30, .10]];
  const pose = p => { let i = 0; while (i < KEY.length - 2 && p > KEY[i + 1][0]) i++; const a = KEY[i], b = KEY[i + 1], u = Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0]))), e = u * u * (3 - 2 * u); return a.map((v, k) => v + (b[k] - v) * e); };
  let move = 0;
  return {
    group,
    // on: first person and under; phase: the stroke; speed 0..1
    update(on, dt, t, phase, speed) {
      group.visible = on; if (!on) return;
      move += (Math.min(1, speed * 2) - move) * Math.min(1, dt * 2.5);
      group.position.copy(camera.position); group.quaternion.copy(camera.quaternion);
      const narrow = Math.max(.5, Math.min(1, camera.aspect / 1.25));   // a phone held upright: bring the hands in
      for (const { s, m } of arms) {
        const k = pose(phase % 1), sc = Math.sin(t * 1.5 + (s > 0 ? 0 : .7)), I = [0, .215 + .035 * sc, -.185 + .012 * Math.sin(t * 1.1 + s), -.43, -.10 + .16 * sc, .30, .12 + .22 * Math.cos(t * 1.5 + (s > 0 ? 0 : .7))];   // resting: hands scull gently in front of you
        const q = I.map((v, i) => v + (k[i] - v) * move);
        m.position.set(q[1] * s * narrow, q[2], q[3]); m.rotation.set(q[5], -q[4] * s, -q[6] * s);
      }
    },
  };
}
