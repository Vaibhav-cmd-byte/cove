import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);

// ================= settings =================
const PRESETS = {
  low:    { res: .55, refl: 0,   refr: 0,  shadow: 0,    detail: 3, trees: .3,  bloom: 0, clouds: 0, aa: 0 },
  medium: { res: .75, refl: .35, refr: .5, shadow: 0,    detail: 5, trees: .6,  bloom: 1, clouds: 1, aa: 0 },
  high:   { res: .85, refl: .7,  refr: .5, shadow: 1024, detail: 7, trees: 1,   bloom: 1, clouds: 1, aa: 1 },
  ultra:  { res: 1,   refl: .7,  refr: 1,  shadow: 2048, detail: 9, trees: 1,   bloom: 1, clouds: 1, aa: 1 },
};
const touch = matchMedia('(pointer:coarse)').matches;
const S = Object.assign({ preset: touch ? 'medium' : 'high', fps: 0, master: .8, engine: .6, nature: .8 }, PRESETS[touch ? 'medium' : 'high']);
try { Object.assign(S, JSON.parse(localStorage.getItem('cove.settings') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('cove.settings', JSON.stringify(S)); } catch (e) {} };

// ================= noise + terrain =================
function hash(i, j) { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1; for (let k = 0; k < o; k++) { s += a * noise(x * f + k * 17.3, y * f - k * 9.1); f *= 2.03; a *= .5; } return s; }
const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const ISLANDS = [[30, -120, 30, 18], [-95, 40, 20, 9], [120, 30, 16, 7], [-60, -175, 14, 6], [70, 110, 10, 4]];
function H(x, z) {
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

// ================= renderer / scene =================
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .85;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .3, 6000);
const HOR = new THREE.Color(.60, .68, .72), ZEN = new THREE.Color(.20, .36, .58), SUNC = new THREE.Color(1, .9, .74);
const SUN = new THREE.Vector3(.32, .27, -.9).normalize();
scene.fog = new THREE.FogExp2(HOR.clone(), .0023);
const timeU = { value: 0 }, cloudsU = { value: 1 }, bedTintU = { value: 1 };

const GLSL_NOISE = `
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
`;

// ---- sky with drifting clouds ----
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uHor: { value: HOR }, uZen: { value: ZEN }, uSun: { value: SUN }, uSunCol: { value: SUNC }, uTime: timeU, uClouds: cloudsU },
  vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `uniform vec3 uHor,uZen,uSun,uSunCol;uniform float uTime,uClouds;varying vec3 vW;${GLSL_NOISE}
  float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.07+vec2(13.1,7.7);a*=.5;}return s;}
  void main(){vec3 d=normalize(vW-cameraPosition);float y=d.y;
  vec3 c=mix(uHor,uZen,pow(clamp(y,0.,1.),.5));c=mix(c,uHor*.8,smoothstep(0.,-.25,y));
  float mu=max(dot(d,uSun),0.);c+=uSunCol*(pow(mu,6.)*.22+pow(mu,48.)*.55);
  float cov=0.;
  if(uClouds>.5&&y>0.){vec2 cp=d.xz/(y+.12)*.9+vec2(uTime*.006,uTime*.002);float cl=fb(cp);
   cov=smoothstep(.48,.8,cl)*smoothstep(0.,.14,y);float sh=smoothstep(.5,.9,fb(cp+vec2(.12,.08)));
   vec3 cc=mix(vec3(1.02,1.0,.98),vec3(.52,.58,.65),sh*.85)+uSunCol*pow(mu,8.)*.7;
   c=mix(c,cc*.85,cov*.92);}
  c+=uSunCol*smoothstep(.9993,.9997,mu)*30.*(1.-cov);
  gl_FragColor=vec4(c,1.);}`
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), skyMat));
{
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0, .1, 200).texture;
}
const sunL = new THREE.DirectionalLight(SUNC, 2.3); scene.add(sunL, sunL.target);
sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .4;
{ const c = sunL.shadow.camera; c.left = c.bottom = -60; c.right = c.top = 60; c.near = 1; c.far = 400; }
scene.add(new THREE.HemisphereLight(0x9fb4c4, 0x3a4128, .35));

// ================= terrain =================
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
  s.uniforms.uTime = timeU; s.uniforms.uBedTint = bedTintU;
  s.vertexShader = 'varying vec3 vW;varying float vNy;\n' + s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vNy=normal.y;');
  s.fragmentShader = `varying vec3 vW;varying float vNy;uniform float uTime,uBedTint;${GLSL_NOISE}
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
  totalEmissiveRadiance+=vec3(.8,1.,.9)*clamp(cs,0.,1.)*.55*exp(-dep*.22)*smoothstep(0.,.6,dep);
  diffuseColor.rgb*=mix(vec3(1.),vec3(.45,.75,.68),smoothstep(0.,5.,dep)*uBedTint);}}`);
};
const terrain = new THREE.Mesh(tg, tMat); terrain.receiveShadow = true; scene.add(terrain);

