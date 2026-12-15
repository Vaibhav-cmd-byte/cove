// Terrain: the height function, the lake bed and hills, and the trees, rocks and lily pads on them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, timeU, bedTintU, nightU, GLSL_NOISE } from './core.js';
import { onMood } from './sky.js';

// ---- noise ----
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
  return h;
}

// ---- lake bed and hills ----
const tg = new THREE.PlaneGeometry(1600, 1600, 320, 320); tg.rotateX(-Math.PI / 2);
{
  const p = tg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i), p.getZ(i)));
  tg.computeVertexNormals();
  const n = tg.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color(), t = new THREE.Color();
  const bed = new THREE.Color(.34, .33, .22), sand = new THREE.Color(.55, .47, .30), wet = new THREE.Color(.30, .27, .18),
    g1 = new THREE.Color(.10, .18, .05), g2 = new THREE.Color(.19, .25, .08), rock = new THREE.Color(.26, .25, .22), rock2 = new THREE.Color(.42, .40, .36);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = n.getY(i), v = fbm(x * .02, z * .02, 3) * .5 + .5;
    if (y < -.2) c.copy(bed).lerp(wet, sstep(-.2, -3, y) * .5);
    else if (y < 1.5) c.copy(wet).lerp(sand, sstep(-.1, .9, y));
    else { c.copy(g1).lerp(g2, v); t.copy(rock).lerp(rock2, sstep(60, 120, y) * .7 + v * .3); c.lerp(t, Math.max(sstep(.86, .62, ny), sstep(85, 120, y))); }
    col.set([c.r, c.g, c.b], i * 3);
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
}
const tMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 });
tMat.onBeforeCompile = s => {
  s.uniforms.uTime = timeU; s.uniforms.uBedTint = bedTintU; s.uniforms.uNight = nightU;
  s.vertexShader = 'varying vec3 vW;varying float vNy;\n' + s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vNy=normal.y;');
  s.fragmentShader = `varying vec3 vW;varying float vNy;uniform float uTime,uBedTint,uNight;${GLSL_NOISE}
float caus(vec2 p,float t){vec2 i=p;float c=1.,inten=.005;for(int n=0;n<4;n++){float tt=t*(1.-(3.5/float(n+1)));i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));c+=1./length(vec2(p.x/(sin(i.x+tt)/inten),p.y/(cos(i.y+tt)/inten)));}c/=4.;c=1.17-pow(c,1.4);return pow(abs(c),8.);}
` + s.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
  float dfade=exp(-length(vW-cameraPosition)*.006);
  float n1=vn(vW.xz*.35),n2=vn(vW.xz*2.3),n3=vn(vW.xz*9.);
  diffuseColor.rgb*=.82+.25*n1+dfade*(.18*n2+.12*n3-.15);
  float rk=smoothstep(.85,.62,vNy);
  diffuseColor.rgb*=1.-rk*(.12+.12*sin(vW.y*1.6+n1*5.));
  float wetK=smoothstep(.9,.15,vW.y)*smoothstep(-.8,-.2,vW.y);
  diffuseColor.rgb*=1.-.35*wetK;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor*=1.-.62*wetK;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {float dep=-vW.y;if(dep>0.){vec2 cp=mod(vW.xz*.22,6.28318)-250.;float cs=caus(cp,uTime*.6);
  totalEmissiveRadiance+=vec3(.8,1.,.9)*clamp(cs,0.,1.)*.55*(1.-uNight*.9)*exp(-dep*.22)*smoothstep(0.,.6,dep);
  diffuseColor.rgb*=mix(vec3(1.),vec3(.45,.75,.68),smoothstep(0.,5.,dep)*uBedTint);}}`);
};
export const terrain = new THREE.Mesh(tg, tMat); terrain.receiveShadow = true; scene.add(terrain);

// ---- trees, rocks (all instanced: forest[] is what the density setting thins) ----
export const forest = [];
{
  const pineG = mergeGeometries([new THREE.ConeGeometry(2.6, 5, 8).translate(0, 3.6, 0), new THREE.ConeGeometry(2, 4.4, 8).translate(0, 6.2, 0), new THREE.ConeGeometry(1.3, 3.6, 8).translate(0, 8.6, 0)]);
  const blob = (r, x, y, z) => { const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + .22 * (hash(i * 7 + (r * 10 | 0), 3) - .5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .9, p.getZ(i) * k); }
    return g.translate(x, y, z); };
  const leafG = mergeGeometries([blob(2.6, 0, 5.2, 0), blob(2, 1.6, 4.3, .6), blob(1.9, -1.3, 4.6, -.8), blob(1.7, .2, 6.9, .3)]); leafG.computeVertexNormals();
  const trunkG = new THREE.CylinderGeometry(.22, .38, 4.6, 6).translate(0, 2.1, 0);
  const leafM = new THREE.MeshStandardMaterial({ roughness: .85, flatShading: true });
  leafM.onBeforeCompile = s => {
    s.uniforms.uTime = timeU;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
 vec3 ip=vec3(instanceMatrix[3][0],instanceMatrix[3][1],instanceMatrix[3][2]);
 float sw=max(position.y-2.,0.);sw*=sw*.0022;
 transformed.x+=sin(uTime*1.4+ip.x*.13+ip.z*.07)*sw;transformed.z+=cos(uTime*1.1+ip.z*.11)*sw*.7;
#endif`);
  };
  const barkM = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: .95 });
  const N = 2400;
  const P = new THREE.InstancedMesh(pineG, leafM, N), PT = new THREE.InstancedMesh(trunkG, barkM, N);
  const B = new THREE.InstancedMesh(leafG, leafM, N), BT = new THREE.InstancedMesh(trunkG, barkM, N);
  let np = 0, nb = 0; const o = new THREE.Object3D(), c = new THREE.Color();
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tryAt = (x, z) => {
    const h = H(x, z); if (h < 1.7 || h > 100) return;
    const gx = H(x + 1, z) - H(x - 1, z), gz = H(x, z + 1) - H(x, z - 1); if (Math.hypot(gx, gz) * .5 > .65) return;
    if (fbm(x * .012, z * .012, 2) < -.25) return;
    const s = .7 + rnd() * .7; o.position.set(x, h - .4, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.set(s, s * (.85 + rnd() * .5), s); o.updateMatrix();
    if (rnd() < .5 && np < N) { P.setMatrixAt(np, o.matrix); PT.setMatrixAt(np, o.matrix); c.setRGB(.05 + rnd() * .05, .12 + rnd() * .07, .06 + rnd() * .03); P.setColorAt(np++, c); }
    else if (nb < N) { B.setMatrixAt(nb, o.matrix); BT.setMatrixAt(nb, o.matrix); c.setRGB(.09 + rnd() * .08, .17 + rnd() * .1, .04 + rnd() * .03); B.setColorAt(nb++, c); }
  };
  for (const [cx, cz, r] of ISLANDS) for (let i = 0; i < 260; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r; tryAt(cx + Math.cos(a) * d, cz + Math.sin(a) * d); }
  for (let i = 0; i < 16000 && np + nb < 2 * N - 10; i++) tryAt((rnd() - .5) * 1150, (rnd() - .5) * 1150);
  for (const [m, n] of [[P, np], [PT, np], [B, nb], [BT, nb]]) { m.castShadow = true; m.userData.full = n; m.count = n; scene.add(m); forest.push(m); }

  // shoreline boulders
  const rockG = new THREE.DodecahedronGeometry(1, 1); { const p = rockG.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = .75 + .5 * hash(i * 13, 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .7, p.getZ(i) * k); } rockG.computeVertexNormals(); }
  const R = new THREE.InstancedMesh(rockG, new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }), 400);
  let nr = 0;
  for (let i = 0; i < 20000 && nr < 400; i++) {
    const x = (rnd() - .5) * 700, z = (rnd() - .5) * 700, h = H(x, z); if (h < -1.2 || h > 4) continue;
    const s = .5 + rnd() * rnd() * 3.2; o.position.set(x, h - s * .3, z); o.rotation.set(rnd() * .5, rnd() * 6.28, rnd() * .5); o.scale.set(s, s, s); o.updateMatrix();
    R.setMatrixAt(nr, o.matrix); const g = .2 + rnd() * .12; c.setRGB(g, g * .97, g * .9); R.setColorAt(nr++, c);
  }
  R.castShadow = R.receiveShadow = true; R.userData.full = nr; R.count = nr; scene.add(R); forest.push(R);
}

