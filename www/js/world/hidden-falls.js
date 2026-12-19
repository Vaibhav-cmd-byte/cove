// The hidden glen: a trail up from the quiet landing, a waterfall nobody can see from the lake, and the cave behind it.
// The cave leads to the train valley (train-valley.js). Nothing loads and nothing teleports: halfway through the cave,
// where neither end can be seen, the picture quietly switches from the lake's world to the valley's.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, fbm, sstep, SITE, trailAt } from './terrain-height.js';
import { ABOVE } from '../core/perf.js';

export const VALLEY = 5;   // everything you can see from the valley side lives on this layer
export const both = o => { o.traverse(c => { c.layers.set(ABOVE); c.layers.enable(VALLEY); }); return o; };
const Y0 = SITE.floor, RISE = 5;
const CAVE = [[0, .2], [0, 4.5], [1, 9], [5, 13.5], [11, 15.5], [18, 16], [23, 19.5], [25, 26], [25, 33], [25, 40]];   // u, w
export const CAVE_END = { u: 25, w: 40, y: Y0 + RISE };

const NOISE = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}`;

// ---- a rock face with an arched opening, its top folding back into the hill. frame(u, w) -> [x, z]; w runs into the rock ----
export function rockFace({ frame, y0, height, curve, lip = 0, back = 27, half = 34, wet = 0, seed = 0 }) {
  const NU = 92, NV = 24, NB = 8, pos = [], col = [], idx = [], c = new THREE.Color(), U = i => { const q = i / NU * 2 - 1; return half * Math.sign(q) * (.38 * Math.abs(q) + .62 * Math.abs(q) ** 2.2); };
  const rock = new THREE.Color(.17, .165, .15), pale = new THREE.Color(.31, .295, .26), moss = new THREE.Color(.075, .115, .035), dark = new THREE.Color(.05, .055, .05);
  for (let j = 0; j <= NV + NB; j++) for (let i = 0; i <= NU; i++) {
    let u = U(i), y = 0; const top = height(u), v = Math.min(1, j / NV), b = Math.max(0, j - NV) / NB; y = -1.2 + v * (top + 1.2);
    const rim = Math.hypot(u / 2.15, Math.max(0, y) / 3.35); if (!b && rim > .72 && rim < 1.2) { u /= rim; if (y > 0) y /= rim; }   // points near the opening sit exactly on its arch
    const calm = sstep(2.2, 5.5, Math.hypot(u / 1.15, Math.max(0, y - 1) * .9)) * .85 + .15;   // smoother right around the opening
    const ledge = (Math.floor((y + noise(u * .16 + seed, 3) * 1.6) / 1.9) % 2 ? .55 : -.2) * .9;
    let w = curve(u) - lip * Math.exp(-((u / 5.5) ** 2)) * sstep(.42, 1, v) + calm * (noise(u * .22 + seed, y * .3) * 1.9 + noise(u * .7, y * .9 + seed) * .75 + noise(u * 1.9, y * 2.3) * .3 + ledge) + v * v * 1.4 * (1 - Math.exp(-((u / 6) ** 2)));
    let yy = y0 + y + calm * noise(u * .8 + 9, y * .8 + seed) * .35;
    if (b > 0) { w += b * (back - curve(u)); yy += noise(u * .25, w * .25 + seed) * 1.3 * b + 2.2 * Math.sin(b * 2.4); }
    const [x, z] = frame(u, w); pos.push(x, yy, z);
    const n = noise(u * .5 + seed, y * 1.3) * .5 + .5; c.copy(rock).lerp(pale, n * .8);
    const damp = wet * Math.exp(-((u / 6.5) ** 2)); c.lerp(dark, damp * .6);
    c.lerp(moss, Math.max(b > 0 ? .85 : 0, sstep(.1, .55, noise(u * .33 + 4, y * .5 + seed) + damp * .35 + (ledge > 0 ? .15 : -.1)) * .8));
    const ao = .62 + .38 * sstep(-1, 5, y); col.push(c.r * ao, c.g * ao, c.b * ao);
  }
  for (let j = 0; j < NV + NB; j++) for (let i = 0; i < NU; i++) {
    if (j < NV) { const at = (q, l) => { const u = U(q), y = -1.2 + l / NV * (height(u) + 1.2); return Math.hypot(u / 2.15, Math.max(0, y) / 3.35); }; if (at(i, j) < 1.2 && at(i + 1, j) < 1.2 && at(i, j + 1) < 1.2 && at(i + 1, j + 1) < 1.2 && at(i + .5, j + .5) < 1) continue; }
    const a = j * (NU + 1) + i, b2 = a + NU + 1; idx.push(a, a + 1, b2, a + 1, b2 + 1, b2);
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, side: THREE.DoubleSide, flatShading: true })); m.castShadow = m.receiveShadow = true; return m;
}

// ---- a spruce with drooping, ragged branches ----
export function spruceGeometry(lod) {
  const tiers = lod ? 7 : 5, seg = lod ? 12 : 8, parts = [];
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), r = 2.35 * (1 - f) ** .85 + .35, h = 2.6 - f * .7, y = 1.5 + f * 8.6, p = [], tip = [0, y + h, 0];
    for (let i = 0; i < seg; i++) {
      const at = q => { const a = (q + k * .37) / seg * 6.283, out = q % 2 ? .62 : 1, j = noise(q * 3.1 + k * 7, k * 1.9) * .22; return [Math.cos(a) * r * (out + j), y - (q % 2 ? -.15 : .45) + j, Math.sin(a) * r * (out + j)]; };
      const a = at(i), b = at((i + 1) % seg); p.push(...tip, ...b, ...a, ...a, ...b, 0, y + h * .28, 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); parts.push(g);
  }
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}

export function createHiddenFalls({ scene, bedAt, timeU, sky, bioU, dotTex, leafM, barkM, blocked, spot, onRoad = () => false }) {
  const W = SITE.toWorld, root = new THREE.Group(); scene.add(root);
  const o = new THREE.Object3D(), c = new THREE.Color(); let sd = 41; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;

  // ---- the cliff ----
  const curve = u => -13.5 * (1 - Math.exp(-((u / 17) ** 2)));
  root.add(rockFace({ frame: W, y0: Y0, curve, height: u => 14.5 - 3 * sstep(14, 34, Math.abs(u)) + noise(u * .2, 1) * 1.4, lip: 3.2, wet: 1 }));

  // ---- the cave ----
  const line = new THREE.CatmullRomCurve3(CAVE.map(([u, w]) => { const [x, z] = W(u, w); return new THREE.Vector3(x, 0, z); }), false, 'centripetal');
  const LEN = line.getLength(), NS = 160, path = line.getSpacedPoints(NS), floorY = s => Y0 + .2 + RISE * sstep(15, LEN - 17, s);
  path.forEach((v, i) => { v.y = floorY(i / NS * LEN); });
  const nearest = (x, z) => { let bi = 0, bd = 1e9; for (let i = 0; i <= NS; i++) { const q = (path[i].x - x) ** 2 + (path[i].z - z) ** 2; if (q < bd) { bd = q; bi = i; } } return { i: bi, d: Math.sqrt(bd), s: bi / NS * LEN }; };
  let half = 0; { const [hx, hz] = W(14, 15.8); half = nearest(hx, hz).s; }
  const caveMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uGlow: { value: 1 }, uTime: timeU },
    vertexShader: `attribute vec4 bake;varying vec4 vB;varying vec3 vW,vC;attribute vec3 color;void main(){vB=bake;vC=color;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 uA,uB;uniform float uGlow,uTime;varying vec4 vB;varying vec3 vW,vC;${NOISE}
    void main(){float g=.72+.34*vn(vW.xz*3.+vW.y*2.)+.22*vn(vW.xy*9.+vW.z*5.);
    vec3 l=uA*vB.x+uB*vB.y+vec3(.16,.90,1.12)*vB.z*uGlow*(.9+.1*sin(uTime*.5+vW.x))+vec3(.014,.018,.024);
    gl_FragColor=vec4(vC*g*l,1.);}`
  });
  {
    const NR = 18, N = 84, P = [], lineAt = k => { const t = k / N, p = line.getPointAt(t), q = line.getTangentAt(t); return { p, rx: q.z, rz: -q.x, s: t * LEN }; };
    for (let k = 0; k <= N; k++) {
      const { p, rx, rz, s } = lineAt(k), flare = 1 + .42 * Math.exp(-s / 1.1) + .42 * Math.exp(-(LEN - s) / 1.1), hall = 1 + .42 * Math.exp(-(((s - half) / 8) ** 2));   // it opens into a small hall in the middle
      const ring = []; for (let i = 0; i < NR; i++) { const a = i / NR * 6.283, up = Math.sin(a), side = Math.cos(a), n = 1 + .2 * noise(side * 2 + s * .5, up * 2 + 4) + .12 * noise(side * 5 + s * 1.3, up * 5 + s);
        const wx = side * 2.35 * flare * (up > 0 ? n * (1 + (hall - 1) * .6) : 1), y = up > 0 ? up * 3.3 * flare * n * hall : up * .07 * (1 + .6 * noise(s * 1.7, side * 4)); ring.push([p.x + rx * wx, floorY(s) + y, p.z + rz * wx]); }
      P.push({ ring, s, c: [p.x, floorY(s) + 1.4, p.z] });
    }
    const pos = [], col = [], bake = [], A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    const tri = (a, b, q, s, mid, floor) => {
      A.set(...a); B.set(...b); Cc.set(...q); n.copy(B).sub(A).cross(e.copy(Cc).sub(A)).normalize(); e.set(mid[0], mid[1], mid[2]).sub(A); if (n.dot(e) < 0) n.negate();
      const k = Math.min(N, Math.max(0, Math.round(s / LEN * N))), [t1, t2] = [line.getTangentAt(Math.max(0, k / N - .02)), 0], face = -(n.x * t1.x + n.z * t1.z);   // facing the lake end: +, the valley end: -
      const shade = .55 + .45 * Math.max(0, n.y), day = Math.exp(-s / 5.2) * (.55 + .6 * Math.max(0, face)) * shade, val = Math.exp(-(LEN - s) / 5.5) * (.55 + .6 * Math.max(0, -face)) * shade;
      const gl = Math.exp(-(((s - half) / 13) ** 2)) * (.35 + .65 * (noise(s * .35, A.y * .5 + 3) * .5 + .5)) * (.45 + .4 * Math.max(0, n.y) + .25 * Math.max(0, -n.y));
      const wetG = floor ? .85 : 1, cr = .30 * wetG + .05 * noise(s * .8, A.y), cg = .285 * wetG + .05 * noise(s * .8, A.y), cb = .26 * wetG;
      for (const v of [a, b, q]) { pos.push(...v); col.push(cr, cg, cb); bake.push(day, val, gl, 0); }
    };
    for (let k = 0; k < N; k++) for (let i = 0; i < NR; i++) { const a = P[k].ring[i], b = P[k].ring[(i + 1) % NR], d1 = P[k + 1].ring[i], e1 = P[k + 1].ring[(i + 1) % NR], fl = Math.sin((i + .5) / NR * 6.283) < 0; tri(a, b, d1, P[k].s, P[k].c, fl); tri(b, e1, d1, P[k].s, P[k].c, fl); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('bake', new THREE.Float32BufferAttribute(bake, 4));
    const cave = new THREE.Group(); root.userData.cave = cave; scene.add(cave); cave.add(new THREE.Mesh(g, caveMat));
    // glow-worms on the ceiling: small blue lights in loose colonies, like a low starry sky
    const GN = 760, gp = [], gc = [];
    for (let i = 0; i < GN; i++) { const q = Math.round((half + (r() + r() + r() - 1.5) * 19) / LEN * N), k = Math.min(N - 2, Math.max(2, q)), i0 = 1 + (r() * (NR / 2 - 1) | 0), a = P[k].ring[i0], b = P[k].ring[i0 + 1], t = r(), m = P[k].c;
      if (noise(k * .5, i0 * 1.3) < -.15) continue; const v = a.map((x, j) => x + (b[j] - x) * t).map((x, j) => x + (m[j] - x) * .05), br = .25 + r() * r(); gp.push(...v); gc.push(.16 * br, .78 * br, br); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
    cave.add(new THREE.Points(gg, new THREE.PointsMaterial({ map: dotTex, size: .15, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
    both(cave);
  }

  // ---- the fall itself: three sheets of streaming water ----
  const skyU = { uTime: timeU, uHor: { value: sky.HOR }, uZen: { value: sky.ZEN }, uSunC: { value: sky.SUNC }, uBio: bioU, uLi: { value: 1 } };
  const fallMats = [];
  [[2.5, 0, .95, 1], [2.1, .28, .7, 1.25], [3.0, -.22, .5, .8]].forEach(([hw, off, alpha, speed], li) => {
    const p = [], uv = [], id = [], NX = 10, NY = 20;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const v = j / NY, q = i / NX * 2 - 1, wd = hw * (1 + v * .28) * (1 - .25 * Math.exp(-v * 12)), out = -2.5 - 1.55 * Math.sqrt(v) + off * v - .25 * q * q + noise(q * 3 + li * 5, 2) * .18, [x, z] = W(q * wd, out);
      p.push(x, Y0 + 14.4 + .35 * Math.sin(Math.min(1, v * 12) * 1.57) - .35 - v * 14.6 + (v < .04 ? 0 : 0), z); uv.push(i / NX, v); }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; id.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id);
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...skyU, uA: { value: alpha }, uS: { value: speed }, uL: { value: li * 7.3 } },
      vertexShader: `uniform float uTime,uL;varying vec2 vU;void main(){vU=uv;vec3 p=position;p.x+=sin(uTime*2.3+uv.y*7.+uL)*.05*uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform float uTime,uA,uS,uL,uBio,uLi;uniform vec3 uHor,uZen,uSunC;varying vec2 vU;${NOISE}
      void main(){float fall=pow(vU.y,.72)*14.;float t=uTime*uS*6.5;
      float a=vn(vec2(vU.x*13.+uL,fall*.42-t)),b=vn(vec2(vU.x*31.+uL*2.,fall*.75-t*1.22)),c=vn(vec2(vU.x*4.+uL,fall*.22-t*.6));
      float s=a*.5+b*.34+c*.3;float edge=smoothstep(0.,.16,vU.x+(a-.5)*.12)*smoothstep(1.,.84,vU.x+(b-.5)*.12);
      float al=smoothstep(.26,.78,s+.10*vU.y)*edge*uA*smoothstep(0.,.02,vU.y);
      vec3 w=mix(uHor,uHor*.4+uZen*.8,.35)*(.5+.75*s)+uSunC*uLi*(.05+.16*smoothstep(.55,.95,s));
      w+=vec3(.05,.4,.5)*uBio*smoothstep(.6,.95,s)*.35;
      gl_FragColor=vec4(w,clamp(al,0.,.94));}` });
    const ms = new THREE.Mesh(g, m); ms.renderOrder = 3 + li; root.add(ms); fallMats.push(m);
  });

  // ---- the pool, and the stream that runs down beside the trail to the lake ----
  const PU = 0, PW = -8.6, PR = 5.9, water = new THREE.ShaderMaterial({ transparent: true, uniforms: { ...skyU, uHit: { value: new THREE.Vector2(...W(0, -4.3)) }, uFogC: { value: sky.HOR } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `attribute vec3 flow;varying vec3 vW,vF;void main(){vF=flow;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime,uBio,uLi;uniform vec3 uHor,uZen,uSunC;uniform vec2 uHit;varying vec3 vW,vF;${NOISE}
    void main(){vec3 V=normalize(cameraPosition-vW);float run=step(.5,vF.z);vec2 q=run>.5?vec2(vF.x*2.2,vF.y*.9-uTime*1.5):vW.xz*1.3;float d=length(vW.xz-uHit);
    vec2 g=vec2(vn(q*2.+uTime*.6)-.5,vn(q*2.+17.-uTime*.5)-.5)*(run>.5?.5:.28);
    if(run<.5){vec2 n=(vW.xz-uHit)/(d+.01);g+=n*cos(d*5.-uTime*7.)*.28*exp(-d*.32);}
    vec3 N=normalize(vec3(g.x,1.,g.y));float f=.04+.96*pow(1.-max(dot(N,V),0.),4.);
    vec3 sky=mix(uHor,uZen,pow(clamp(reflect(-V,N).y,0.,1.),.5))*.75;
    float lit=dot(uHor,vec3(.35,.5,.15));vec3 bed=mix(vec3(.05,.19,.17),vec3(.12,.14,.08),run*.7)*lit*1.7;
    vec3 c=mix(bed,sky,f);
    float foam=run>.5?smoothstep(.62,.9,vn(vec2(vF.x*5.,vF.y*1.6-uTime*2.3)))*.55+smoothstep(.65,1.,abs(vF.x))*.25*vn(vW.xz*5.):smoothstep(.55,.95,exp(-d*.5)*1.25+vn(vW.xz*3.-uTime*1.1)*.42);
    c=mix(c,uHor*.95+uSunC*uLi*.08,foam*.85);c+=vec3(.03,.5,.6)*uBio*(foam*.5+.10*vn(vW.xz*2.+uTime*.3));
    float a=run>.5?smoothstep(1.,.72,abs(vF.x)+.25*(vn(vW.xz*2.)-.5))*.92:.97;gl_FragColor=vec4(c,a);}` });
  {
    const p = [], fl = [], id = [], R = 5, S = 40; for (let k = 0; k <= R; k++) for (let i = 0; i < S; i++) { const a = i / S * 6.283, q = k / R * PR * (1 + .09 * noise(Math.cos(a) * 2 + 5, Math.sin(a) * 2)), [x, z] = W(PU + Math.cos(a) * q * 1.12, Math.min(PW + Math.sin(a) * q, -2.6)); p.push(x, Y0 + .2, z); fl.push(0, 0, 0); }
    for (let k = 0; k < R; k++) for (let i = 0; i < S; i++) { const a = k * S + i, b = k * S + (i + 1) % S; id.push(a, b, a + S, b, b + S, a + S); }
    // the stream: starts at the pool's edge, then keeps to one side of the trail
    const T = SITE.trail, way = [W(3, -14), W(4.4, -18)]; for (let i = T.length - 3; i >= 0; i--) { const a = T[i], b = T[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; way.push([a[0] - nx * 3.5, a[1] - nz * 3.5]); }
    const last = way[way.length - 1]; way.push([last[0] - SITE.dir[0] * 7, last[1] - SITE.dir[1] * 7]);
    const sc = new THREE.CatmullRomCurve3(way.map(([x, z]) => new THREE.Vector3(x, 0, z))), n = 130, L = sc.getLength(), base = p.length / 3;
    for (let k = 0; k <= n; k++) { const t = k / n, q = sc.getPointAt(t), h = sc.getTangentAt(t), wd = .75 + .25 * noise(k * .2, 3); for (let i = 0; i < 5; i++) { const s = (i / 2 - 1), x = q.x + h.z * s * wd, z = q.z - h.x * s * wd; p.push(x, Math.max(k < 5 ? Y0 + .16 : -.2, bedAt(x, z) + .1 - .03 * Math.abs(s)) - (onRoad(x, z) ? .9 : 0), z); fl.push(s, t * L, 1); } }
    for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) { const a = base + k * 5 + i; id.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(fl, 3)); g.setIndex(id); water.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, water); m.renderOrder = 1; root.add(m);
    // stones along the water
    const rg = new THREE.DodecahedronGeometry(1, 1); { const q = rg.attributes.position; for (let i = 0; i < q.count; i++) { const k = 1 + .28 * noise(q.getX(i) * 2.3 + q.getY(i), q.getZ(i) * 2.3); q.setXYZ(i, q.getX(i) * k, q.getY(i) * k * .72, q.getZ(i) * k); } rg.computeVertexNormals(); }
    const rocks = []; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, w = PW + Math.sin(a) * (PR + .25); if (w > -2.9) continue; const s = .28 + r() * .5, [x, z] = W(Math.cos(a) * (PR + .25) * 1.12, w); rocks.push([x, Y0 + .05, z, s]); }
    for (let k = 4; k < n; k++) for (const s of [-1, 1]) if (r() < .6) { const q = sc.getPointAt(k / n), h = sc.getTangentAt(k / n), e = .95 + r() * .35, x = q.x + h.z * s * e, z = q.z - h.x * s * e; if (!onRoad(x, z)) rocks.push([x, bedAt(x, z) + .02, z, .12 + r() * r() * .42]); }
    for (let i = 0; i < 26; i++) { const u = (r() < .5 ? -1 : 1) * (3.2 + r() * 20), [x, z] = W(u, curve(u) - .8 - r() * 1.2); rocks.push([x, Y0 - .1, z, .4 + r() * 1.1]); }
    const rm = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ roughness: .82, flatShading: true }), rocks.length);
    rocks.forEach(([x, y, z, s], i) => { o.position.set(x, y, z); o.rotation.set(r(), r() * 6.28, r()); o.scale.setScalar(s); o.updateMatrix(); rm.setMatrixAt(i, o.matrix); const g2 = .13 + r() * .12, mo = r() < .45 ? 1 : 0; c.setRGB(g2 * (mo ? .7 : 1), g2 * (mo ? 1.05 : .97), g2 * (mo ? .5 : .88)); rm.setColorAt(i, c); });
    rm.castShadow = rm.receiveShadow = true; rm.computeBoundingSphere(); root.add(rm); root.userData.rocks = rocks;
  }

  // ---- ferns, and the spruces that close the glen off from the lake ----
  const fernG = (() => { const ps = []; for (let i = 0; i < 7; i++) { const g = new THREE.PlaneGeometry(.2, .95, 1, 4); const q = g.attributes.position; for (let j = 0; j < q.count; j++) { const t = q.getY(j) / .95 + .5; q.setXYZ(j, q.getX(j) * (1.15 - t) * 1.2, t * .72 - t * t * .34, t * .85); } g.rotateY(i * .9 + (i % 2) * .2); ps.push(g); } const g = mergeGeometries(ps); g.computeVertexNormals(); return g; })();
  const fernM = new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide });
  { const L = []; for (let i = 0; i < 2600 && L.length < 330; i++) { const x = SITE.edge[0] + (r() - .15) * 85, z = SITE.edge[1] - (r() - .25) * 85, t = trailAt(x, z), [u, w] = SITE.toLocal(x, z), far = Math.hypot(x - SITE.centre[0], z - SITE.centre[1]); if (onRoad(x, z) || bedAt(x, z) < 1.2 || w > curve(u) - .8 && Math.abs(u) < 30) continue; if (Math.hypot(u, w - PW) < PR + .8) continue; if (t.d < 1.5 || (t.d > 9 && far > 18)) continue; if (far < 15 && far > 0 && r() < .55) continue; L.push([x, z]); }
    const m = new THREE.InstancedMesh(fernG, fernM, L.length); L.forEach(([x, z], i) => { const s = .55 + r() * .8; o.position.set(x, bedAt(x, z) - .03, z); o.rotation.set(0, r() * 6.28, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); c.setRGB(.05 + r() * .06, .13 + r() * .09, .03 + r() * .02); m.setColorAt(i, c); }); m.receiveShadow = true; m.computeBoundingSphere(); root.add(m); }
  const trunks = [];
  { const g = spruceGeometry(1), tg = new THREE.CylinderGeometry(.1, .3, 5.4, 6, 1, true).translate(0, 2.3, 0), L = [];
    for (let i = 0; i < 14000 && L.length < 260; i++) { const x = SITE.centre[0] + (r() - .5) * 120, z = SITE.centre[1] + (r() - .5) * 120, t = trailAt(x, z), [u, w] = SITE.toLocal(x, z), h = bedAt(x, z), far = Math.hypot(x - SITE.centre[0], z - SITE.centre[1]); if (h < 1.8 || far > 58 || t.d < (far > 26 && h < 15 ? 4.4 : 5.2) || far < 19 || (Math.abs(u) < 33 && w > curve(u) - 3 && w < 34)) continue; if (blocked(x, z) || L.some(q => Math.hypot(q[0] - x, q[1] - z) < 2.3)) continue; L.push([x, z, h]); trunks.push([x, z]); }
    const m = new THREE.InstancedMesh(g, leafM, L.length), mt = new THREE.InstancedMesh(tg, barkM, L.length);
    L.forEach(([x, z, h], i) => { const s = .85 + r() * .75; o.position.set(x, h - .3, z); o.rotation.set(0, r() * 6.28, 0); o.scale.set(s, s * (1 + r() * .35), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); mt.setMatrixAt(i, o.matrix); c.setRGB(.038 + r() * .032, .08 + r() * .045, .034 + r() * .02); m.setColorAt(i, c); });
    for (const q of [m, mt]) { q.castShadow = true; q.computeBoundingSphere(); q.boundingSphere.radius += 2; root.add(q); } root.userData.trees = [m, mt]; }

  // ---- spray hanging over the pool ----
  const SN = 70, sp = new Float32Array(SN * 3), sl = new Float32Array(SN).map(() => Math.random() * 5), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const spray = new THREE.Points(sg, new THREE.PointsMaterial({ map: dotTex, size: 2.3, transparent: true, opacity: .13, depthWrite: false, fog: false })); spray.frustumCulled = false; spray.renderOrder = 6; root.add(spray);
  const [hx, hz] = W(0, -4.4);
  root.traverse(m => { if (!m.isLight) m.layers.set(ABOVE); });

  // ---- where you can walk: the beach, the trail, the glen, behind the water, the cave ----
  const [cx, cz] = SITE.centre, A = spot.area, trunkNear = (x, z) => trunks.some(q => Math.hypot(q[0] - x, q[1] - z) < .5);
  function ground(x, z) {
    const n = nearest(x, z); if (n.d < 1.55 && n.s > .15 && n.s < LEN - .2) return { y: floorY(n.s) - .02, surf: 'cave', s: n.s };
    const [u, w] = SITE.toLocal(x, z); if (n.d < 1.7 && (n.s <= .15 && w < 1.2)) return { y: Y0 + .05, surf: 'cave' };
    const h = bedAt(x, z); if (h < .12) return null;
    const glen = Math.hypot(x - cx, z - cz) < 15.5, t = trailAt(x, z);
    if (!(t.d < 2.3 || (glen) || (Math.hypot(x - A.x, z - A.z) < A.r && h < 2.2))) return null;
    if (Math.abs(u) < 30 && w > curve(u) - 1.15 + (Math.abs(u) < 5 ? .55 : 0)) return null;                                  // the rock
    if (glen && Math.hypot(u / 1.12, w - PW) < PR + .35 && w < -2.75) return null;                                            // the pool
    if (trunkNear(x, z) || (t.d > 1.2 && blocked(x, z))) return null;
    return { y: h, surf: Math.abs(u) < 9 && w > -4 ? 'cave' : h < 1.6 ? 'sand' : 'grass' };
  }
  // the follow camera stays inside the cave with you, and on your side of the rock
  function fit(cam, me) {
    const n = nearest(me.x, me.z); if (n.d < 2.4 && n.s > .4 && n.s < LEN - .4) {
      const q = nearest(cam.x, cam.z), i = Math.max(0, Math.min(NS, Math.max(n.i - 14, Math.min(n.i + 14, q.i)))), p = path[i]; let dx = cam.x - p.x, dz = cam.z - p.z; const l = Math.hypot(dx, dz), s = i / NS * LEN;
      if (i > 0 && i < NS && l > 1.35) { cam.x = p.x + dx / l * 1.35; cam.z = p.z + dz / l * 1.35; }
      if (i > 0 && i < NS) cam.y = Math.max(floorY(s) + .5, Math.min(floorY(s) + 2.45, cam.y)); return;
    }
    const [u, w] = SITE.toLocal(cam.x, cam.z); if (Math.abs(u) < 33 && w > curve(u) - 1.4 && w < 30) { const [x, z] = W(u, curve(u) - 1.4); cam.x = x; cam.z = z; }
  }

  const st = { deep: 0, inCave: 0, s: 0, near: 0 };
  return {
    root, cave: root.userData.cave, ground, fit, st, LEN, half, path, nearest, floorY, spray,
    // where the camera is along the cave (or -1), and whether the valley is the world we should be drawing
    locate(p) {
      const [u, w] = SITE.toLocal(p.x, p.z), n = nearest(p.x, p.z); st.inCave = n.d < 3.2 && n.s > .3 && n.s < LEN - .3 && p.y < floorY(n.s) + 5 ? 1 : 0; st.s = n.s;
      st.deep = st.inCave ? sstep(3, 12, n.s) * sstep(3, 12, LEN - n.s) : 0; return st.inCave ? n.s > half : w > 27;
    },
    update(dt, t, cam, li, showTrees) {
      const d = Math.hypot(cam.x - cx, cam.z - cz); st.near = Math.max(0, 1 - Math.hypot(cam.x - hx, cam.z - hz) / 78) ** 2;
      root.visible = d < 330; this.cave.visible = d < 120;
      skyU.uLi.value = li; caveMat.uniforms.uA.value.copy(sky.HOR).lerp(sky.ZEN, .3).multiplyScalar(1.25); caveMat.uniforms.uB.value.copy(sky.HOR).multiplyScalar(1.5); caveMat.uniforms.uGlow.value = 1;
      for (const m of root.userData.trees) m.count = Math.round(m.instanceMatrix.count * Math.max(.45, showTrees));
      if (!root.visible || d > 130) { spray.visible = false; return; } spray.visible = true; spray.material.color.copy(sky.HOR).lerp(sky.SUNC, .25);
      for (let i = 0; i < SN; i++) { const j = i * 3; sl[i] += dt; if (sl[i] > 5 || sp[j] === 0) { if (sl[i] > 5) sl[i] = 0; const a = i * 2.4, q = .4 + (i * 7 % 10) * .28; sp[j] = hx + Math.cos(a) * q; sp[j + 1] = Y0 + .2 + sl[i] * .5; sp[j + 2] = hz + Math.sin(a) * q; }
        sp[j] += (Math.cos(i * 2.4) * .35 - SITE.axis[0] * .25) * dt; sp[j + 1] += (.75 - sl[i] * .1) * dt; sp[j + 2] += (Math.sin(i * 2.4) * .35 - SITE.axis[1] * .25) * dt; }
      sg.attributes.position.needsUpdate = true;
    },
  };
}