// ================= trees, rocks =================
const forest = [];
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

// ================= birds =================
const birds = [];
{
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .28, 0, 0, -.22, 1.15, 0, -.12], 3)); wg.computeVertexNormals();
  const bm = new THREE.MeshBasicMaterial({ color: 0x1d2125, side: THREE.DoubleSide });
  const flocks = [[30, -120, 55, 30], [-80, 30, 70, 38]];
  for (let i = 0; i < 10; i++) {
    const [cx, cz, r, h] = flocks[i % 2], g = new THREE.Group(), wr = new THREE.Mesh(wg, bm), wl = new THREE.Mesh(wg, bm);
    wl.scale.x = -1; g.add(wr, wl); g.add(new THREE.Mesh(new THREE.BoxGeometry(.14, .12, .6), bm)); g.scale.setScalar(1.3); scene.add(g);
    birds.push({ g, wr, wl, cx, cz, r: r + (i * 7 % 20), h: h + (i * 5 % 9), sp: .12 + (i % 3) * .02, ph: i * .55 });
  }
}

// ================= depth map (also the collision map) =================
const DS = 1200, DN = 512;
const depthTex = (() => {
  const a = new Uint8Array(DN * DN);
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const x = ((i + .5) / DN - .5) * DS, z = ((j + .5) / DN - .5) * DS;
    a[j * DN + i] = Math.max(0, Math.min(255, Math.round((-H(x, z) + 10) / 40 * 255)));
  }
  const t = new THREE.DataTexture(a, DN, DN, THREE.RedFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();

// ================= wake simulation =================
const SS = 520, SN = 512;
const rtOpt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
let simA = new THREE.WebGLRenderTarget(SN, SN, rtOpt), simB = simA.clone();
const simMat = new THREE.ShaderMaterial({
  uniforms: { uPrev: { value: null }, uDepth: { value: depthTex }, uBoat: { value: new THREE.Vector4() }, uSpeed: { value: 0 }, uT: { value: 1 / SN } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `uniform sampler2D uPrev,uDepth;uniform vec4 uBoat;uniform float uSpeed,uT;varying vec2 vUv;
  void main(){vec4 c=texture2D(uPrev,vUv);float h=c.r,p=c.g,f=c.b;
  vec4 n=texture2D(uPrev,vUv+vec2(uT,0.))+texture2D(uPrev,vUv-vec2(uT,0.))+texture2D(uPrev,vUv+vec2(0.,uT))+texture2D(uPrev,vUv-vec2(0.,uT));
  float nx=(h+(h-p)*.985+.2*(n.r-4.*h))*.993;
  vec2 w=(vUv-.5)*${SS.toFixed(1)};
  float dep=texture2D(uDepth,w/${DS.toFixed(1)}+.5).r*40.-10.;
  vec2 d=w-uBoat.xy,fw=uBoat.zw,sd=vec2(fw.y,-fw.x);float qf=dot(d,fw),qs=dot(d,sd);
  float e=(qf*qf)/(2.3*2.3)+(qs*qs)/(.85*.85);float sp=clamp(uSpeed/14.,0.,1.);
  if(e<1.)nx=mix(nx,-.06-.28*sp,.25);
  f=mix(f,n.b*.25,.18)*.992;
  if(qf<-1.7&&qf>-3.2&&abs(qs)<.45+(-1.7-qf)*.3)f+=sp*.12+.004*step(.05,sp);
  f+=smoothstep(1.8,1.,e)*smoothstep(.6,1.,e)*sp*.05;
  f+=smoothstep(.12,.35,abs(nx))*.015;
  if(dep<1.2)f+=abs(nx)*.4;
  if(dep<.05)nx=0.;
  gl_FragColor=vec4(nx,h,clamp(f,0.,1.),1.);}`
});
const simScene = new THREE.Scene(), simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), simMat));

// ================= reflection + refraction targets =================
const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
const refrRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
const mirrorCam = new THREE.PerspectiveCamera(), mirrorVP = new THREE.Matrix4();
const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), .35)];
const resU = new THREE.Vector2(1, 1);