// ---- lily pads + lotus in the shallows ----
const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf2a6c2, roughness: .6, emissive: 0x401020 });
{
  let sd = 99; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const padG = new THREE.CylinderGeometry(.55, .55, .03, 14, 1, false, .35, Math.PI * 2 - .35);
  const petal = new THREE.ConeGeometry(.09, .32, 5); petal.translate(0, .16, 0); petal.rotateX(.55);
  const parts = []; for (let i = 0; i < 6; i++) parts.push(petal.clone().rotateY(i * Math.PI / 3));
  parts.push(new THREE.SphereGeometry(.07, 8, 6).translate(0, .06, 0));
  const lotusG = mergeGeometries(parts.map(g => g.toNonIndexed()));
  const pads = new THREE.InstancedMesh(padG, new THREE.MeshStandardMaterial({ roughness: .45 }), 520);
  const lotus = new THREE.InstancedMesh(lotusG, lotusMat, 90);
  const o = new THREE.Object3D(), c = new THREE.Color(); let np = 0, nl = 0;
  for (let i = 0; i < 60000 && np < 520; i++) {
    const x = (r() - .5) * 560, z = (r() - .5) * 560, h = H(x, z);
    if (h < -1.5 || h > -.35 || fbm(x * .02, z * .02, 2) < .1) continue;
    for (let k = 0; k < 4 && np < 520; k++) {
      const px = x + (r() - .5) * 4, pz = z + (r() - .5) * 4, hh = H(px, pz); if (hh < -1.6 || hh > -.3) continue;
      const s = .6 + r() * .8; o.position.set(px, .07, pz); o.rotation.set(0, r() * 6.28, 0); o.scale.set(s, 1, s); o.updateMatrix();
      pads.setMatrixAt(np, o.matrix); c.setRGB(.07 + r() * .06, .2 + r() * .1, .05 + r() * .03); pads.setColorAt(np++, c);
      if (r() < .18 && nl < 90) { o.position.y = .1; o.scale.setScalar(.9 + r() * .5); o.updateMatrix(); lotus.setMatrixAt(nl++, o.matrix); }
    }
  }
  pads.receiveShadow = true;
  for (const [m, n] of [[pads, np], [lotus, nl]]) { m.userData.full = n; m.count = n; scene.add(m); forest.push(m); }
}
onMood(P => { lotusMat.emissive.setRGB(.25 + P.night * .6, .06 + P.night * .1, .12 + P.night * .3); });
