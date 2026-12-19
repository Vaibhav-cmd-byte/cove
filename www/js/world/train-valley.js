// The train valley: what you find when you come out at the far end of the cave. A misty basin of spruces under snowy
// mountains, a single railway line, a timber bridge, and now and then a little green train that comes out of one tunnel
// and goes into another. Local frame: (0, 0) is the cave mouth, a runs sideways, b runs out into the valley.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, fbm, sstep, SITE } from './terrain-height.js';
import { VALLEY, CAVE_END, rockFace, spruceGeometry } from './hidden-falls.js';

const YE = CAVE_END.y, YF = YE - 5, YT = YF + 1.2;   // the cave mouth, the valley floor, the top of the ballast
const W = (a, b) => SITE.toWorld(CAVE_END.u + a, CAVE_END.w + b);
export const toValley = (x, z) => { const [u, w] = SITE.toLocal(x, z); return [u - CAVE_END.u, w - CAVE_END.w]; };
const TRACK = [[128, 24], [94, 27], [62, 30], [32, 35], [6, 45], [-18, 63], [-36, 88], [-50, 117], [-62, 148], [-74, 182]];
const CAR = 12.6, GAP = .9, SPEED = 8.5, REST = 38;   // metres, metres per second, quiet seconds between trains

export function createTrainValley({ scene, tMat, leafM, barkM, timeU, sky, sunDir, dotTex, winU }) {
  const root = new THREE.Group(); scene.add(root);
  const o = new THREE.Object3D(), c = new THREE.Color(); let sd = 1213; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const std = (p) => new THREE.MeshStandardMaterial(p);

  // ---- the line ----
  const line = new THREE.CatmullRomCurve3(TRACK.map(([a, b]) => new THREE.Vector3(a, 0, b)), false, 'centripetal'); line.arcLengthDivisions = 800;
  const LEN = line.getLength(), NP = Math.round(LEN), pts = line.getSpacedPoints(NP);
  const near = (a, b) => { let bi = 0, bd = 1e9; for (let i = 0; i <= NP; i++) { const q = (pts[i].x - a) ** 2 + (pts[i].z - b) ** 2; if (q < bd) { bd = q; bi = i; } } return { d: Math.sqrt(bd), i: bi, s: bi / NP * LEN }; };
  const sA = near(94, 27).s, sB = near(-62, 148).s;                                     // the two tunnel mouths
  const at = s => { const k = Math.min(1, Math.max(0, s / LEN)), p = line.getPointAt(k), t = line.getTangentAt(k); return { p, t }; };
  // the gorge the bridge crosses
  const G0 = at(near(-43, 102).s), gd = [-G0.t.z, G0.t.x], gorge = (a, b) => { const x = a - G0.p.x, z = b - G0.p.z, l = x * gd[0] + z * gd[1]; return Math.abs(x * gd[1] - z * gd[0] + 7 * Math.sin(l * .045) * sstep(8, 40, Math.abs(l))); };
  const bridge = [near(-43, 102).s - 15, near(-43, 102).s + 15];
  // the hills the tunnels go into
  const mouths = [[sA, -1], [sB, 1]].map(([s, sign]) => { const { p, t } = at(s); return { p, t: [t.x * sign, t.z * sign], s }; });
  const into = (m, a, b) => { const x = a - m.p.x, z = b - m.p.z; return [x * m.t[0] + z * m.t[1], x * -m.t[1] + z * m.t[0]]; };

  function raw(a, b) {
    const rr = Math.hypot((a + 10) / 1.1, b - 78), n = fbm(a * .022 + 3, b * .022, 3);
    let h = YF + n * 2.6 + sstep(88, 215, rr) * (58 + 46 * fbm(a * .011 + 9, b * .011, 3)) + sstep(30, 90, rr) * 2.5 * noise(a * .03, b * .03);
    h += sstep(2, -34, b) * 30;                                                         // the mountain you came through
    h += (YE - h) * (1 - sstep(8, 27, Math.hypot(a * .8, b - 2)));                       // a shelf outside the cave, sloping down to the meadow
    for (const m of mouths) { const [q, l] = into(m, a, b); h = Math.max(h, YT - 1 + (27 + 5 * noise(a * .05, b * .05)) * sstep(-3, 20, q) * sstep(52, 10, Math.abs(l)) * sstep(120, 70, q)); }
    const g = 1 - sstep(2.5, 13, gorge(a, b)); h += (YF - 7.2 - h) * g * sstep(130, 90, rr);
    return h;
  }
  function V(a, b) {
    let h = raw(a, b); const n = near(a, b);
    if (n.s > sA - 4 && n.s < sB + 4) { const k = (1 - sstep(2.8, 10, n.d)) * (1 - sstep(bridge[0] - 5, bridge[0] + 3, n.s) * sstep(bridge[1] + 5, bridge[1] - 3, n.s)); h += (YT - .42 - h) * k; }
    const box = Math.hypot(Math.max(Math.abs(a) - 27, 0), Math.max(b - 3, -27 - b, 0)); h += (YE - .35 - h) * (1 - sstep(0, 8, box)) * (b < 4 ? 1 : 1 - sstep(4, 10, b));   // the hill is hollow behind the rock face
    return h;
  }
  // ---- ground ----
  const SEG = 132, SIZE = 470, ca = -12, cb = 92, cell = SIZE / SEG, hs = new Float32Array((SEG + 1) ** 2);
  for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) hs[j * (SEG + 1) + i] = V(ca - SIZE / 2 + i * cell, cb - SIZE / 2 + j * cell);
  const bed = (a, b) => { const gx = Math.min(Math.max((a - ca + SIZE / 2) / cell, 0), SEG - .001), gz = Math.min(Math.max((b - cb + SIZE / 2) / cell, 0), SEG - .001), i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, q = j * (SEG + 1) + i, A = hs[q], D = hs[q + 1], B = hs[q + SEG + 1], C = hs[q + SEG + 2]; return fx + fz < 1 ? A + (D - A) * fx + (B - A) * fz : C + (B - C) * (1 - fx) + (D - C) * (1 - fz); };
  {
    const pos = [], id = [], col = [], g1 = new THREE.Color(.085, .115, .045), g2 = new THREE.Color(.175, .18, .085), rock = new THREE.Color(.21, .205, .19), rock2 = new THREE.Color(.34, .335, .32), needle = new THREE.Color(.10, .085, .05), gravel = new THREE.Color(.19, .18, .16), t = new THREE.Color();
    for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) { const [x, z] = W(ca - SIZE / 2 + i * cell, cb - SIZE / 2 + j * cell); pos.push(x, hs[j * (SEG + 1) + i], z); }
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const q = j * (SEG + 1) + i, A = ca - SIZE / 2 + (i + .5) * cell, B = cb - SIZE / 2 + (j + .5) * cell;
      const hole = v => mouths.some(m => { const [e, l] = into(m, A, B); return e > -1.5 && e < 24 && Math.abs(l) < 6.4 && Math.min(...v.map(k => hs[k])) < YT + 7.6; });   // leave the tunnels open
      for (const v of [[q, q + SEG + 1, q + 1], [q + 1, q + SEG + 1, q + SEG + 2]]) if (!hole(v)) id.push(v[0], v[2], v[1]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(id); g.computeVertexNormals();
    if (g.attributes.normal.getY(SEG * 40 + 60) < 0) { for (let k = 0; k < id.length; k += 3) [id[k], id[k + 1]] = [id[k + 1], id[k]]; g.setIndex(id); g.computeVertexNormals(); }
    for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) {
      const a = ca - SIZE / 2 + i * cell, b = cb - SIZE / 2 + j * cell, y = hs[j * (SEG + 1) + i], ny = g.attributes.normal.getY(j * (SEG + 1) + i), v = fbm(a * .03, b * .03, 3) * .5 + .5, n = near(a, b);
      c.copy(g1).lerp(g2, v).lerp(needle, sstep(.45, .7, fbm(a * .05 + 20, b * .05, 2) * .5 + .5) * .6); t.copy(rock).lerp(rock2, sstep(40, 90, y) * .6 + v * .35); c.lerp(t, Math.max(sstep(.88, .68, ny), sstep(60, 95, y))); if (n.d < 7) c.lerp(gravel, sstep(5.5, 2, n.d) * .8); col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, tMat); m.receiveShadow = true; root.add(m);
  }
  // ---- the rock around the cave mouth ----
  { const frame = (u, w) => W(u, -w); root.add(rockFace({ frame, y0: YE, curve: u => -9 * (1 - Math.exp(-((u / 19) ** 2))), height: u => 12 - 4 * sstep(10, 32, Math.abs(u)) + noise(u * .3, 7) * 1.5, lip: .6, half: 33, seed: 11 })); }

  // ---- mountains all round, fading into the air ----
  const mtM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, uniforms: { uHor: { value: sky.HOR }, uSunC: { value: sky.SUNC }, uSun: { value: sunDir }, uLi: { value: 1 }, uNight: { value: 0 } },
    vertexShader: `attribute float haze;varying vec3 vC,vN;varying float vH,vY;void main(){vC=color;vH=haze;vN=normal;vY=position.y;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 uHor,uSunC,uSun;uniform float uLi,uNight;varying vec3 vC,vN;varying float vH,vY;void main(){vec3 n=normalize(vN);if(n.y<0.)n=-n;
      vec3 l=uHor*(.45+.25*n.y)+uSunC*max(dot(n,normalize(uSun+vec3(0.,.25,0.))),0.)*.75*uLi;float h=clamp(vH+(1.-vH)*exp(-max(vY-10.,0.)*.030),0.,1.);gl_FragColor=vec4(mix(vC*l,uHor*.97,h),1.);}` });
  {
    const parts = [], ring = (R, depth, h0, h1, haze, seed, snowY, rows) => {
      const N = 150, p = [], cl = [], hz = [], id = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= N; i++) {
        const an = i / N * 6.28319, dx = Math.cos(an), dz = Math.sin(an), v = j / rows, rad = R + (v - .5) * depth, a = ca + dx * rad, b = cb + dz * rad;
        const ridge = (f, q) => 1 - Math.abs(noise(dx * rad * f + q, dz * rad * f - q)), main = Math.pow(ridge(.0052, seed), 2) * .7 + ridge(.013, seed + 5) * .28 + ridge(.034, seed) * .13 + ridge(.08, seed) * .045;
        const peak = seed > 10 ? 1 + .75 * Math.exp(-(((an - 1.98 - 6.283 * Math.round((an - 1.98) / 6.283)) / .21) ** 2)) : 1;   // one great peak right above the far tunnel
        const prof = Math.sin(Math.min(1, v * 1.25) * Math.PI * .5) * (v > .8 ? 1 - (v - .8) * 2 : 1), y = (h0 + (h1 - h0) * main * peak) * prof - 6, [x, z] = W(a, b); p.push(x, y, z);
        const sn = sstep(snowY - 22, snowY + 26, y + 24 * noise(x * .02, z * .02) + 14 * noise(x * .07, z * .07)); c.setRGB(.115 - .06 * (snowY > 400), .13 - .035 * (snowY > 400), .135 - .07 * (snowY > 400)); c.lerp(new THREE.Color(.82, .86, .93), sn); cl.push(c.r, c.g, c.b); hz.push(haze);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) { const q = j * (N + 1) + i; id.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('haze', new THREE.Float32BufferAttribute(hz, 1)); g.setIndex(id); const f = g.toNonIndexed(); f.computeVertexNormals(); parts.push(f);
    };
    ring(330, 170, 34, 92, .42, 3, 999, 7); ring(760, 420, 70, 285, .50, 21, 150, 12);
    root.add(new THREE.Mesh(mergeGeometries(parts), mtM));
  }

  // ---- spruces: thick on the slopes and along the line, with the meadow below the cave and the view down the track left open ----
  const seg = (a, b, x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, k = Math.min(1, Math.max(0, ((a - x0) * dx + (b - z0) * dz) / (dx * dx + dz * dz))); return Math.hypot(a - x0 - dx * k, b - z0 - dz * k); };
  const trees = [], trunks = [];
  {
    const L = [], grid = new Set();
    for (let i = 0; i < 30000 && L.length < 1250; i++) {
      const wide = i < 14000, a = wide ? -70 + r() * 150 : ca + (r() - .5) * 400, b = wide ? 2 + r() * 165 : cb + (r() - .5) * 400, h = bed(a, b), n = near(a, b); if (h > 78 || n.d < 6.3 || mouths.some(m => Math.hypot(a - m.p.x, b - m.p.z) < 12)) continue;   // branches clear of the train
      if (gorge(a, b) < 8 && Math.hypot(a + 10, b - 78) < 115) continue; if (b < 7 && Math.abs(a) < 36) continue;
      if (Math.abs(bed(a + 2, b) - bed(a - 2, b)) + Math.abs(bed(a, b + 2) - bed(a, b - 2)) > 5.4) continue;
      const open = Math.min(seg(a, b, 0, 4, 14, 36) / 15, seg(a, b, 2, 8, -16, 50) / 13, seg(a, b, 0, 10, -58, 140) / 8); if (open < 1) continue;
      if (fbm(a * .03 + 7, b * .03, 2) < -.22 && n.d > 14) continue; const k = Math.floor(a / 2.6) + ',' + Math.floor(b / 2.6); if (grid.has(k)) continue; grid.add(k); L.push([a, b, h]);
      if (b < 60 && Math.hypot(a, b) < 70) trunks.push([a, b]);
    }
    const tg = new THREE.CylinderGeometry(.1, .3, 5.4, 5, 1, true).translate(0, 2.3, 0), groups = [L.filter(q => Math.hypot(q[0] + 8, q[1] - 45) < 75), L.filter(q => Math.hypot(q[0] + 8, q[1] - 45) >= 75)];
    groups.forEach((Q, far) => { const g = spruceGeometry(!far), m = new THREE.InstancedMesh(g, leafM, Q.length), mt = new THREE.InstancedMesh(tg, barkM, Q.length);
      Q.forEach(([a, b, h], i) => { const [x, z] = W(a, b), s = .75 + r() * .85; o.position.set(x, h - .35, z); o.rotation.set(0, r() * 6.28, 0); o.scale.set(s, s * (1 + r() * .45), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); mt.setMatrixAt(i, o.matrix); c.setRGB(.036 + r() * .036, .066 + r() * .04, .030 + r() * .018); m.setColorAt(i, c); });
      for (const q of [m, mt]) { q.userData.full = Q.length; q.castShadow = !far; q.computeBoundingSphere(); root.add(q); trees.push(q); } });
  }
  // ---- grass, boulders ----
  {
    const bl = []; for (let i = 0; i < 7; i++) { const h = .34 + (i % 3) * .16, g = new THREE.ConeGeometry(.018, h, 3); g.translate(0, h / 2, 0); g.rotateZ((i - 3) * .14); g.rotateY(i * 1.3); g.translate(Math.cos(i * 2.4) * .13, 0, Math.sin(i * 2.4) * .13); bl.push(g); }
    const g = mergeGeometries(bl), L = []; for (let i = 0; i < 9000 && L.length < 1700; i++) { const a = (r() - .5) * 80, b = 3 + r() * 46; if (near(a, b).d < 2.8 || Math.hypot(a, b - 2) < 4 || fbm(a * .09, b * .09, 2) < -.2) continue; L.push([a, b]); }
    const m = new THREE.InstancedMesh(g, std({ roughness: .85 }), L.length); L.forEach(([a, b], i) => { const [x, z] = W(a, b), s = .7 + r() * .9; o.position.set(x, bed(a, b) - .03, z); o.rotation.set(0, r() * 6.28, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const d = r(); c.setRGB(.09 + d * .08, .115 + d * .065, .045 + d * .025); m.setColorAt(i, c); });
    m.userData.full = L.length; m.computeBoundingSphere(); root.add(m); trees.push(m);
    const rg = new THREE.DodecahedronGeometry(1, 1); { const q = rg.attributes.position; for (let i = 0; i < q.count; i++) { const k = 1 + .3 * noise(q.getX(i) * 2.1 + q.getY(i) * 1.3, q.getZ(i) * 2.1); q.setXYZ(i, q.getX(i) * k, q.getY(i) * k * .6, q.getZ(i) * k); } rg.computeVertexNormals(); }
    const R = []; for (let i = 0; i < 2000 && R.length < 110; i++) { const a = -8 + (r() - .5) * 150, b = 4 + r() * 130, n = near(a, b); if (n.d < 4.4 || seg(a, b, 0, 0, 2, 26) < 4) continue; R.push([a, b, .3 + r() * r() * 2.2]); }
    const rm = new THREE.InstancedMesh(rg, std({ roughness: .9, flatShading: true }), R.length); R.forEach(([a, b, s], i) => { const [x, z] = W(a, b); o.position.set(x, bed(a, b) - s * .15, z); o.rotation.set(r() * .4, r() * 6.28, r() * .4); o.scale.setScalar(s); o.updateMatrix(); rm.setMatrixAt(i, o.matrix); const q = .17 + r() * .13; c.setRGB(q, q * .98, q * .92); rm.setColorAt(i, c); if (s > .6 && b < 60) trunks.push([a, b, s * .95]); });
    rm.castShadow = rm.receiveShadow = true; rm.computeBoundingSphere(); root.add(rm);
  }

  // ---- track: ballast, sleepers, rails ----
  const wood = std({ color: 0x4a3a2b, roughness: .92 }), dark = std({ color: 0x33281e, roughness: .95 }), steel = std({ color: 0x7a7672, roughness: .38, metalness: .75 });
  const sweep = (prof, s0, s1, step, mat) => { const n = Math.ceil((s1 - s0) / step), p = [], id = [], k = prof.length; for (let i = 0; i <= n; i++) { const { p: q, t } = at(s0 + (s1 - s0) * i / n); for (const [l, y] of prof) { const [x, z] = W(q.x - t.z * l, q.z + t.x * l); p.push(x, YT + y, z); } } for (let i = 0; i < n; i++) for (let j = 0; j < k - 1; j++) { const a = i * k + j; id.push(a, a + 1, a + k, a + 1, a + k + 1, a + k); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); const f = g.toNonIndexed(); f.computeVertexNormals(); const m = new THREE.Mesh(f, mat); m.receiveShadow = true; root.add(m); return m; };
  const S0 = 3, S1 = LEN - 3, gravelM = std({ color: 0x5f5a52, roughness: 1, side: THREE.DoubleSide });
  for (const [a, b] of [[S0, bridge[0] - 1], [bridge[1] + 1, S1]]) sweep([[-2.5, -.75], [-1.55, -.03], [1.55, -.03], [2.5, -.75]], a, b, 2, gravelM);
  steel.side = THREE.DoubleSide; for (const l of [-.75, .75]) sweep([[l - .045, .06], [l - .035, .2], [l + .035, .2], [l + .045, .06]], S0, S1, 1.5, steel);
  { const n = Math.floor((S1 - S0) / .72), m = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, .14, .24), wood, n); for (let i = 0; i < n; i++) { const { p, t } = at(S0 + i * .72), [x, z] = W(p.x, p.z), [x2, z2] = W(p.x + t.x, p.z + t.z); o.position.set(x, YT + .02, z); o.rotation.set(0, Math.atan2(x2 - x, z2 - z) + (r() - .5) * .04, 0); o.scale.set(1, 1, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const q = .75 + r() * .5; c.setRGB(q, q * .97, q * .93); m.setColorAt(i, c); } m.receiveShadow = true; m.computeBoundingSphere(); root.add(m); }
  // ---- the timber bridge ----
  const put = (geos, mat) => { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const beam = (A, B, w, h = w) => { const a = new THREE.Vector3(...A), b = new THREE.Vector3(...B), g = new THREE.BoxGeometry(w, h, a.distanceTo(b)); o.position.copy(a).add(b).multiplyScalar(.5); o.scale.set(1, 1, 1); o.up.set(0, 1, 0); o.rotation.set(0, 0, 0); o.lookAt(b); o.updateMatrix(); return g.applyMatrix4(o.matrix); };
  const off = (s, l, y) => { const { p, t } = at(s), [x, z] = W(p.x - t.z * l, p.z + t.x * l); return [x, y, z]; };
  {
    const g = [], n = 8; for (let i = 0; i <= n; i++) { const s = bridge[0] - 1 + (bridge[1] - bridge[0] + 2) * i / n, { p } = at(s), low = Math.min(bed(p.x, p.z), YT - 1) - .6;
      for (const l of [-1, 1]) { g.push(beam(off(s, l * 1.15, YT - .55), off(s, l * 2.3, low), .34)); g.push(beam(off(s, l * .5, YT - .55), off(s, l * .8, low), .3)); }
      g.push(beam(off(s, -1.9, YT - .6), off(s, 1.9, YT - .6), .36, .4)); for (let y = YT - 3; y > low + 1; y -= 2.6) { const e = 1.15 + (YT - y) * .16; g.push(beam(off(s, -e, y), off(s, e, y), .16, .24)); g.push(beam(off(s + .12, -e, y), off(s + .12, e, y + 2.2), .1, .2)); }
      if (i < n) { const s2 = s + (bridge[1] - bridge[0] + 2) / n; for (const l of [-1.15, 1.15]) g.push(beam(off(s, l, YT - .3), off(s2, l, YT - .3), .3, .5)); for (const l of [-1.75, 1.75]) { g.push(beam(off(s, l, YT - .4), off(s, l, YT + .95), .1)); g.push(beam(off(s, l, YT + .9), off(s2, l, YT + .9), .08, .1)); } if (low < YT - 4) for (const l of [-1, 1]) g.push(beam(off(s, l * 2, YT - 4), off(s2, l * 1.5, YT - 1), .14, .2)); } }
    put(g, dark);
    const [x, z] = W(G0.p.x, G0.p.z), [x2, z2] = W(G0.p.x + gd[0], G0.p.z + gd[1]), brook = new THREE.Mesh(new THREE.PlaneGeometry(26, 220).rotateX(-Math.PI / 2), std({ color: 0x3b5257, roughness: .12, metalness: .1 })); brook.position.set(x, YF - 6.1, z); brook.rotation.y = Math.atan2(x2 - x, z2 - z); brook.receiveShadow = true; root.add(brook);
  }
  // ---- tunnel mouths: cut stone, and real darkness behind ----
  {
    const stone = [], inner = [];
    for (const m of mouths) {
      const sh = new THREE.Shape(); sh.moveTo(-9, -2.5); sh.lineTo(9, -2.5); sh.lineTo(9, 5); sh.lineTo(5.2, 7.6); sh.lineTo(-5.2, 7.6); sh.lineTo(-9, 5); sh.lineTo(-9, -2.5);
      const hole = new THREE.Path(); hole.moveTo(-2.35, -2.4); hole.lineTo(-2.35, 2.6); hole.absarc(0, 2.6, 2.35, Math.PI, 0, true); hole.lineTo(2.35, -2.4); hole.lineTo(-2.35, -2.4); sh.holes.push(hole);
      const [x, z] = W(m.p.x, m.p.z), [x2, z2] = W(m.p.x - m.t[0], m.p.z - m.t[1]); o.position.set(x, YT, z); o.scale.set(1, 1, 1); o.rotation.set(0, Math.atan2(x2 - x, z2 - z), 0); o.updateMatrix();
      const own = [new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -.6), new THREE.BoxGeometry(11.2, .55, 1.6).translate(0, 7.8, 0).toNonIndexed()];
      for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI; own.push(new THREE.BoxGeometry(.6, .78, 1.35).translate(0, 2.8, 0).rotateZ(a - Math.PI / 2).translate(0, 2.6, 0).toNonIndexed()); }
      for (const g of own) stone.push(g.applyMatrix4(o.matrix));
      const tube = new THREE.CylinderGeometry(2.9, 2.9, 30, 14, 1, true).rotateX(Math.PI / 2).scale(1, 1.5, 1).translate(0, 1.6, -15.2).toNonIndexed(), cap = new THREE.CircleGeometry(5, 14).translate(0, 1.6, -18).toNonIndexed(); inner.push(tube.applyMatrix4(o.matrix), cap.applyMatrix4(o.matrix));
    }
    for (const g of stone) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const q = .23 + .09 * noise(g.attributes.position.getX(i) * 1.7, g.attributes.position.getY(i) * 2.1); a[i * 3] = q; a[i * 3 + 1] = q * .97; a[i * 3 + 2] = q * .9; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    put(stone, std({ vertexColors: true, roughness: .95 })); const d = put(inner, new THREE.MeshBasicMaterial({ color: 0x030303, side: THREE.DoubleSide, fog: false })); d.castShadow = false;
  }
  // the turf that closes the hill over each tunnel mouth
  for (const m of mouths) {
    const p = [], cl = [], id = [], nx = 10, nz = 10; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const l = -9 + 18 * i / nx, e = .2 + 24 * j / nz, a = m.p.x + m.t[0] * e - m.t[1] * l, b = m.p.z + m.t[1] * e + m.t[0] * l, side = sstep(5, 9, Math.abs(l)), y = Math.max(bed(a, b) + .12, YT + 7.35 - side * 2.9 + Math.min(4, e * .45)) - .5 * side - sstep(18, 24, e) * 2.5, [x, z] = W(a, b); p.push(x, y + .35 * noise(a, b) * (j ? 1 : 0), z); const v = .5 + .5 * noise(a * .4, b * .4); cl.push(.09 + .07 * v, .105 + .06 * v, .045 + .035 * v); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * (nx + 1) + i; id.push(q, q + 1, q + nx + 1, q + 1, q + nx + 2, q + nx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(id); g.computeVertexNormals(); if (g.attributes.normal.getY(60) < 0) { for (let k = 0; k < id.length; k += 3) [id[k], id[k + 1]] = [id[k + 1], id[k]]; g.setIndex(id); g.computeVertexNormals(); }
    const q = new THREE.Mesh(g, tMat); q.receiveShadow = true; root.add(q);
  }
  // ---- a low fence on your side of the line, poles along the other, and a log to sit on ----
  {
    const g = [], poles = [], s0 = near(60, 30).s, s1 = near(-30, 78).s, P = s => { const { p, t } = at(s), l = -5.2; return [p.x - t.z * l, p.z + t.x * l]; }, flip = (() => { const [a, b] = P(near(6, 45).s); return Math.hypot(a, b) < Math.hypot(...Object.values(at(near(6, 45).s).p).filter((_, i) => i !== 1)) ? 1 : -1; })();
    const F = s => { const { p, t } = at(s), l = -5.2 * flip, a = p.x - t.z * l, b = p.z + t.x * l, [x, z] = W(a, b); return [x, bed(a, b), z]; }; let prev = null;
    for (let s = s0; s <= s1; s += 2.7) { const q = F(s); if (r() < .06) { prev = null; continue; } g.push(beam([q[0], q[1] - .3, q[2]], [q[0] + (r() - .5) * .1, q[1] + 1.02, q[2] + (r() - .5) * .1], .13)); if (prev) for (const y of [.42, .82]) g.push(beam([prev[0], prev[1] + y + (r() - .5) * .08, prev[2]], [q[0], q[1] + y, q[2]], .07, .12)); prev = q; }
    for (let s = sA + 12; s < sB - 8; s += 27) { const { p, t } = at(s), l = 5 * flip, a = p.x - t.z * l, b = p.z + t.x * l, [x, z] = W(a, b), y = bed(a, b), [x2, z2] = W(a - t.z, b + t.x); if (gorge(a, b) < 9) continue; const ux = x2 - x, uz = z2 - z; g.push(beam([x, y - .4, z], [x, y + 6.6, z], .17)); g.push(beam([x - ux * .8, y + 6.1, z - uz * .8], [x + ux * .8, y + 6.1, z + uz * .8], .1)); poles.push([x, y + 6.2, z, ux * .7, uz * .7]); }
    put(g, wood);
    const wp = []; for (let i = 0; i + 1 < poles.length; i++) for (const e of [-1, 1]) { const A = poles[i], B = poles[i + 1]; for (let k = 0; k < 10; k++) for (const q of [k / 10, (k + 1) / 10]) wp.push(A[0] + A[3] * e + (B[0] + B[3] * e - A[0] - A[3] * e) * q, A[1] + (B[1] - A[1]) * q - 4 * .55 * q * (1 - q), A[2] + A[4] * e + (B[2] + B[4] * e - A[2] - A[4] * e) * q); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); root.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1c1d1e, transparent: true, opacity: .55 })));
  }
  const LOG = [-3.2, 17], look = [16, 44]; const [lx, lz] = W(...LOG), [tx, tz] = W(...look), logHd = Math.atan2(tx - lx, tz - lz), logY = bed(...LOG);
  { const g = new THREE.CylinderGeometry(.24, .27, 2.5, 9).rotateZ(Math.PI / 2).rotateY(logHd).translate(lx, logY + .22, lz); put([g], std({ color: 0x5b4532, roughness: .95 })); }
  const seat = { x: lx, y: logY + .46, z: lz, hd: logHd }, standAt = [lx + Math.sin(logHd) * 1.1, lz + Math.cos(logHd) * 1.1];

  // ---- the train: a small diesel and three coaches, deep green with a cream line ----
  const cars = [], glassM = std({ color: 0x2b3a3d, roughness: .18, metalness: .25, emissive: 0xffc27a, emissiveIntensity: .3 }), paint = std({ vertexColors: true, roughness: .48, metalness: .08 }), lampM = new THREE.MeshBasicMaterial({ color: 0xfff0cc, fog: false });
  const tint = (g, hex) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); c.set(hex); const n = f.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); f.setAttribute('color', new THREE.BufferAttribute(a, 3)); return f; };
  const bx = (w, h, d, x, y, z, col) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
  const GREEN = 0x14443a, CREAM = 0xd9cfae, ROOF = 0x5b5f5c, UNDER = 0x1d1e1f, BLUE = 0x0f352e;
  function hull(len, hw, y0, y1, roof, inset) { const s = new THREE.Shape(); s.moveTo(-hw + .08, y0); s.lineTo(hw - .08, y0); s.lineTo(hw, y0 + .14); s.lineTo(hw, y1); s.quadraticCurveTo(hw * .86, roof, 0, roof); s.quadraticCurveTo(-hw * .86, roof, -hw, y1); s.lineTo(-hw, y0 + .14); s.lineTo(-hw + .08, y0); return new THREE.ExtrudeGeometry(s, { depth: len - inset * 2, bevelEnabled: true, bevelSize: .06, bevelThickness: inset, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -len / 2 + inset); }
  function bogie(P, z) { P.push(bx(1.9, .34, 2.5, 0, .72, z, UNDER)); for (const dz of [-.82, .82]) for (const sx of [-1, 1]) P.push(tint(new THREE.CylinderGeometry(.43, .43, .12, 16).rotateZ(Math.PI / 2).translate(sx * .78, .63, z + dz), 0x35332f)); }
  for (let k = 0; k < 4; k++) {
    const g = new THREE.Group(), P = [], Gl = [], L = k ? CAR : 11.2, loco = k === 0;
    P.push(tint(hull(L, 1.42, 1.0, loco ? 3.2 : 3.28, loco ? 3.72 : 3.86, .1), GREEN)); bogie(P, L * .31); bogie(P, -L * .31);
    P.push(bx(1.7, .42, L * .3, 0, .86, 0, UNDER), bx(.5, .3, .5, 0, .98, L / 2 + .12, UNDER), bx(.5, .3, .5, 0, .98, -L / 2 - .12, UNDER));
    for (const sx of [-1, 1]) {
      P.push(bx(.05, .13, L - .25, sx * 1.485, 1.78, 0, CREAM), bx(.05, .05, L - .25, sx * 1.485, 1.6, 0, CREAM));
      if (loco) { Gl.push(new THREE.BoxGeometry(.05, .62, 1).translate(sx * 1.488, 2.72, L / 2 - 1.5), new THREE.BoxGeometry(.05, .62, .7).translate(sx * 1.488, 2.72, L / 2 - 2.6)); for (let i = 0; i < 5; i++) P.push(bx(.05, .85, .8, sx * 1.484, 2.6, -3.9 + i * 1.12, BLUE)); for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) P.push(bx(.04, .06, .7, sx * 1.51, 2.28 + j * .2, -3.9 + i * 1.12, 0x2b5d52)); }
      else { for (let i = 0; i < 9; i++) Gl.push(new THREE.BoxGeometry(.05, .78, .86).translate(sx * 1.487, 2.6, (i - 4) * 1.16)); P.push(bx(.045, .98, 10.75, sx * 1.478, 2.6, 0, BLUE)); for (const e of [-1, 1]) { P.push(bx(.06, 1.95, .75, sx * 1.48, 2.1, e * (L / 2 - .55), 0x0e3029)); Gl.push(new THREE.BoxGeometry(.05, .6, .42).translate(sx * 1.52, 2.66, e * (L / 2 - .55))); } }
    }
    P.push(tint(hull(L - .14, 1.3, loco ? 3.46 : 3.56, loco ? 3.5 : 3.6, loco ? 3.79 : 3.94, .05), ROOF));
    if (loco) { P.push(bx(1.1, .24, 1.5, 0, 3.86, -2.6, 0x3c3f3e), bx(.36, .3, .36, 0, 3.95, .6, 0x2a2b2b), bx(2.5, .34, .16, 0, 1.1, L / 2 + .12, 0xb5862c)); for (const sx of [-1, 1]) Gl.push(new THREE.BoxGeometry(1.05, .68, .06).translate(sx * .62, 2.76, L / 2 + .03)); P.push(bx(2.6, .13, .05, 0, 1.78, L / 2 + .03, CREAM));
      const lm = new THREE.Mesh(mergeGeometries([[-.78, 1.5], [.78, 1.5], [0, 3.4]].map(([x, y]) => new THREE.SphereGeometry(.13, 10, 8).scale(1, 1, .5).translate(x, y, L / 2 + .08))), lampM); g.add(lm); }
    else { for (const z of [-3.4, 0, 3.4]) P.push(bx(.95, .2, 1.5, 0, 3.96, z, 0x6d716e)); P.push(bx(.9, 1.9, .3, 0, 2.2, -L / 2 - .1, UNDER), bx(.9, 1.9, .3, 0, 2.2, L / 2 + .1, UNDER)); for (const sx of [-1, 1]) if (k === 3) { const t = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6).translate(sx * 1.1, 1.5, -L / 2 - .1), new THREE.MeshBasicMaterial({ color: 0xd02010, fog: false })); g.add(t); } }
    const m = new THREE.Mesh(mergeGeometries(P.map(q => { const f = q.index ? q.toNonIndexed() : q; if (f.attributes.uv) f.deleteAttribute('uv'); return f; })), paint), w = new THREE.Mesh(mergeGeometries(Gl), glassM); m.castShadow = m.receiveShadow = true; g.add(m, w); g.userData.L = L; root.add(g); cars.push(g);
  }
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: 0xffe6b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .6, fog: false })); halo.scale.setScalar(4.2); root.add(halo);
  const PN = 46, pp = new Float32Array(PN * 3).fill(-999), pv = new Float32Array(PN), pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); let pi = 0, pt = 0;
  const puffs = new THREE.Points(pg, new THREE.PointsMaterial({ map: dotTex, size: 2.1, transparent: true, opacity: .15, depthWrite: false })); puffs.frustumCulled = false; root.add(puffs);
  root.traverse(m => { m.layers.set(VALLEY); });

  const total = 11.2 + 3 * CAR + 3 * GAP, RUN = sB - sA + total + 34;
  const st = { x: 0, z: 0, y: YT, dist: 999, on: false, phase: -4, speed: SPEED, passing: 0, gone: 0 };   // phase < 0: seconds until it shows up
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  function place(head) {   // head: how far along the line the front of the train is
    let s = head; cars.forEach((g, k) => { const L = g.userData.L, mid = s - L / 2, f = at(mid + L * .31).p, b = at(mid - L * .31).p, [x1, z1] = W(f.x, f.z), [x0, z0] = W(b.x, b.z); A.set(x1, 0, z1); B.set(x0, 0, z0); const n = at(mid).p;
      g.position.set((x1 + x0) / 2, YT, (z1 + z0) / 2); g.rotation.set(0, Math.atan2(x1 - x0, z1 - z0), Math.sin(head * .9 + k * 1.7) * .004); g.visible = mid + L / 2 > sA - 15 && mid - L / 2 < sB + 15 && mid + L / 2 < LEN && mid - L / 2 > 0 && !!n; s -= L + GAP; });
  }
  place(-200);

  return {
    root, seat, standAt, st, YF, portal: W(mouths[0].p.x, mouths[0].p.z), trainAt: (s) => { st.phase = s; }, RUN,
    ground(x, z) {
      const [a, b] = toValley(x, z); if (b < -1.4 || b > 70 || Math.abs(a) > 60) return null; if (b < 1.6 && Math.abs(a) < 1.7) return { y: YE + .02, surf: 'cave' };
      if (b < 1.2 + 9 * (1 - Math.exp(-((a / 19) ** 2)))) return null; const n = near(a, b); if (n.d < 5.9 || n.s < sA + 8) return null;
      if (Math.hypot(a, b - 2) > 52) return null; const { p, t } = at(n.s); if (((a - p.x) * -t.z + (b - p.z) * t.x) * side0 < 0) return null;   // your side of the line
      for (const q of trunks) if (Math.hypot(a - q[0], b - q[1]) < (q[2] || .5)) return null; if (Math.hypot(x - lx, z - lz) < .5) return null;
      return { y: bed(a, b), surf: 'grass' };
    },
    height(x, z) { const [a, b] = toValley(x, z); return b < 1 ? -99 : bed(a, b); },
    update(dt, t, cam, { inside, out, night, dusk, li, trees: td }) {
      mtM.uniforms.uLi.value = li; mtM.uniforms.uNight.value = night; glassM.emissiveIntensity = .22 + winU.value * 1.5 + dusk * .5; halo.material.opacity = .3 + .12 * Math.max(night, dusk);
      root.visible = inside; for (const m of trees) m.count = Math.round(m.userData.full * Math.max(.4, td));
      if (st.phase < 0) { st.on = false; if (out) st.phase = Math.min(0, st.phase + dt); else if (!inside) st.phase = -4; }   // the first one comes soon after you step out
      else { st.phase += dt * SPEED; st.on = true; if (st.phase > RUN) { st.phase = -REST; st.on = false; st.gone++; } }
      const head = st.on ? sA - 14 + st.phase : -200; place(head);
      const f = at(Math.max(1, Math.min(LEN - 1, head + .2))), [hx, hz] = W(f.p.x, f.p.z); halo.visible = st.on && head > sA - 12 && head < sB + 6; halo.position.set(hx, YT + 2.2, hz);
      let best = 999; for (const g of cars) if (g.visible) { const q = Math.hypot(g.position.x - cam.x, g.position.z - cam.z); if (q < best) { best = q; st.x = g.position.x; st.z = g.position.z; } } st.dist = st.on ? best : 999;
      pt += dt; if (st.on && pt > .22 && cars[0].visible) { pt = 0; pi = (pi + 1) % PN; const g = cars[0], hd = g.rotation.y; pp[pi * 3] = g.position.x + Math.sin(hd) * .6; pp[pi * 3 + 1] = YT + 4.3; pp[pi * 3 + 2] = g.position.z + Math.cos(hd) * .6; pv[pi] = 1; }
      for (let i = 0; i < PN; i++) if (pv[i] > 0) { pv[i] -= dt / 7; pp[i * 3 + 1] += dt * .55 * (.5 + pv[i]); pp[i * 3] += dt * .25; if (pv[i] <= 0) pp[i * 3 + 1] = -999; } pg.attributes.position.needsUpdate = true; puffs.material.color.copy(sky.HOR).multiplyScalar(.8);
    },
  };
}
// which side of the line the cave is on
const side0 = (() => { const a = TRACK[3], b = TRACK[4], tx = b[0] - a[0], tz = b[1] - a[1]; return Math.sign((0 - a[0]) * -tz + (2 - a[1]) * tx); })();