// ================= water =================
const WAVES = [new THREE.Vector4(.95, .31, .10, 26), new THREE.Vector4(-.37, .93, .06, 15), new THREE.Vector4(.76, -.65, .035, 9), new THREE.Vector4(-.98, -.2, .12, 34)];
const boatU = new THREE.Vector4(0, 0, 0, 1);
const wMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  defines: {},
  uniforms: {
    uTime: timeU, uDepth: { value: depthTex }, uSim: { value: null }, uRefl: { value: reflRT.texture }, uRefr: { value: refrRT.texture }, uRes: { value: resU },
    uMVP: { value: mirrorVP }, uWaves: { value: WAVES }, uSun: { value: SUN }, uSunCol: { value: SUNC }, uFog: { value: HOR }, uZen: { value: ZEN },
    uFogD: { value: .0023 }, uBoat: { value: boatU }, uReflOn: { value: 1 }, uDetail: { value: 7 }
  },
  vertexShader: `uniform float uTime;uniform sampler2D uDepth,uSim;uniform vec4 uWaves[4];
  varying vec3 vW;varying float vD,vH,vFade;
  void main(){vec3 w=(modelMatrix*vec4(position,1.)).xyz;
  float d=texture2D(uDepth,w.xz/${DS.toFixed(1)}+.5).r*40.-10.;float fade=clamp(d/4.,.15,1.);
  vec3 o=vec3(0.);for(int i=0;i<4;i++){vec4 v=uWaves[i];float k=6.2831853/v.w,c=sqrt(9.8/k),f=k*(dot(v.xy,w.xz)-c*uTime);o.y+=v.z*fade*sin(f);o.xz+=.6*v.z*fade*v.xy*cos(f);}
  vec2 su=w.xz/${SS.toFixed(1)}+.5;if(su.x>0.&&su.x<1.&&su.y>0.&&su.y<1.)o.y+=texture2D(uSim,su).r;
  w+=o;vW=w;vD=d;vH=o.y;vFade=fade;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
  fragmentShader: `uniform float uTime,uFogD,uReflOn,uDetail;uniform sampler2D uSim,uRefl,uRefr;uniform vec2 uRes;uniform mat4 uMVP;uniform vec4 uWaves[4];
  uniform vec3 uSun,uSunCol,uFog,uZen;uniform vec4 uBoat;
  varying vec3 vW;varying float vD,vH,vFade;${GLSL_NOISE}
  void main(){
  vec2 d=vW.xz-uBoat.xy,fw=uBoat.zw,sd=vec2(fw.y,-fw.x);float qf=dot(d,fw),qs=dot(d,sd);
  float e=(qf*qf)/(2.32*2.32)+(qs*qs)/(.84*.84);if(e<1.)discard;
  float dist=length(cameraPosition-vW);vec3 V=(cameraPosition-vW)/dist;
  vec2 g=vec2(0.);
  for(int i=0;i<4;i++){vec4 v=uWaves[i];float k=6.2831853/v.w,c=sqrt(9.8/k),f=k*(dot(v.xy,vW.xz)-c*uTime);g+=v.z*vFade*k*cos(f)*v.xy;}
  float df=1./(1.+dist*.025);
  for(int i=0;i<9;i++){if(float(i)>=uDetail)break;float a=float(i)*2.39996+.4;vec2 D=vec2(cos(a),sin(a));float L=.9+float(i)*.6,k=6.2831853/L,c=sqrt(9.8/k);
   g+=.08*df*cos(k*(dot(D,vW.xz)-c*uTime*.8)+float(i)*1.7)*D*(.6+.4*vn(vW.xz*.15+float(i)));}
  vec2 su=vW.xz/${SS.toFixed(1)}+.5;float foamW=0.;
  if(su.x>0.&&su.x<1.&&su.y>0.&&su.y<1.){float t=${(1 / SN).toFixed(6)},s=${(SS / SN).toFixed(4)}*2.;
   g+=vec2(texture2D(uSim,su+vec2(t,0.)).r-texture2D(uSim,su-vec2(t,0.)).r,texture2D(uSim,su+vec2(0.,t)).r-texture2D(uSim,su-vec2(0.,t)).r)/s*1.4;
   foamW=texture2D(uSim,su).b;}
  vec3 N=normalize(vec3(-g.x,1.,-g.y));
  float cosT=max(dot(N,V),0.);float fres=.02+.98*pow(1.-cosT,5.);
  vec3 R=reflect(-V,N);
  vec3 skyR=mix(uFog,uZen,pow(clamp(R.y,0.,1.),.5));
  vec3 refl=skyR;
  if(uReflOn>.5){vec4 mc=uMVP*vec4(vW.x,0.,vW.z,1.);vec2 ruv=clamp(mc.xy/mc.w*.5+.5+N.xz*.05,.002,.998);refl=texture2D(uRefl,ruv).rgb;}
  float rs=max(dot(R,uSun),0.);vec3 spec=uSunCol*(pow(rs,700.)*80.+pow(rs,90.)*.9);
  float dd=max(vD,0.);
  vec3 col;float alpha;
#ifdef REFR
  vec2 suv=gl_FragCoord.xy/uRes;vec2 ruv2=clamp(suv+N.xz*.035*clamp(dd*.4,0.,1.),.001,.999);
  vec3 under=texture2D(uRefr,ruv2).rgb;
  vec3 tr=exp(-vec3(.42,.11,.095)*dd*1.1);
  vec3 scat=mix(vec3(.04,.25,.22),vec3(.005,.045,.05),1.-exp(-dd*.15))*(1.-exp(-dd*.35))*(.55+.6*max(uSun.y,0.));
  scat+=vec3(.02,.10,.085)*clamp(vH*3.,0.,1.);
  col=(under*tr+scat)*(1.-fres)+refl*fres+spec;alpha=1.;
#else
  vec3 body=mix(vec3(.05,.30,.26),vec3(.004,.04,.045),1.-exp(-dd*.2));
  body*=.55+.6*max(uSun.y,0.);body+=vec3(.02,.10,.085)*clamp(vH*3.,0.,1.);
  float a=1.-exp(-dd*.5);
  col=body*a*(1.-fres)+refl*fres+spec;alpha=a*(1.-fres)+fres;
#endif
  float n1=vn(vW.xz*.7+uTime*.15),n2=vn(vW.xz*2.1-uTime*.2);
  float shore=smoothstep(1.3,.05,vD)*smoothstep(.35,.8,n1*.55+n2*.25+.35*sin(vD*7.-uTime*1.7));
  float wake=foamW*smoothstep(.25,.65,n2*.7+foamW*.6);
  float foam=clamp(shore+wake,0.,1.)*smoothstep(-.3,.05,vD);
  vec3 fc=vec3(.9,.95,.94)*(.6+.5*max(uSun.y,0.));
  col=mix(col,fc,foam);alpha=mix(alpha,1.,foam);
  col*=1.-.35*exp(-(e-1.)*1.6);
  float fg=1.-exp(-pow(uFogD*dist,2.));col=mix(col,uFog,fg);alpha=mix(alpha,1.,fg);
  gl_FragColor=vec4(col,alpha);}`
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200, 300, 300).rotateX(-Math.PI / 2), wMat);
water.frustumCulled = false; scene.add(water);
function waveH(x, z, t) {
  let y = 0; const d = Math.max(0, -H(x, z)), fade = Math.min(Math.max(d / 4, .15), 1);
  for (const v of WAVES) { const k = 6.2831853 / v.w, c = Math.sqrt(9.8 / k); y += v.z * fade * Math.sin(k * (v.x * x + v.y * z - c * t)); }
  return y;
}

// ================= boat =================
function outline(s) { const p = new THREE.Shape(); p.moveTo(-.8 * s, -2.3 * s); p.lineTo(.8 * s, -2.3 * s); p.quadraticCurveTo(.98 * s, .7 * s, 0, 2.4 * s); p.quadraticCurveTo(-.98 * s, .7 * s, -.8 * s, -2.3 * s); return p; }
const orient = g => g.rotateX(-Math.PI / 2).rotateY(Math.PI);
const boat = new THREE.Group();
{
  const planks = document.createElement('canvas'); planks.width = 256; planks.height = 512; const x = planks.getContext('2d');
  for (let i = 0; i < 8; i++) { const l = 38 + Math.random() * 12; x.fillStyle = `hsl(28,42%,${l}%)`; x.fillRect(i * 32, 0, 32, 512);
    for (let k = 0; k < 14; k++) { x.strokeStyle = `rgba(60,35,15,${.08 + Math.random() * .1})`; x.beginPath(); const yy = Math.random() * 512; x.moveTo(i * 32 + 2, yy); x.bezierCurveTo(i * 32 + 10, yy + 30, i * 32 + 22, yy - 20, i * 32 + 30, yy + 15); x.stroke(); }
    x.fillStyle = 'rgba(30,18,8,.55)'; x.fillRect(i * 32, 0, 2, 512); }
  const pt = new THREE.CanvasTexture(planks); pt.colorSpace = THREE.SRGBColorSpace; pt.wrapS = pt.wrapT = THREE.RepeatWrapping; pt.repeat.set(.4, .2); pt.anisotropy = 4;
  const hullM = new THREE.MeshPhysicalMaterial({ color: 0xeef0f2, roughness: .3, clearcoat: 1, clearcoatRoughness: .08 });
  const blue = new THREE.MeshPhysicalMaterial({ color: 0x1d4f78, roughness: .35, clearcoat: .8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1f2328, roughness: .45, metalness: .5 });
  const floorM = new THREE.MeshStandardMaterial({ map: pt, roughness: .75, side: THREE.DoubleSide });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1a212b, roughness: .95 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: .7 });
  const red = new THREE.MeshPhysicalMaterial({ color: 0xb3261e, roughness: .4, clearcoat: .6 });
  const ring = (s1, s2, dep) => { const sh = outline(s1); sh.holes.push(outline(s2)); return orient(new THREE.ExtrudeGeometry(sh, { depth: dep, bevelEnabled: false, curveSegments: 18 })); };
  const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; boat.add(o); return o; };
  mesh(ring(1, .9, .75).translate(0, -.3, 0), hullM);
  mesh(ring(1.012, .95, .1).translate(0, .25, 0), blue);
  mesh(ring(1.02, .93, .06).translate(0, .45, 0), wood);
  mesh(orient(new THREE.ShapeGeometry(outline(1), 18)).translate(0, -.3, 0), hullM);
  mesh(orient(new THREE.ShapeGeometry(outline(.9), 18)).translate(0, .02, 0), floorM);
  const add = (g, m, x, y, z) => { const o = mesh(g, m); o.position.set(x, y, z); return o; };
  add(new THREE.BoxGeometry(1.3, .08, .38), wood, 0, .32, -1.45); add(new THREE.BoxGeometry(1.45, .08, .38), wood, 0, .32, .45);
  add(new THREE.BoxGeometry(.4, .62, .46), dark, 0, .62, -2.5); add(new THREE.BoxGeometry(.36, .1, .42), red, 0, .97, -2.5);
  add(new THREE.CylinderGeometry(.06, .06, .9), dark, 0, .05, -2.55);
  add(new THREE.CylinderGeometry(.035, .035, .6), dark, .15, .72, -2.05).rotation.x = Math.PI / 2.4;
  add(new THREE.BoxGeometry(.32, .34, .22), red, -.45, .2, -1.95);
  for (const s of [-1, 1]) { const oar = add(new THREE.CylinderGeometry(.03, .03, 2.4, 6), wood, s * .55, .4, .2); oar.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(.03, .16, .5), wood, s * .55, .4, 1.35); }
  add(new THREE.CapsuleGeometry(.25, .42, 4, 10), cloth, .12, .78, -1.55); add(new THREE.SphereGeometry(.19, 16, 12), cloth, .12, 1.33, -1.5);
}
scene.add(boat);

// spray
const SPN = 500, spPos = new Float32Array(SPN * 3).fill(-999), spVel = new Float32Array(SPN * 3), spLife = new Float32Array(SPN);
const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({ color: 0xeef6f5, size: .16, transparent: true, opacity: .75, depthWrite: false }));
spray.frustumCulled = false; scene.add(spray); let spI = 0;

// ================= post processing =================
const gradeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;
  float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.08);c=(c-.5)*1.04+.5;
  c*=mix(1.,.8,smoothstep(.5,1.2,length((vUv-.5)*vec2(1.3,1.))*1.4));gl_FragColor=vec4(c,1.);}`
};
let composer, bloom, builtAA = -1;
function makeComposer() {
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: S.aa ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .55, .92); composer.addPass(bloom);
  composer.addPass(new OutputPass()); composer.addPass(new ShaderPass(gradeShader));
  builtAA = S.aa;
}

