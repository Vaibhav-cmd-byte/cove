// The lake road: a narrow country road all the way round, with a gravel car park behind home camp,
// crash barriers, signs and power poles (from the uploaded road pack), and grass, ferns and flowers on the verge.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadAt, roadNear, ROAD, FALLS, TUNNEL, inTunnel, Hraw, topH, fbm, noise as nz, hash, sstep } from './terrain-height.js';
import { aboveWater, splitInstances } from '../core/perf.js';
import { buildBarrier, buildPole, buildSign, signTexture } from './vehicles.js';

export const LIFT = .06;   // the asphalt sits this far above the levelled ground
const TAU = Math.PI * 2, angD = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function createRoad({ scene, bedAt, rainU, obst, spots, campSpot, noise, tMat, dotTex }) {
  // ---- walk the loop once and note an even table of points: distance along -> angle ----
  const SEG = 2, pts = []; let len = 0;
  { let p = roadAt(0), a = 0; const step = .0008; pts.push(0); let acc = 0;
    while (a < TAU) { a += step; const q = roadAt(Math.min(a, TAU)), l = Math.hypot(q.x - p.x, q.z - p.z); len += l; acc += l; p = q; if (acc >= SEG) { acc -= SEG; pts.push(a); } } }
  const n = pts.length, angleAt = s => { const u = ((s / len) % 1 + 1) % 1 * n, i = Math.floor(u), b = i + 1 < n ? pts[i + 1] : TAU; return pts[i] + (b - pts[i]) * (u - i); };
  const alongOf = a => { a = (a % TAU + TAU) % TAU; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pts[m] <= a) lo = m; else hi = m - 1; } const b = lo + 1 < n ? pts[lo + 1] : TAU; return (lo + (a - pts[lo]) / (b - pts[lo])) / n * len; };
  const park = alongOf(ROAD.park.a), meadow = spots.find(s => s.id === 'meadow'), sMeadow = alongOf(Math.atan2(meadow.edge[1], meadow.edge[0])), sCamp = alongOf(Math.atan2(campSpot[1], campSpot[0]));
  const sd = (a, b) => { const d = Math.abs(((a - b) % len + len) % len); return Math.min(d, len - d); };

  // ---- surface: worn asphalt with a faded centre line, crumbling into gravel at the edges ----
  const T0 = alongOf(TUNNEL.a0), T1 = alongOf(TUNNEL.a1);
  const surface = kind => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .93, polygonOffset: true, polygonOffsetFactor: kind ? -1 : -2, polygonOffsetUnits: kind ? -2 : -4 });
    m.customProgramCacheKey = () => 'road' + kind;
    m.onBeforeCompile = s => {
      s.uniforms.uRain = rainU;
      s.vertexShader = 'attribute vec2 aR;varying vec2 vR;varying vec3 vRw;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vR=aR;vRw=transformed;{vec3 wp=(modelMatrix*vec4(transformed,1.)).xyz;transformed.y+=min(max(length(wp-cameraPosition)-25.,0.)*.0035,.6);}`);   // far-off ground is drawn simpler, so the road rides a little higher there
      s.fragmentShader = `varying vec2 vR;varying vec3 vRw;uniform float uRain;${noise}
        float fbR(vec2 p){return vn(p)*.5+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.2;}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float dR=length(vRw-cameraPosition),nearR=1.-smoothstep(14.,55.,dR),big=fbR(vRw.xz*.22),mid=fbR(vRw.xz*1.3),fin=vn(vRw.xz*17.),grit=vn(vRw.xz*43.);
        vec3 gravel=mix(vec3(.20,.165,.115),vec3(.33,.28,.20),big)*(.78+.3*mid+(.35*fin+.25*grit-.3)*nearR);
        float asph=0.,paint=0.;
        ${kind ? `float e=vR.x+(mid-.5)*.55+(fin-.5)*.12*nearR;if(e<.16)discard;gravel*=mix(.72,1.,smoothstep(.16,.5,e));` : `
        float ax=abs(vR.x),edge=ax+(mid-.5)*.42+(fin-.5)*.10*nearR;if(edge>4.35+.5*(big-.5))discard;
        asph=smoothstep(${(ROAD.half + .16).toFixed(2)},${(ROAD.half - .06).toFixed(2)},edge+(grit-.5)*.16*nearR);
        float track=exp(-pow((ax-.95)/.3,2.))+exp(-pow((ax-2.35)/.3,2.));   // where the tyres run
        vec3 tar=mix(vec3(.088,.086,.080),vec3(.135,.130,.118),big)*(.86+.22*mid+(.30*grit+.2*fin-.25)*nearR)*(1.-.13*track);
        float cr=abs(vn(vRw.xz*.9+3.)-.5)+abs(vn(vRw.xz*3.1)-.5)*.35;tar*=1.-.45*smoothstep(.022,.0,cr)*smoothstep(.45,.6,vn(vRw.xz*.08+11.))*nearR;   // a few old cracks
        float patchy=smoothstep(.66,.69,vn(vec2(vR.y*.06,floor(vR.x/3.3+.5)*7.)));tar=mix(tar,tar*.72,patchy*.7);
        tar=mix(tar,gravel*.75,smoothstep(2.6,3.3,edge)*.45*mid);
        float wear=smoothstep(.30,.62,mid*.7+fin*.3*nearR+big*.2);
        paint=smoothstep(.075,.055,ax)*step(fract(vR.y/7.),.45)*wear+smoothstep(.06,.04,abs(ax-2.98))*wear*.55;
        tar=mix(tar,vec3(.56,.54,.48),paint*.8);
        gravel=mix(gravel,gravel*vec3(.62,.72,.5),smoothstep(3.6,4.3,edge)*.6);
        gravel=mix(gravel,tar,asph);`}
        diffuseColor.rgb=gravel*(1.-.42*uRain);
        float tn=${kind ? '0.' : `smoothstep(${(T0 - 1).toFixed(1)},${(T0 + 5).toFixed(1)},vR.y)*smoothstep(${(T1 + 1).toFixed(1)},${(T1 - 5).toFixed(1)},vR.y)`};vec3 lamp=diffuseColor.rgb*vec3(1.5,.86,.36)*tn*(.35+.65*pow(.5+.5*cos((vR.y-${(T0 + 7).toFixed(1)})/${((T1 - T0) / 3).toFixed(3)}*6.28318),2.));diffuseColor.rgb*=1.-.86*tn;`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lamp;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nfloat dry=.22+.78*uRain;material.specularColor*=dry;material.specularF90=dry;')   // dry ground has no shine, even against a low sun
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.62-.34*smoothstep(.45,.7,big),uRain*(.4+.6*asph));');
    };
    return m;
  };
  const ribbon = (rows, cols, at, uv) => {   // at(i, j) -> [x, y, z]
    const P = [], U = [], I = [];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { P.push(...at(i, j)); U.push(...uv(i, j)); if (i && j) { const a = (i - 1) * (cols + 1) + j - 1, b = a + cols + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { for (let k = 0; k < I.length; k += 3) { const t = I[k]; I[k] = I[k + 1]; I[k + 1] = t; } g.setIndex(I); g.computeVertexNormals(); }
    return g;
  };
  const group = new THREE.Group(); scene.add(group);
  const tar = surface(0), gravel = surface(1), OFF = [-4.7, -3.2, 0, 3.2, 4.7], CH = 40;
  for (let s0 = 0; s0 < n; s0 += CH) {
    const rows = Math.min(CH, n - s0);
    const g = ribbon(rows, 4, (i, j) => { const k = s0 + i, p = roadAt(k < n ? pts[k] : TAU, OFF[j]); return [p.x, p.y + LIFT - (j === 0 || j === 4 ? .05 : j === 2 ? -.02 : 0), p.z]; }, (i, j) => [OFF[j], (s0 + i) * (len / n)]);
    const m = new THREE.Mesh(g, tar); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
  }
  { // the car park behind home camp, and a footpath down to the fire
    const L = 13, g = ribbon(26, 12, (i, j) => { const a = angleAt(park - L + i), o = -3 - j * 1.02, p = roadAt(a, o); return [p.x, Math.max(p.y, bedAt(p.x, p.z)) + .035, p.z]; }, (i, j) => [Math.min(Math.min(i, 26 - i) * .28, (12 - j) * .34), i]);
    const m = new THREE.Mesh(g, gravel); m.receiveShadow = true; group.add(m);
    const h = spots[0], A = new THREE.Vector2(...(() => { const p = roadAt(angleAt(park + 8.6), -11); return [p.x, p.z]; })()), px = -h.dir[1], pz = h.dir[0], B = new THREE.Vector2(h.edge[0] + h.dir[0] * 11.5 - px * 4.4, h.edge[1] + h.dir[1] * 11.5 - pz * 4.4);
    const mid = A.clone().lerp(B, .5).add(new THREE.Vector2(-px * 2.2, -pz * 2.2)), c = new THREE.QuadraticBezierCurve(A, mid, B), v = new THREE.Vector2(), tn = new THREE.Vector2();
    const path = ribbon(30, 4, (i, j) => { c.getPoint(i / 30, v); c.getTangent(i / 30, tn); const o = (j - 2) * .42, x = v.x - tn.y * o, z = v.y + tn.x * o; return [x, bedAt(x, z) + .05, z]; }, (i, j) => [Math.min((2 - Math.abs(j - 2)) * .36, (30 - i) * .2), i]);
    const pm = new THREE.Mesh(path, gravel); pm.receiveShadow = true; group.add(pm); group.userData.path = c;
  }

  // ---- things beside the road ----
  const o = new THREE.Object3D(), solid = (x, z, r) => obst.push({ x, z, r, m: { count: 1, userData: {} }, i: 0, fixed: true });
  const put = (s, off, yaw, sc = 1) => { const p = roadAt(angleAt(s), off); o.position.set(p.x, Math.max(p.y, bedAt(p.x, p.z)) - .02, p.z); o.rotation.set(0, Math.atan2(p.tx, p.tz) + yaw, 0); o.scale.setScalar(sc); o.updateMatrix(); return p; };
  const crossing = s => { const a = angleAt(s + 2.18); return inTunnel(a, .012) || (a > TAU - .765 && a < TAU + TUNNEL.a0); };   // the tunnel, and where the trail from the quiet landing crosses
  const barrierM = [], poleM = [], poleS = [], signs = [], postM = [];
  const sFalls = alongOf(FALLS.a), quiet = s => sd(s, sFalls) < 9 || sd(s, park) < 30 || sd(s, sMeadow) < 20;
  for (let s = 0; s < len - 4.4; s += 4.36) {   // barriers on the lake side: on the bends and where the bank is close
    const a = angleAt(s + 2.18), p = roadAt(a, 0), q = roadAt(angleAt(s + 22)), bend = angD(Math.atan2(q.tz, q.tx), Math.atan2(p.tz, p.tx)), w = roadAt(a, -19);
    if (quiet(s) || crossing(s) || sd(s, sCamp) < 12 || Math.floor(s / 4.36) % 9 === 8 || !(bend < -.2 || bedAt(w.x, w.z) < .9)) continue;
    put(s + 2.18, -4.75, -Math.PI / 2); barrierM.push(o.matrix.clone()); for (const k of [-1.6, -.55, .55, 1.6]) { const b = roadAt(angleAt(s + 2.18 + k), -4.75); solid(b.x, b.z, .42); }
  }
  const PN = Math.round(len / 39), PL = len / PN;
  for (let i = 0; i < PN; i++) { let s = i * PL + 9; { const e = ((s - sFalls) % len + len * 1.5) % len - len / 2; if (Math.abs(e) < 10) s += (e < 0 ? -1 : 1) * (10 - Math.abs(e)); } const p = put(s, 7.4, 0, .82), hill = topH(p.x, p.z); if (hill > o.position.y + .5) { o.position.y = hill; o.updateMatrix(); } poleM.push(o.matrix.clone()); poleS.push(o.matrix.clone()); solid(p.x, p.z, .4); }
  for (let s = 6; s < len; s += 24) for (const e of [-1, 1]) { if ((e < 0 && sd(s, park) < 14) || sd(s, sFalls) < 4 || crossing(s - 2.18)) continue; put(s, e * 4.25, 0); postM.push(o.matrix.clone()); }
  const sign = (name, s, dir) => { const p = put(s, dir * 4.9, dir > 0 ? Math.PI : 0, 1.05); signs.push([name, o.matrix.clone()]); solid(p.x, p.z, .25); };   // you drive on the left, so signs stand on your left
  for (let k = 0, last = -999; k < len; k += 12) {   // a warning before each tighter bend
    const p = roadAt(angleAt(k)), q = roadAt(angleAt(k + 45)), b = Math.abs(angD(Math.atan2(q.tz, q.tx), Math.atan2(p.tz, p.tx)));
    if (b > .62 && k - last > 170 && !quiet(k) && Math.min(sd(k, T0), sd(k, T1)) > 70) { sign(signs.length % 4 ? 'winding' : 'slippery', k - 18, 1); sign('winding', k + 68, -1); last = k; }
  }
  sign('tunnel', T0 - 34, 1); sign('tunnel', T1 + 34, -1);
  sign('limit', park + 34, 1); sign('limit', park - 34, -1); sign('limit', sCamp - 45, 1);

  // little white marker posts with reflectors, like on any lake road
  { const body = new THREE.BoxGeometry(.1, .78, .06).translate(0, .39, 0), band = new THREE.BoxGeometry(.104, .12, .064).translate(0, .66, 0), tint = (g, c) => { const k = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < k.length; i += 3) k.set(c, i); g.setAttribute('color', new THREE.BufferAttribute(k, 3)); return g; };
    const m = new THREE.InstancedMesh(mergeGeometries([tint(body, [.62, .6, .55]), tint(band, [.7, .12, .04])]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), postM.length); postM.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = true; m.userData.full = postM.length; for (const q of splitInstances(m, 150)) group.add(q); }

  // hand-painted boards
  const board = (text, s, dir, arrow) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#6a4a30'; g.fillRect(0, 0, 512, 128); g.globalAlpha = .25; for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#3d2817' : '#8a6644'; g.fillRect(0, hash(i, 4) * 128, 512, 1 + hash(i, 9) * 3); } g.globalAlpha = 1;
    g.fillStyle = '#f1e6cf'; g.font = '500 58px "Red Hat Display",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(arrow ? text + '  ' + arrow : text, 256, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const wood = new THREE.MeshStandardMaterial({ color: 0x5a3f2a, roughness: .9 }), G = new THREE.Group(), face = new THREE.Mesh(new THREE.BoxGeometry(1.9, .48, .06), [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: t, roughness: .9 }), wood]); face.position.set(0, 1.35, .06); G.add(face);
    for (const x of [-.7, .7]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, 1.7, 7), wood); l.position.set(x, .8, 0); G.add(l); }
    const p = put(s, dir * 5.3, dir > 0 ? Math.PI : 0); G.position.copy(o.position); G.rotation.copy(o.rotation); G.traverse(q => { if (q.isMesh) q.castShadow = true; }); group.add(G); solid(p.x, p.z, .9);
  };
  // the lake is on your right when you drive with the angle growing (dir 1), on your left the other way
  board('waterfall', sFalls - 27, 1, '←'); board('waterfall', sFalls + 27, -1, '→'); board('home camp', park - 19, 1, '→'); board('home camp', park + 19, -1, '←'); board('deer meadow', sMeadow - 24, 1, '→'); board('deer meadow', sMeadow + 24, -1, '←');

  // ---- verge: grass, ferns and wildflowers close to the road ----
  const blade = (h, w, lean, yaw, x, z, c0, c1) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w * .55, h * .62, lean * .4, -w, 0, 0, w * .55, h * .62, lean * .4, -w * .55, h * .62, lean * .4, -w * .55, h * .62, lean * .4, w * .55, h * .62, lean * .4, 0, h, lean], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 27 }, (_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([c0, c0, c1, c0, c1, c1, c1, c1, c1].flat(), 3)); return g.rotateY(yaw).translate(x, 0, z); };
  const lo = [.35, .4, .3], hi = [1, 1, 1], T = [];
  for (let i = 0; i < 9; i++) T.push(blade(.34 + .3 * hash(i, 1), .022, .12 + .16 * hash(i, 2), i * 2.4, Math.cos(i * 2.4) * .16 * hash(i, 5), Math.sin(i * 2.4) * .16 * hash(i, 6), lo, hi));
  const F = []; for (let i = 0; i < 8; i++) F.push(blade(.5 + .12 * hash(i, 3), .085, .42, i * .785 + .2 * hash(i, 7), 0, 0, lo, hi));
  const W = T.slice(0, 4).map(g => g.clone()); for (let i = 0; i < 5; i++) { const h = .42 + .22 * hash(i, 11), x = Math.cos(i * 1.9) * .17, z = Math.sin(i * 1.9) * .17, c = [[3.6, 2.5, .5], [3.4, 3, 2.8], [2.4, 1.1, 2.9]][i % 3]; W.push(blade(h, .008, .02, i, x, z, lo, hi)); for (let k = 0; k < 3; k++) W.push(blade(.07, .03, .03, k * 2.1, x, z, c, c).translate(0, h - .02, 0)); }
  const vm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }), tU = { value: 0 };
  vm.onBeforeCompile = sh => { sh.uniforms.uT = tU; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
    float gk=position.y*position.y*.35;transformed.x+=sin(uT*1.7+instanceMatrix[3][0]*.4+instanceMatrix[3][2]*.23)*gk;transformed.z+=cos(uT*1.3+instanceMatrix[3][2]*.37)*gk*.7;
    #endif`); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
  const verge = []; let seed = 1234; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, col = new THREE.Color();
  for (const [parts, N, near, far, tone] of [[T, 9000, 4.3, 15, 0], [F, 1500, 6.5, 22, 1], [W, 1300, 4.8, 11, 2]]) {
    const m = new THREE.InstancedMesh(mergeGeometries(parts), vm, N); let k = 0;
    for (let i = 0; i < N * 6 && k < N; i++) {
      const s = r() * len, e = r() < .5 ? -1 : 1, off = e * (near + (far - near) * r() ** 1.7), a = angleAt(s), p = roadAt(a, off), h = bedAt(p.x, p.z);
      if (inTunnel(a, .025) || crossing(s) && Math.abs(off) < 12) continue;
      if (h < .7 || (sd(s, sFalls) < (off > 0 ? 12 : 2)) || (off < 0 && off > -16.5 && sd(s, park) < 14.5) || fbm(p.x * .05 + tone * 9, p.z * .05, 2) < (tone ? .02 : -.28)) continue;
      const q = .75 + r() * .8; o.position.set(p.x, h - .02, p.z); o.rotation.set(0, r() * 6.28, 0); o.scale.set(q, q * (.8 + r() * .5), q); o.updateMatrix(); m.setMatrixAt(k, o.matrix);
      if (tone === 1) col.setRGB(.07 + r() * .05, .17 + r() * .07, .04); else col.setRGB(.15 + r() * .11, .22 + r() * .1, .06 + r() * .03); m.setColorAt(k++, col);
    }
    m.userData.full = k; m.receiveShadow = true; for (const q of splitInstances(m, 36)) { group.add(q); verge.push(q); }
  }

  // ---- barriers, poles with their wires, signs ----
  {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .08, flatShading: true, side: THREE.DoubleSide });
    const inst = (g, mat, list, cell) => { const m = new THREE.InstancedMesh(g, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true; m.userData.full = list.length; for (const q of cell ? splitInstances(m, cell) : [m]) group.add(q); if (!cell) m.computeBoundingSphere(); };
    inst(buildBarrier(), paint, barrierM, 120); inst(buildPole(), paint, poleM, 150);
    for (const k of ['winding', 'slippery', 'limit', 'tunnel']) { const l = signs.filter(x => x[0] === k).map(x => x[1]); if (!l.length) continue; const { post, face } = buildSign(k); inst(post, paint, l, 0); inst(face, new THREE.MeshStandardMaterial({ map: signTexture(k), roughness: .5 }), l, 0); }
    const P = [], A = new THREE.Vector3(), B = new THREE.Vector3();   // wires, sagging from pole to pole
    for (let i = 0; i < poleS.length; i++) for (const [x, y] of [[0, 11.4], [-1.72, 10.46], [1.72, 10.46]]) { A.set(x, y, 0).applyMatrix4(poleS[i]); B.set(x, y, 0).applyMatrix4(poleS[(i + 1) % poleS.length]);
      for (let k = 0; k < 10; k++) for (const u of [k / 10, (k + 1) / 10]) P.push(A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u - 4 * u * (1 - u) * .9, A.z + (B.z - A.z) * u); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: .7 })));
  }

  // ---- the tunnel under the ridge by the quiet landing. The ridge above it is exactly the hill that was always there ----
  {
    const D0 = -15, D1 = 19, rows = Math.ceil((T1 - T0) / 1.4), cols = 28, BW = 4.75, BH = 5.5, c = new THREE.Color(), t = new THREE.Color();
    const bore = d => Math.abs(d) < BW ? BH * Math.sqrt(1 - (d / BW) ** 2) : 0, shell = d => Math.abs(d) < 7.4 ? 6.5 * Math.sqrt(1 - (d / 7.4) ** 2) : -9;
    const top = (a, d) => { const p = roadAt(a, d), h = Hraw(p.x, p.z) + .04, e = p.y + shell(d); return [p.x, h > e ? h : e + .35 * nz(p.x * .6, p.z * .6), p.z]; };
    const P = [], I = [], K = [], g1 = new THREE.Color(.10, .18, .05), g2 = new THREE.Color(.19, .25, .08), rk = new THREE.Color(.26, .25, .22), rk2 = new THREE.Color(.42, .40, .36);
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { P.push(...top(angleAt(T0 + (T1 - T0) * i / rows), D0 + (D1 - D0) * j / cols)); if (i && j) { const q = (i - 1) * (cols + 1) + j - 1, w = q + cols + 1; I.push(q, q + 1, w, q + 1, w + 1, w); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(cols * 4) < 0) { for (let k = 0; k < I.length; k += 3) [I[k], I[k + 1]] = [I[k + 1], I[k]]; g.setIndex(I); g.computeVertexNormals(); }
    for (let i = 0; i < P.length / 3; i++) { const x = P[i * 3], z = P[i * 3 + 2], ny = g.attributes.normal.getY(i), v = fbm(x * .02, z * .02, 3) * .5 + .5; c.copy(g1).lerp(g2, v); t.copy(rk).lerp(rk2, v * .3); c.lerp(t, sstep(.86, .62, ny)); K.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); const hill = new THREE.Mesh(g, tMat); hill.castShadow = hill.receiveShadow = true; group.add(hill);
    // rock faces at both ends, with a ring of cut stones round the opening
    const FP = [], FC = [], tri = (a, b, q, col) => { for (const v of [a, b, q]) { FP.push(...v); FC.push(col.r, col.g, col.b); } };
    for (const [s, out] of [[T0, -1], [T1, 1]]) {
      const a = angleAt(s), step = .85, at = (d, y, push = 0) => { const p = roadAt(a, d); return [p.x + p.tx * out * push, y, p.z + p.tz * out * push]; }, base = roadAt(a).y;
      for (let d = D0; d < D1; d += step) { const e = Math.min(D1, d + step), L = 5, lo = q => base + (bore(q) || -1.5), hi = q => top(a, q)[1], bump = (q, k) => (k === L ? -.05 : .25 + .55 * nz(q * .7 + s, k * 1.3) + (k === 0 ? -.1 : 0));
        for (let k = 0; k < L; k++) { const y = (q, m) => lo(q) + Math.max(0, hi(q) - lo(q)) * m / L, p1 = at(d, y(d, k), bump(d, k)), p2 = at(e, y(e, k), bump(e, k)), p3 = at(e, y(e, k + 1), bump(e, k + 1)), p4 = at(d, y(d, k + 1), bump(d, k + 1)), f = .13 + .1 * hash(d * 9 + 60, k + s); c.setRGB(f, f * .96, f * .87); if (hash(d * 5 + 90, k * 3) > .72) c.setRGB(.09, .13, .05); tri(p1, p2, p3, c); c.multiplyScalar(.88); tri(p1, p3, p4, c); } }
      const N = 17; for (let i = 0; i < N; i++) { const q = v => { const w = Math.PI * v, u = Math.cos(w), h = Math.sin(w); return [[u * BW * .97, h * BH * .97], [u * (BW + .75), h * (BH + .75)]]; }, [A, B] = q(i / N + .006), [A2, B2] = q((i + 1) / N - .006), f = .30 + .12 * hash(i, s), z1 = .95 + .14 * hash(i, 3); c.setRGB(f, f * .95, f * .85); const p = (v, z) => at(v[0], base + v[1], z);
        tri(p(A, z1), p(B, z1), p(B2, z1), c); tri(p(A, z1), p(B2, z1), p(A2, z1), c); c.multiplyScalar(.7); for (const [m, n2] of [[A, A2], [B, B2], [A, B], [A2, B2]]) { tri(p(m, z1), p(n2, z1), p(n2, -.4), c); tri(p(m, z1), p(n2, -.4), p(m, -.4), c); } }
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(FC, 3)); fg.computeVertexNormals(); const faces = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, flatShading: true, side: THREE.DoubleSide })); faces.castShadow = faces.receiveShadow = true; group.add(faces);
    // inside: rough rock in warm lantern light
    const LM = [0, 1, 2].map(k => T0 + 7 + k * (T1 - T0) / 3), BP = [], BC = [], BI = [], NR = Math.ceil((T1 - T0 + 1.6) / 1.1), NA = 14;
    for (let i = 0; i <= NR; i++) { const s = T0 - .8 + (T1 - T0 + 1.6) * i / NR, a = angleAt(s), y0 = roadAt(a).y; for (let j = 0; j <= NA; j++) { const w = Math.PI * j / NA, k = 1 + .07 * nz(s * .8, j * .9) - .02, d = Math.cos(w) * BW * k, y = Math.sin(w) * BH * k - (j === 0 || j === NA ? .4 : 0), p = roadAt(a, d); BP.push(p.x, y0 + y, p.z);
      let l = .035; for (const q of LM) l += .5 * Math.exp(-(((s - q) ** 2) / 22 + ((y - BH * .8) ** 2) / 16 + ((d - 2.6) ** 2) / 34)); const end = .10 * (Math.exp(-(s - T0 + .8) / 2.4) + Math.exp(-(T1 + .8 - s) / 2.4)), f = .62 + .5 * hash(i, j); BC.push((l * 1.0 + end) * f, (l * .60 + end) * f, (l * .28 + end) * f); if (i && j) { const q = (i - 1) * (NA + 1) + j - 1, e = q + NA + 1; BI.push(q, q + 1, e, q + 1, e + 1, e); } } }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(BP, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(BC, 3)); bg.setIndex(BI); group.add(new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })));
    const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.05, .45) }), iron = new THREE.MeshStandardMaterial({ color: 0x1b1a18, roughness: .8 }), halo = new THREE.SpriteMaterial({ map: dotTex, color: 0xffa64a, transparent: true, opacity: .34, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const s of LM) { const p = roadAt(angleAt(s), 3.1), y = p.y + BH * .70; const b = new THREE.Mesh(new THREE.BoxGeometry(.2, .3, .2), lampM), h = new THREE.Mesh(new THREE.BoxGeometry(.28, .06, .28), iron), q = new THREE.Sprite(halo); b.position.set(p.x, y, p.z); h.position.set(p.x, y + .18, p.z); q.position.copy(b.position); q.scale.setScalar(2.4); group.add(b, h, q); }
    for (let s = T0; s <= T1; s += 1) for (const e of [-1, 1]) { const p = roadAt(angleAt(s), e * 4.75); solid(p.x, p.z, .5); }
  }
  aboveWater(group);
  return {
    group, len, angleAt, alongOf, park, sMeadow, sCamp, ready: Promise.resolve(), sd, T0, T1,
    // 0 outside, 1 well inside the tunnel. pad > 0 counts the stretch before it too
    tunnelAt(x, z, pad = 0) { const n = roadNear(x, z); if (Math.abs(n.d) > 12) return 0; const s = alongOf(n.a); return pad ? +(s > T0 - pad && s < T1 + pad) : sstep(T0 - 1, T0 + 7, s) * sstep(T1 + 1, T1 - 7, s); },
    // a phone that can't build the detailed road surface still gets a plain one, never an invisible road
    plain() { if (group.userData.plain) return; group.userData.plain = true; const p = (c, f) => new THREE.MeshStandardMaterial({ color: c, roughness: .95, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f * 2 }), a = p(0x55534e, -2), b = p(0x8a7a60, -1); group.traverse(m => { if (m.material === tar) m.material = a; else if (m.material === gravel) m.material = b; }); },
    update(t, eye, amount) { tU.value = t; const far = 45 + 75 * amount; for (const m of verge) { const b = m.boundingSphere; m.visible = Math.hypot(b.center.x - eye.x, b.center.z - eye.z) - b.radius < far; } },
  };
}