// ================= apply settings =================
let builtRefr = null, builtShadow = -1;
function apply() {
  if (builtAA !== S.aa) makeComposer();
  const dpr = Math.max(.5, Math.min(devicePixelRatio, 2) * S.res);
  renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(dpr); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(resU);
  const rs = S.refl || .25; reflRT.setSize(Math.max(64, resU.x * rs | 0), Math.max(64, resU.y * rs | 0));
  const fs = S.refr || .25; refrRT.setSize(Math.max(64, resU.x * fs | 0), Math.max(64, resU.y * fs | 0));
  wMat.uniforms.uReflOn.value = S.refl ? 1 : 0;
  wMat.uniforms.uDetail.value = S.detail;
  const refr = !!S.refr;
  if (builtRefr !== refr) { if (refr) wMat.defines.REFR = ''; else delete wMat.defines.REFR; wMat.needsUpdate = true; builtRefr = refr; }
  bedTintU.value = refr ? .25 : 1;
  bloom.enabled = !!S.bloom; cloudsU.value = S.clouds ? 1 : 0;
  if (builtShadow !== S.shadow) {
    renderer.shadowMap.enabled = !!S.shadow; sunL.castShadow = !!S.shadow;
    if (sunL.shadow.map) { sunL.shadow.map.dispose(); sunL.shadow.map = null; }
    sunL.shadow.mapSize.set(S.shadow || 512, S.shadow || 512);
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    builtShadow = S.shadow;
  }
  for (const m of forest) m.count = Math.round(m.userData.full * S.trees);
  for (const b of birds) b.g.visible = S.preset !== 'low';
  $('fps').hidden = !S.fps;
  sound.vol.master = S.master; sound.vol.engine = S.engine; sound.vol.nature = S.nature; sound.setVol();
  save();
}
addEventListener('resize', apply);

// ================= settings UI =================
const pct = v => Math.round(v * 100) + '%';
const UI = [
  ['h', 'Graphics'],
  ['preset', 'Quality preset', 'seg', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]],
  ['res', 'Resolution', 'range', .5, 1, .05, pct],
  ['refl', 'Reflections', 'seg', [[0, 'Off'], [.35, 'Low'], [.7, 'High']]],
  ['refr', 'Water refraction', 'seg', [[0, 'Off'], [.5, 'Low'], [1, 'High']]],
  ['shadow', 'Shadows', 'seg', [[0, 'Off'], [1024, 'Low'], [2048, 'High']]],
  ['detail', 'Wave detail', 'range', 2, 9, 1, v => v],
  ['trees', 'Forest density', 'range', .2, 1, .05, pct],
  ['bloom', 'Sun glow', 'seg', [[0, 'Off'], [1, 'On']]],
  ['clouds', 'Clouds', 'seg', [[0, 'Off'], [1, 'On']]],
  ['aa', 'Anti-aliasing', 'seg', [[0, 'Off'], [1, 'On']]],
  ['fps', 'Show FPS', 'seg', [[0, 'Off'], [1, 'On']]],
  ['h', 'Sound'],
  ['master', 'Master volume', 'range', 0, 1, .05, pct],
  ['engine', 'Engine', 'range', 0, 1, .05, pct],
  ['nature', 'Water and nature', 'range', 0, 1, .05, pct],
];
function renderUI() {
  $('rows').innerHTML = UI.map(([k, label, type, a, b, st, fmt]) => {
    if (k === 'h') return `<h3>${label}</h3>`;
    if (type === 'seg') return `<div class="row"><span>${label}</span><div class="seg" role="group" aria-label="${label}">${a.map(([v, t]) =>
      `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${S[k] === v}">${t}</button>`).join('')}</div></div>`;
    return `<div class="row"><label for="r-${k}">${label} <b id="o-${k}">${fmt(S[k])}</b></label><input id="r-${k}" type="range" min="${a}" max="${b}" step="${st}" value="${S[k]}" data-k="${k}"></div>`;
  }).join('') + (S.preset === 'custom' ? '<p class="note">Custom settings</p>' : '');
}
function markCustom() { const p = PRESETS[S.preset]; if (p && Object.keys(p).some(k => p[k] !== S[k])) S.preset = 'custom'; }
$('rows').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const k = b.dataset.k, v = k === 'preset' ? b.dataset.v : +b.dataset.v;
  if (k === 'preset') Object.assign(S, PRESETS[v], { preset: v }); else { S[k] = v; markCustom(); }
  apply(); renderUI();
});
$('rows').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return; S[k] = +e.target.value;
  const row = UI.find(r => r[0] === k); $('o-' + k).textContent = row[6](S[k]);
  if (!['master', 'engine', 'nature'].includes(k)) markCustom();
  apply();
});
$('rows').addEventListener('change', renderUI);
$('set').onclick = () => { renderUI(); $('panel').hidden = false; };
$('close').onclick = () => { $('panel').hidden = true; };
const fsBtn = $('full');
if (!document.documentElement.requestFullscreen || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) fsBtn.hidden = true;
fsBtn.onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); };

// ================= input =================
const sound = new Sound();
const st = { x: 0, z: 60, hd: Math.PI, vx: 0, vz: 0, y: 0, pitch: 0, roll: 0, camYaw: 0, thr: 0, steer: 0 };
for (let r = 0; r < 200 && H(st.x, st.z) > -3; r += 4) st.z = 60 - r;
const keys = {}; addEventListener('keydown', e => { keys[e.code] = 1; }); addEventListener('keyup', e => { keys[e.code] = 0; });
const stick = $('stick'), knob = $('knob'); let joy = null, lookP = null; const tj = { x: 0, y: 0 };
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && e.clientX < innerWidth * .5 && !joy) {
    joy = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px';
  } else if (!lookP) lookP = { id: e.pointerId, x: e.clientX };
});
cv.addEventListener('pointermove', e => {
  if (joy && e.pointerId === joy.id) {
    let dx = e.clientX - joy.x, dy = e.clientY - joy.y; const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; }
    tj.x = dx / 50; tj.y = -dy / 50; knob.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (lookP && e.pointerId === lookP.id) { st.camYaw -= (e.clientX - lookP.x) * .006; lookP.x = e.clientX; }
});
const up = e => { if (joy && e.pointerId === joy.id) { joy = null; tj.x = tj.y = 0; stick.style.display = 'none'; knob.style.transform = ''; } if (lookP && e.pointerId === lookP.id) lookP = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
document.addEventListener('visibilitychange', () => { document.hidden ? sound.suspend() : sound.resume(); });

// ================= simulation step =================
const clock = new THREE.Clock(); let acc = 0;
const v3 = new THREE.Vector3(), camT = new THREE.Vector3(), look3 = new THREE.Vector3();
function step(dt, t) {
  const kT = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? .5 : 0), kS = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const thr = Math.max(-.5, Math.min(1, kT + tj.y)), steer = Math.max(-1, Math.min(1, kS + tj.x)), boost = keys.ShiftLeft || keys.ShiftRight ? 1.45 : 1;
  st.thr += (thr - st.thr) * Math.min(1, dt * 3); st.steer += (steer - st.steer) * Math.min(1, dt * 5);
  const fx = Math.sin(st.hd), fz = Math.cos(st.hd);
  st.vx += fx * st.thr * 7 * boost * dt; st.vz += fz * st.thr * 7 * boost * dt;
  let vf = st.vx * fx + st.vz * fz, vs = st.vx * fz - st.vz * fx; vf *= Math.exp(-.45 * dt); vs *= Math.exp(-2.6 * dt);
  st.vx = fx * vf + fz * vs; st.vz = fz * vf - fx * vs;
  st.hd -= st.steer * 1.35 * Math.min(Math.max(Math.abs(vf) / 6, .3), 1) * Math.sign(vf || 1) * dt;
  st.x += st.vx * dt; st.z += st.vz * dt;
  const nfx = Math.sin(st.hd), nfz = Math.cos(st.hd);
  for (const [a, b] of [[2.6, 0], [-2.4, 0], [.8, 1], [.8, -1], [-1.2, 1], [-1.2, -1]]) {
    const px = st.x + nfx * a + nfz * b, pz = st.z + nfz * a - nfx * b, h = H(px, pz), lim = -.75;
    if (h > lim) {
      let gx = H(px + .6, pz) - H(px - .6, pz), gz = H(px, pz + .6) - H(px, pz - .6); const gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
      const push = Math.min((h - lim) * .6 + .03, .6); st.x -= gx * push; st.z -= gz * push;
      const vn = st.vx * gx + st.vz * gz; if (vn > 0) { st.vx -= gx * vn * 1.4; st.vz -= gz * vn * 1.4; st.vx *= .85; st.vz *= .85; }
    }
  }
  const Rr = Math.hypot(st.x, st.z), RM = SS / 2 - 20; if (Rr > RM) { st.x *= RM / Rr; st.z *= RM / Rr; }
  const hb = waveH(st.x + nfx * 2, st.z + nfz * 2, t), hs = waveH(st.x - nfx * 2, st.z - nfz * 2, t),
    hp = waveH(st.x + nfz * .8, st.z - nfx * .8, t), hq = waveH(st.x - nfz * .8, st.z + nfx * .8, t);
  const sp = Math.hypot(st.vx, st.vz);
  const ty = (hb + hs + hp + hq) / 4 + .02 + Math.min(sp / 14, 1) * .08,
    tp = -Math.atan((hb - hs) / 4) - Math.min(Math.max(vf, 0) / 14, 1) * .07,
    tr = -Math.atan((hp - hq) / 1.6) + st.steer * .1 * Math.min(sp / 10, 1);
  const k = Math.min(1, dt * 4); st.y += (ty - st.y) * k; st.pitch += (tp - st.pitch) * k; st.roll += (tr - st.roll) * k;
  boat.position.set(st.x, st.y, st.z); boat.rotation.set(st.pitch, st.hd, st.roll, 'YXZ');
  boatU.set(st.x, st.z, nfx, nfz);
  // spray
  if (sp > 4) {
    const n = Math.min(6, (sp - 4) * .6) | 0;
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1, j = spI; spI = (spI + 1) % SPN;
      spPos[j * 3] = st.x + nfx * 1.3 + nfz * .75 * s; spPos[j * 3 + 1] = st.y; spPos[j * 3 + 2] = st.z + nfz * 1.3 - nfx * .75 * s;
      const out = 1.5 + sp * .12 + Math.random();
      spVel[j * 3] = nfz * s * out + st.vx * .5; spVel[j * 3 + 1] = 1.2 + Math.random() * 1.8; spVel[j * 3 + 2] = -nfx * s * out + st.vz * .5; spLife[j] = .6 + Math.random() * .5;
    }
  }
  for (let i = 0; i < SPN; i++) {
    if (spLife[i] <= 0) continue; spLife[i] -= dt; spVel[i * 3 + 1] -= 9.8 * dt;
    spPos[i * 3] += spVel[i * 3] * dt; spPos[i * 3 + 1] += spVel[i * 3 + 1] * dt; spPos[i * 3 + 2] += spVel[i * 3 + 2] * dt;
    if (spLife[i] <= 0 || spPos[i * 3 + 1] < -.3) { spPos[i * 3 + 1] = -999; spLife[i] = 0; }
  }
  spGeo.attributes.position.needsUpdate = true;
  // birds
  for (const b of birds) {
    const a = t * b.sp + b.ph, glide = Math.sin(t * .7 + b.ph * 3) > .3;
    b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(a * 2) * 2, b.cz + Math.sin(a) * b.r);
    b.g.rotation.set(0, -a, glide ? .25 : .15);
    const fl = glide ? .08 : Math.sin(t * 9 + b.ph * 4) * .7; b.wr.rotation.z = fl; b.wl.rotation.z = -fl;
  }
  // camera
  if (!lookP && Math.abs(st.thr) > .1) st.camYaw *= Math.exp(-1.2 * dt);
  const cy = st.hd + st.camYaw;
  camT.set(st.x - Math.sin(cy) * 11, st.y + 4 + Math.min(sp / 14, 1) * .6, st.z - Math.cos(cy) * 11);
  camT.y = Math.max(camT.y, H(camT.x, camT.z) + 2);
  camera.position.lerp(camT, 1 - Math.exp(-3.2 * dt));
  look3.set(st.x + nfx * 4, st.y + 1.1, st.z + nfz * 4); camera.lookAt(look3);
  // shadow box follows the boat
  sunL.position.set(st.x + SUN.x * 200, SUN.y * 200, st.z + SUN.z * 200); sunL.target.position.set(st.x, 0, st.z);
  $('kn').textContent = Math.round(sp * 1.944);
  sound.update(sp, st.thr, Math.abs(st.pitch) * 8);
  return sp;
}

// ================= frame =================
let fpsN = 0, fpsT = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime; timeU.value = t;
  const sp = step(dt, t);
  acc += dt; let n = 0;
  while (acc > 1 / 60 && n < 3) {
    acc -= 1 / 60; n++;
    simMat.uniforms.uPrev.value = simA.texture; simMat.uniforms.uBoat.value.copy(boatU); simMat.uniforms.uSpeed.value = sp;
    renderer.setRenderTarget(simB); renderer.render(simScene, simCam); const tmp = simA; simA = simB; simB = tmp;
  }
  wMat.uniforms.uSim.value = simA.texture;
  renderer.shadowMap.needsUpdate = true;
  water.visible = false; spray.visible = false;
  if (S.refl) {
    mirrorCam.fov = camera.fov; mirrorCam.aspect = camera.aspect; mirrorCam.near = camera.near; mirrorCam.far = camera.far; mirrorCam.updateProjectionMatrix();
    camera.getWorldDirection(v3); mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    mirrorCam.lookAt(camera.position.x + v3.x, -(camera.position.y + v3.y), camera.position.z + v3.z); mirrorCam.updateMatrixWorld();
    mirrorVP.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
    renderer.clippingPlanes = clip; renderer.setRenderTarget(reflRT); renderer.render(scene, mirrorCam); renderer.clippingPlanes = [];
  }
  if (S.refr) { renderer.setRenderTarget(refrRT); renderer.render(scene, camera); }
  renderer.setRenderTarget(null); water.visible = true; spray.visible = true;
  composer.render();
  fpsN++; fpsT += dt; if (fpsT > .5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' fps'; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}

apply();
camera.position.set(st.x, 8, st.z + 14);
requestAnimationFrame(frame);

// ================= start + install =================
const go = $('go'); go.disabled = false; go.textContent = 'Start the boat';
go.onclick = () => {
  $('start').remove(); sound.start(); apply();
  $('hint').textContent = touch ? 'Left side: drive · right side: look' : 'WASD to drive · Shift boost · drag to look';
};
let deferred = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('inst').hidden = false; });
$('inst').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $('inst').hidden = true; };
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('./sw.js').catch(() => {});
