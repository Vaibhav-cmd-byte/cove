import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sound } from './audio.js';
import { hash, noise, fbm, sstep, ISLANDS, H, H0, Hraw, trailAt, siteClear, SITE, roadNear, roadAt, ROAD, FALLS, topH, inTunnel } from './world/terrain-height.js';
import { SPECIES } from './data/species.js';
import { events } from './core/events.js';
import { save } from './core/save.js';
import { modes } from './core/modes.js';
import { contextButton } from './ui/context-button.js';
import { createAvatar } from './player/avatar.js';
import { createWalking } from './modes/walking.js';
import { createDocks } from './activities/dock.js';
import { createHomeCamp } from './activities/home-camp.js';
import { createSitting } from './modes/sitting.js';
import { createSwimming } from './modes/swimming.js';
import { createDivingView, CFG as DIVE, DU, DIVE_GLSL } from './world/diving-view.js';
import { createDiveGarden } from './world/dive-garden.js';
import { createSwimArms } from './player/swim-arms.js';
import { createCampfire } from './activities/campfire.js';
import { createFirewood } from './activities/firewood.js';
import { createBrew } from './activities/brew.js';
import { createFishing } from './activities/fishing.js';
import { createCooking } from './activities/cooking.js';
import { save as store } from './core/save.js';
import { createYoga } from './activities/yoga.js';
import { TIERS, guessTier, timeFrames, createPacer } from './core/device.js';
import { ABOVE, aboveWater, tileGrid, tileLOD, lakeSheet, bakeJoints, splitInstances, createDynRes } from './core/perf.js';
import { createWaterfall } from './world/waterfall.js';
import { createMap } from './ui/map.js';
import { createRoad } from './world/road.js';
import { createDriving } from './modes/driving.js';
import { createRadio } from './activities/radio.js';
import { createUnderwater, CAUSTICS, UNDER } from './world/underwater.js';
import { createHiddenFalls, VALLEY } from './world/hidden-falls.js';
import { createTrainValley } from './world/train-valley.js';

const $ = id => document.getElementById(id);

// ================= settings =================
// lod: how rich the world's shapes are (0 to 3), separate from the picture settings. px: most pixels drawn, in millions, so big screens stay smooth
const PRESETS = {
  lite:   { res: .5,  refl: 0,   refr: 0,  shadow: 0,    detail: 2, trees: .2,  bloom: 0, clouds: 0, aa: 0, lod: 0 },
  low:    { res: .55, refl: 0,   refr: 0,  shadow: 0,    detail: 3, trees: .3,  bloom: 0, clouds: 0, aa: 0, lod: 1 },
  medium: { res: .75, refl: .35, refr: .5, shadow: 0,    detail: 5, trees: .6,  bloom: 1, clouds: 1, aa: 0, lod: 1 },
  high:   { res: .85, refl: .7,  refr: 1, shadow: 1024, detail: 7, trees: 1,   bloom: 1, clouds: 1, aa: 1, lod: 2 },
  ultra:  { res: 1,   refl: .7,  refr: 1,  shadow: 2048, detail: 9, trees: 1,   bloom: 1, clouds: 1, aa: 1, lod: 3 },
};
const PIXELS = { lite: .45, low: .75, medium: 1.3, high: 2.6, ultra: 5.2 };
// per world-detail level: where the ground gets simpler, how far trees keep their full crowns, how finely the lake is cut
const LOD = [{ near: 30, far: 130, leaf: 0, sheet: 72 }, { near: 70, far: 220, leaf: 0, sheet: 104 }, { near: 130, far: 340, leaf: 110, sheet: 152 }, { near: 240, far: 560, leaf: 260, sheet: 208 }];
const light = () => S.preset === 'low' || S.preset === 'lite';
const touch = matchMedia('(pointer:coarse)').matches;
const S = Object.assign({ map: 1, mapq: (navigator.deviceMemory || 8) < 4 ? 2160 : 3840, preset: touch ? 'medium' : 'high', fps: 0, master: .8, engine: .15, nature: .8, music: .35, mood: 'golden', cruise: 0, motor: 1, v: 3, view: 'chase', helmThr: 1, cycle: 1, mist: 1, rain: 1, camp: 1, deer: 1, autoq: 1, dyn: 1, cine: 1, autohide: 1, cap: touch ? 60 : 0, manual: 0 }, PRESETS[touch ? 'medium' : 'high']);
let saved = null; try { saved = JSON.parse(localStorage.getItem('cove.settings') || 'null'); Object.assign(S, saved || {}); } catch (e) {}
if (PRESETS[S.preset] && !(saved && 'lod' in saved)) S.lod = PRESETS[S.preset].lod;
if (!(S.v >= 3)) { S.engine = .15; S.motor = 1; S.v = 3; }
const saveSettings = () => { try { localStorage.setItem('cove.settings', JSON.stringify(S)); } catch (e) {} };

// ================= renderer / scene =================
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .85;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
document.body.prepend(renderer.domElement);
let firstRun = false; try { firstRun = !saved && !localStorage.getItem('cove.tier'); } catch (e) {}
const device = guessTier(renderer.getContext(), touch);
if (firstRun && S.autoq) Object.assign(S, PRESETS[device.tier], { preset: device.tier });
// the phone took the graphics memory back (too many apps, or too much detail): come back one step lighter instead of a black screen
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); const i = TIERS.indexOf(S.preset); if (i > 0 && !document.hidden) { Object.assign(S, PRESETS[TIERS[i - 1]], { preset: TIERS[i - 1] }); saveSettings(); } });
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .3, 6000); camera.layers.enable(ABOVE);
const HOR = new THREE.Color(.60, .68, .72), ZEN = new THREE.Color(.20, .36, .58), SUNC = new THREE.Color(1, .9, .74);
const SUN = new THREE.Vector3(.32, .27, -.9).normalize();
scene.fog = new THREE.FogExp2(HOR.clone(), .0023);
const winU = { value: 0 }, fireLU = { value: new THREE.Vector4(0, 0, 0, 0) }, lanLU = { value: new THREE.Vector4(0, 0, 0, 0) };
const timeU = { value: 0 }, cloudsU = { value: 1 }, bedTintU = { value: 1 }, nightU = { value: 0 }, bioU = { value: 0 }, rainU = { value: 0 }, mistU = { value: 0 }, fillU = { value: .4 };

const GLSL_NOISE = `
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
`;

// ---- sky with drifting clouds ----
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uHor: { value: HOR }, uZen: { value: ZEN }, uSun: { value: SUN }, uSunCol: { value: SUNC }, uTime: timeU, uClouds: cloudsU, uNight: nightU, uRain: rainU },
  vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `uniform vec3 uHor,uZen,uSun,uSunCol;uniform float uTime,uClouds,uNight,uRain;varying vec3 vW;${GLSL_NOISE}
  float hs3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
  float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.07+vec2(13.1,7.7);a*=.5;}return s;}
  void main(){vec3 d=normalize(vW-cameraPosition);float y=d.y;
  vec3 c=mix(uHor,uZen,pow(clamp(y,0.,1.),.5));c=mix(c,uHor*.8,smoothstep(0.,-.25,y));
  float mu=max(dot(d,uSun),0.);c+=uSunCol*(pow(mu,6.)*.22+pow(mu,48.)*.55);
  float cov=0.;
  if(uClouds>.5&&y>0.){vec2 cp=d.xz/(y+.12)*.9+vec2(uTime*.006,uTime*.002);float cl=fb(cp);
   cov=smoothstep(.48-uRain*.4,.8-uRain*.25,cl)*smoothstep(0.,.14,y);float sh=smoothstep(.5,.9,fb(cp+vec2(.12,.08)));
   vec3 cc=mix(vec3(1.02,1.0,.98),vec3(.52,.58,.65),sh*.85)+uSunCol*pow(mu,8.)*.7*(1.-uRain);cc=mix(cc,vec3(.42,.45,.5),uRain*.6);
   c=mix(c,cc*.85*mix(vec3(1.),uHor*1.25,.55)*mix(1.,.1,uNight),cov*.92);}
  if(uNight>.01&&y>0.){vec3 q=d*420.;vec3 cell=floor(q);float h=hs3(cell);vec3 off=vec3(hs3(cell+1.7),hs3(cell+5.3),hs3(cell+9.1))*.6+.2;
   float star=step(.985,h)*smoothstep(.22,0.,length(fract(q)-off))*smoothstep(0.,.12,y);
   float tw=.6+.4*sin(uTime*(1.5+h*4.)+h*60.);vec3 bn=normalize(vec3(.35,.62,.7));float band=exp(-pow(dot(d,bn)*4.5,2.));
   float mw=band*(.35+.65*fb(d.xz/(y+.35)*2.5+3.))*smoothstep(0.,.3,y);
   c+=uNight*(1.-cov)*(vec3(1.,.95,.88)*star*tw*(1.2+(h-.985)*120.)+vec3(.30,.33,.55)*mw*.22);}
  c+=mix(uSunCol*30.,vec3(5.,5.2,5.6),uNight)*smoothstep(mix(.9993,.99955,uNight),mix(.9997,.9998,uNight),mu)*(1.-cov);
  c+=uNight*vec3(.25,.3,.45)*pow(mu,180.)*1.5;
  gl_FragColor=vec4(c,1.);}`
});
const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), skyMat); scene.add(skyMesh);
const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, builtMood = null;
const sunL = new THREE.DirectionalLight(SUNC, 2.3); scene.add(sunL, sunL.target);
sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .4;
{ const c = sunL.shadow.camera; c.left = c.bottom = -60; c.right = c.top = 60; c.near = 1; c.far = 400; }
const hemi = new THREE.HemisphereLight(0x9fb4c4, 0x3a4128, .35); scene.add(hemi);

// ---- moods: the light, haze and how calm the water is ----
const MOODS = {
  sunrise: { sun: [-.5, .08, -.86], sunc: [1, .62, .52], hor: [.80, .62, .66], zen: [.30, .38, .62], li: 1.7, hemi: .32, exp: 1.0, calm: .3, fog: .0032, glow: .45, night: 0, bio: 0, lan: 0, mcol: [1, .88, .8], msz: .22, mist: 1, grade: [.022, .010, .020, 1.03, .985, .975, 1.03] },
  golden: { sun: [.55, .13, -.82], sunc: [1, .66, .40], hor: [.80, .62, .52], zen: [.24, .32, .52], li: 2.0, hemi: .3, exp: .95, calm: .6, fog: .0026, glow: .6, night: 0, bio: 0, lan: 0, mcol: [1, .85, .63], msz: .24, mist: 0.4, grade: [.016, .008, 0, 1.05, .99, .9, 1.08] },
  dusk:   { sun: [.6, .035, -.8], sunc: [1, .45, .28], hor: [.55, .38, .42], zen: [.10, .12, .26], li: 1.1, hemi: .25, exp: 1.1, calm: .45, fog: .0028, glow: 1, night: .2, bio: .2, lan: 2, mcol: [1, .8, .6], msz: .26, mist: 0.7, grade: [.01, 0, .03, .97, .95, 1.06, 1.05] },
  day:    { sun: [.32, .27, -.9], sunc: [1, .9, .74], hor: [.60, .68, .72], zen: [.20, .36, .58], li: 2.3, hemi: .35, exp: .85, calm: 1, fog: .0023, glow: .25, night: 0, bio: 0, lan: 0, mcol: [1, .85, .63], msz: .24, mist: 0, grade: [0, 0, .004, 1, 1, 1, 1.06] },
  night:  { sun: [-.35, .42, -.84], sunc: [.32, .40, .58], hor: [.035, .045, .075], zen: [.004, .008, .026], li: .55, hemi: .06, exp: 1.35, calm: .5, fog: .002, glow: .95, night: 1, bio: 1, lan: 7, mcol: [.7, 1, .35], msz: .4, mist: 0.35, grade: [0, .006, .02, .95, 1, 1.08, .95] },
};
let curP = null, moodTr = null, phaseT = performance.now(), moodDur = 6;
const lerpP = (a, b, e) => { const o = {}; for (const k in b) o[k] = Array.isArray(b[k]) ? b[k].map((v, i) => a[k][i] + (v - a[k][i]) * e) : a[k] + (b[k] - a[k]) * e; return o; };
function regenEnv() { if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene, 0, .1, 200); scene.environment = envRT.texture; }
function applyP(P) {
  curP = P;
  SUN.set(...P.sun).normalize(); SUNC.setRGB(...P.sunc); HOR.setRGB(...P.hor); ZEN.setRGB(...P.zen);
  scene.fog.color.copy(HOR); scene.fog.density = P.fog; wMat.uniforms.uFogD.value = P.fog;
  sunL.color.copy(SUNC); sunL.intensity = P.li; hemi.intensity = P.hemi; renderer.toneMappingExposure = P.exp;
  WAVES.forEach((w, i) => { w.z = BASEA[i] * P.calm; });
  motes.material.opacity = P.glow; motes.material.color.setRGB(...P.mcol); motes.material.size = P.msz;
  nightU.value = P.night; bioU.value = P.bio; fillU.value = .17 + P.night * .45;
  winU.value = Math.min(1.6, P.lan * .22 + P.night * .5);
  lantern.light.intensity = P.lan; lantern.glass.material.emissiveIntensity = .2 + P.lan * .6;
  lotusMat.emissive.setRGB(.25 + P.night * .6, .06 + P.night * .1, .12 + P.night * .3);
  if (bloom) bloom.strength = .3 + P.night * .15;
  sound.night = P.night;
  if (gradePass) { const u = gradePass.uniforms; u.uLift.value.set(P.grade[0], P.grade[1], P.grade[2]); u.uGain.value.set(P.grade[3], P.grade[4], P.grade[5]); u.uSat.value = P.grade[6]; }
}
function setMood(m, instant, dur = 6) {
  const to = MOODS[m] || MOODS.golden;
  if (instant || !curP) { applyP(lerpP(to, to, 1)); regenEnv(); moodTr = null; }
  else moodTr = { from: curP, to, t0: performance.now(), dur, env: 0 };
  phaseT = performance.now();
  builtMood = m;
  events.emit('mood', m);
}
function moodStep(dt) {
  if (!moodTr) return;
  const k = Math.min(1, (performance.now() - moodTr.t0) / 1000 / moodTr.dur), e = k * k * (3 - 2 * k); moodTr.t = k;
  applyP(lerpP(moodTr.from, moodTr.to, e));
  if (k === 1) regenEnv();
  if (k === 1) moodTr = null;
}

// ================= terrain =================
const tg = new THREE.PlaneGeometry(1600, 1600, 320, 320); tg.rotateX(-Math.PI / 2);
let bedAt;   // the ground exactly as it is drawn (cheaper than H, and nothing floats or sinks)
{
  const p = tg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i), p.getZ(i)));
  tg.computeVertexNormals();
  const hs = new Float32Array(p.count); for (let i = 0; i < p.count; i++) hs[i] = p.getY(i);
  bedAt = (x, z) => {
    const gx = Math.min(Math.max((x + 800) / 5, 0), 319.99), gz = Math.min(Math.max((z + 800) / 5, 0), 319.99), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, q = iz * 321 + ix;
    const a = hs[q], d = hs[q + 1], b = hs[q + 321], c = hs[q + 322];
    return fx + fz < 1 ? a + (d - a) * fx + (b - a) * fz : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  };
  const n = tg.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color(), t = new THREE.Color();
  const bed = new THREE.Color(.47, .43, .30), deepC = new THREE.Color(.30, .33, .33), sand = new THREE.Color(.55, .47, .30), wet = new THREE.Color(.30, .27, .18),
    g1 = new THREE.Color(.10, .18, .05), g2 = new THREE.Color(.19, .25, .08), rock = new THREE.Color(.26, .25, .22), rock2 = new THREE.Color(.42, .40, .36), dirt = new THREE.Color(.20, .155, .095);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = n.getY(i), v = fbm(x * .02, z * .02, 3) * .5 + .5;
    if (y < -.2) c.copy(wet).lerp(bed, sstep(-.2, -1.6, y)).lerp(deepC, Math.max(sstep(-11, -17, y), sstep(.93, .74, ny)));
    else if (y < 1.5) c.copy(wet).lerp(sand, sstep(-.1, .9, y));
    else { c.copy(g1).lerp(g2, v); t.copy(rock).lerp(rock2, sstep(60, 120, y) * .7 + v * .3); c.lerp(t, Math.max(sstep(.86, .62, ny), sstep(85, 120, y))); }
    if (y > .6 && Math.abs(x - 176) < 60 && Math.abs(z + 140) < 60) c.lerp(dirt, .75 * sstep(4.2, 1.2, trailAt(x, z).d));   // the trodden trail to the glen
    { const rn = roadNear(x, z); if (Math.abs(rn.d) < 12 && inTunnel(rn.a, .01)) c.setRGB(.05, .042, .03); }   // bare ground inside the road tunnel
    col.set([c.r, c.g, c.b], i * 3);
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
}
const tMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 });
tMat.onBeforeCompile = s => {
  s.uniforms.uTime = timeU; s.uniforms.uBedTint = bedTintU; s.uniforms.uNight = nightU; s.uniforms.uFill = fillU; Object.assign(s.uniforms, DU);
  s.vertexShader = 'varying vec3 vW;varying float vNy;\n' + s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vNy=normal.y;');
  s.fragmentShader = `varying vec3 vW;varying float vNy;uniform float uTime,uBedTint,uNight,uFill;${GLSL_NOISE}
${CAUSTICS}
${DIVE_GLSL}
// the bed up close, with your eyes under water: rippled sand, rounded pebbles in fields, a little green on top
vec3 diveBed(vec3 w,vec3 n,vec3 base){
 float dist=length(w-cameraPosition),near=1.-smoothstep(10.,20.,dist),g1=vn(w.xz*.9),g2=vn(w.xz*4.),g3=vn(w.xz*13.),g4=vn(w.xz*41.);
 vec3 a=base*vec3(1.12,1.,.86)*(.62+.34*g1+.22*g2+.20*g3*near);float rock=smoothstep(.85,.62,n.y),ph=w.x*5.+w.z*12.+5.*vn(w.xz*1.4)+2.*g2,rip=sin(ph)*near*(1.-rock);
 a*=1.+.10*rip;vec3 b=vec3(5.,0.,12.)*cos(ph)*.016*near*(1.-rock)+vec3(g4-.5,0.,vn(w.xz*41.+19.)-.5)*.22*near+vec3(g2-.5,0.,vn(w.xz*4.+11.)-.5)*.30;
 float field=smoothstep(.46,.66,vn(w.xz*.33+3.)*.65+vn(w.xz*1.3+7.)*.35)*near*(1.-rock);float ao=1.;
 if(field>.01)for(int l=0;l<2;l++){float sc=l==0?4.2:9.5;vec2 q=w.xz*sc+float(l)*5.3,ci=floor(q),cf=fract(q);float f1=9.;vec2 id=ci,off=vec2(0.);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 g=vec2(float(i),float(j)),h=vec2(hs(ci+g),hs(ci+g+37.)),r=g+h*.8+.1-cf;r*=vec2(.85+.4*h.x,.85+.4*h.y);float dd=length(r);if(dd<f1){f1=dd;id=ci+g;off=r;}}
  float h=hs(id+7.),R=.30+.22*hs(id+3.),on=step(l==0?.45:.25,hs(id+19.))*field,in1=smoothstep(R,R-.07,f1)*on;
  ao*=1.-.45*on*smoothstep(R+.16,R,f1)*(1.-in1);vec3 pc=mix(vec3(.17,.155,.12),vec3(.46,.41,.31),h*h)*(.75+.5*g3);a=mix(a,pc,in1);b=mix(b,vec3(-off.x,0.,-off.y)/R*1.15,in1);}
 a=mix(a,vec3(.095,.135,.035)*(.7+.6*g3),smoothstep(.50,.74,vn(w.xz*.55+9.)*.6+g2*.4)*.55);
 return diveLight(w,normalize(n+b),a,0.,ao,.03);}
` + s.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
  float dfade=exp(-length(vW-cameraPosition)*.006);
  float n1=vn(vW.xz*.35),n2=vn(vW.xz*2.3),n3=vn(vW.xz*9.);
  diffuseColor.rgb*=.82+.25*n1+dfade*(.18*n2+.12*n3-.15);
  float rk=smoothstep(.85,.62,vNy);
  diffuseColor.rgb*=1.-rk*(.12+.12*sin(vW.y*1.6+n1*5.));
  if(vW.y<-.5&&uDive<.5){float near=1.-smoothstep(45.,85.,length(vW-cameraPosition));
   float rip=sin(vW.x*2.1+vW.z*1.2+n1*9.+n2*1.5);diffuseColor.rgb*=1.+.07*rip*near*(1.-rk);
   float field=smoothstep(.48,.72,vn(vW.xz*.07+3.))*smoothstep(-.5,-1.5,vW.y)*near*(1.-rk);
   if(field>.01){vec2 q=vW.xz*2.9+n2*.35,ci=floor(q),cf=fract(q);float f1=9.,f2=9.;vec2 id=ci;
    for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 g=vec2(float(a),float(b));vec2 h=vec2(hs(ci+g),hs(ci+g+37.));float dd=length(g+h*.8+.1-cf);if(dd<f1){f2=f1;f1=dd;id=ci+g;}else if(dd<f2)f2=dd;}
    float pb=hs(id+7.),st=smoothstep(.04,.22,f2-f1)*step(.42,hs(id+19.));vec3 pc=mix(vec3(.17,.17,.16),vec3(.46,.42,.34),pb*pb)*(1.15-f1*.6);
    diffuseColor.rgb=mix(diffuseColor.rgb*(1.-field*.18),pc,field*st*.8);}}
  float wetK=smoothstep(.9,.15,vW.y)*smoothstep(-.8,-.2,vW.y);
  diffuseColor.rgb*=1.-.35*wetK;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor*=1.-.62*wetK;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if(vW.y<0.&&uDive<.5){float dep=-vW.y;totalEmissiveRadiance+=bedLight(vW,diffuseColor.rgb,uTime,uNight,uFill);
  vec3 tn=mix(vec3(1.),vec3(.30,.74,.90),smoothstep(0.,6.,dep)*uBedTint);diffuseColor.rgb*=tn;totalEmissiveRadiance*=tn;}`)
    .replace('#include <opaque_fragment>', 'if(uDive>.5&&vW.y<.3)outgoingLight=diveBed(vW,normalize((vec4(normal,0.)*viewMatrix).xyz),vColor.rgb);\n#include <opaque_fragment>');
};
const terrain = tileGrid(tg, tMat, 320, 8); scene.add(terrain);

// ================= trees, rocks =================
const treeSpots = [];
const obst = [];   // trunks and boulders you can't walk through: {x, z, r, m: mesh, i: instance}
const forest = [], woodM = {}, leafLOD = { parts: [] };   // broadleaf crowns: a lighter shape on low and medium
{
  const pineG = mergeGeometries([new THREE.ConeGeometry(2.6, 5, 8).translate(0, 3.6, 0), new THREE.ConeGeometry(2, 4.4, 8).translate(0, 6.2, 0), new THREE.ConeGeometry(1.3, 3.6, 8).translate(0, 8.6, 0)]);
  const blob = (r, x, y, z, det = 1) => { const g = new THREE.IcosahedronGeometry(r, det); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + .22 * (hash(Math.round(p.getX(i) * 90) * 7 + (r * 10 | 0), Math.round(p.getY(i) * 90) * 31 + Math.round(p.getZ(i) * 90)) - .5);   // [roads] corners shared by neighbours move together, so crowns have no cracks up close
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .9, p.getZ(i) * k); }
    return g.translate(x, y, z); };
  const leafG = mergeGeometries([blob(2.6, 0, 5.2, 0), blob(2, 1.6, 4.3, .6), blob(1.9, -1.3, 4.6, -.8), blob(1.7, .2, 6.9, .3)]); leafG.computeVertexNormals();
  const leafG0 = mergeGeometries([blob(2.7, 0, 5.2, 0, 0), blob(2.1, 1.6, 4.3, .6, 0), blob(2, -1.3, 4.6, -.8, 0), blob(1.8, .2, 6.9, .3, 0)]); leafG0.computeVertexNormals();
  leafLOD.full = leafG; leafLOD.lite = leafG0;
  const trunkG = new THREE.CylinderGeometry(.22, .38, 4.6, 6, 1, true).translate(0, 2.1, 0);   // no end caps: they're always hidden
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
  const barkM = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: .95 }); woodM.leaf = leafM; woodM.bark = barkM;
  const N = 3400;
  const P = new THREE.InstancedMesh(pineG, leafM, N), PT = new THREE.InstancedMesh(trunkG, barkM, N);
  const B = new THREE.InstancedMesh(leafG, leafM, N), BT = new THREE.InstancedMesh(trunkG, barkM, N);
  let np = 0, nb = 0; const o = new THREE.Object3D(), c = new THREE.Color();
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // [roads] how far a spot is from anything a car needs: the road, and the car park behind home camp
  const offRoad = (x, z) => { const n = roadNear(x, z); if (inTunnel(n.a)) return 99; const a = Math.abs(Math.atan2(Math.sin(n.a - ROAD.park.a), Math.cos(n.a - ROAD.park.a))) * 250; return Math.min(Math.abs(n.d) - 8.4, n.d < 0 && n.d > -60 ? Math.max(a - 17, -n.d - 18.5) : 99); };
  const inGorge = (x, z) => { const n = roadNear(x, z), u = Math.abs(Math.atan2(Math.sin(n.a - FALLS.a), Math.cos(n.a - FALLS.a))) * Math.hypot(x, z); return n.d > 0 ? n.d < 47 && u < (n.d > 30 ? 5 : 16) : n.d > -50 && u < 3.4; };
  const underRidge = (x, z) => { const n = roadNear(x, z); return Math.abs(n.d) < 6 && inTunnel(n.a); };   // trees on top of the tunnel don't block the cars in it
  let gone = false; const tryAt = (x, z) => {
    const h = H0(x, z); if (h < 1.7 || h > 100) return;   // decided on the untouched hills, so trees elsewhere stay exactly where they always were
    const gx = H0(x + 1, z) - H0(x - 1, z), gz = H0(x, z + 1) - H0(x, z - 1); if (Math.hypot(gx, gz) * .5 > .65) return;
    if (fbm(x * .012, z * .012, 2) < -.25) return;
    const s = (.7 + rnd() * .7) * ((gone = siteClear(x, z) || offRoad(x, z) < 0 || inGorge(x, z)) ? .0001 : 1); o.position.set(x, topH(x, z) - .4, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.set(s, s * (.85 + rnd() * .5), s); o.updateMatrix();
    if (rnd() < .5 && np < N) { if (!gone && !underRidge(x, z)) obst.push({ x, z, r: .3 * s + .15, m: PT, i: np }); P.setMatrixAt(np, o.matrix); PT.setMatrixAt(np, o.matrix); c.setRGB(.05 + rnd() * .05, .12 + rnd() * .07, .06 + rnd() * .03); P.setColorAt(np++, c); }
    else if (nb < N) { if (!gone && !underRidge(x, z)) obst.push({ x, z, r: .3 * s + .15, m: BT, i: nb }); B.setMatrixAt(nb, o.matrix); BT.setMatrixAt(nb, o.matrix); c.setRGB(.09 + rnd() * .08, .17 + rnd() * .1, .04 + rnd() * .03); B.setColorAt(nb++, c); }
  };
  for (const [cx, cz, r] of ISLANDS) for (let i = 0; i < 260; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r; tryAt(cx + Math.cos(a) * d, cz + Math.sin(a) * d); }
  for (let i = 0; i < 16000 && np + nb < 4790; i++) tryAt((rnd() - .5) * 1150, (rnd() - .5) * 1150);
  // [roads] the road runs through deeper wood: extra trees on both sides, in thick stretches with open views between them
  const seed0 = seed; for (let i = 0; i < 5200 && np < N - 2 && nb < N - 2; i++) { const a = rnd() * 6.2832, e = rnd() < .62 ? 1 : -1, d = 8.6 + (e > 0 ? 44 : 15) * rnd() ** 1.4; if (fbm(Math.cos(a) * 4 + 3, Math.sin(a) * 4, 2) < (e > 0 ? -.2 : .02)) continue; const p = roadAt(a, e * d); if (Math.hypot(p.x - SITE.centre[0], p.z - SITE.centre[1]) > 75) tryAt(p.x, p.z); } seed = seed0;
  for (const [m, n] of [[P, np], [PT, np], [B, nb], [BT, nb]]) { m.castShadow = true; m.userData.full = n; for (const part of splitInstances(m, 150)) { scene.add(aboveWater(part)); forest.push(part); if (m === B) leafLOD.parts.push(part); } }
  for (const o of obst) treeSpots.push({ x: o.x, z: o.z, pine: o.m === PT });   // for the map
  for (const o of obst) { const at = o.m.userData.at; if (at) [o.m, o.i] = at[o.i]; }   // collisions follow each tree into its grove

  // shoreline boulders
  const rockG = new THREE.DodecahedronGeometry(1, 1); { const p = rockG.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = .75 + .5 * hash(Math.round(p.getX(i) * 90) * 13 + 5, Math.round(p.getY(i) * 90) * 31 + Math.round(p.getZ(i) * 90)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .7, p.getZ(i) * k); } rockG.computeVertexNormals(); }
  const R = new THREE.InstancedMesh(rockG, new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }), 400);
  let nr = 0, clear = false;
  for (let i = 0; i < 20000 && nr < 400; i++) {
    const x = (rnd() - .5) * 700, z = (rnd() - .5) * 700, h = H0(x, z); if (h < -1.2 || h > 4) continue;
    const s = (.5 + rnd() * rnd() * 3.2) * ((clear = siteClear(x, z) || Math.abs(roadNear(x, z).d) < 9.5 || offRoad(x, z) < 1 || inGorge(x, z)) ? .0001 : 1); o.position.set(x, h - s * .3, z); o.rotation.set(rnd() * .5, rnd() * 6.28, rnd() * .5); o.scale.set(s, s, s); o.updateMatrix();
    if (s > .9 && !clear) obst.push({ x, z, r: s * .8, m: R, i: nr }); R.setMatrixAt(nr, o.matrix); const g = .2 + rnd() * .12; c.setRGB(g, g * .97, g * .9); R.setColorAt(nr++, c);
  }
  R.castShadow = R.receiveShadow = true; R.userData.full = nr; R.count = nr; scene.add(R); forest.push(R);
}

// ================= lily pads + lotus in the shallows =================
const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf2a6c2, roughness: .6, emissive: 0x401020 });
{
  let sd = 99; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const padG = new THREE.CylinderGeometry(.55, .55, .03, 14, 1, false, .35, Math.PI * 2 - .35);
  const petal = new THREE.ConeGeometry(.09, .32, 5); petal.translate(0, .16, 0); petal.rotateX(.55);
  const parts = []; for (let i = 0; i < 6; i++) parts.push(petal.clone().rotateY(i * Math.PI / 3));
  parts.push(new THREE.SphereGeometry(.07, 8, 6).translate(0, .06, 0));
  const lotusG = mergeGeometries(parts.map(g => g.toNonIndexed()));
  const padM = new THREE.MeshStandardMaterial({ roughness: .45 });
  padM.onBeforeCompile = sh => { sh.uniforms.uTime = timeU; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
 vec3 ip=vec3(instanceMatrix[3][0],instanceMatrix[3][1],instanceMatrix[3][2]);
 transformed.y+=sin(uTime*1.2+ip.x*.35+ip.z*.21)*.03+sin(uTime*.7+ip.z*.5)*.015;
#endif`); };
  const pads = new THREE.InstancedMesh(padG, padM, 520);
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
  for (const [m, n] of [[pads, np], [lotus, nl]]) { m.userData.full = n; m.count = n; scene.add(aboveWater(m)); forest.push(m); }
}
// soft round glow sprite for points (motes, fireflies, spray)
const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
// shore reeds: clumps of thin blades that sway with the wind
{
  const blades = []; for (let i = 0; i < 6; i++) { const h = .8 + (i % 3) * .35; const b = new THREE.ConeGeometry(.025, h, 4); b.translate(0, h / 2, 0); b.rotateZ((i - 2.5) * .09); b.rotateY(i * 1.1); b.translate(Math.cos(i * 2.4) * .12, 0, Math.sin(i * 2.4) * .12); blades.push(b); }
  const reedG = mergeGeometries(blades);
  const reedM = new THREE.MeshStandardMaterial({ roughness: .8 });
  reedM.onBeforeCompile = sh => { sh.uniforms.uTime = timeU; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
 vec3 ip=vec3(instanceMatrix[3][0],instanceMatrix[3][1],instanceMatrix[3][2]);
 float k=position.y*position.y*.08;transformed.x+=sin(uTime*1.6+ip.x*.2+ip.z*.15)*k;transformed.z+=cos(uTime*1.3+ip.z*.2)*k*.6;
#endif`); };
  const reeds = new THREE.InstancedMesh(reedG, reedM, 1600); let nr = 0, sd = 31; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const o = new THREE.Object3D(), c = new THREE.Color();
  const hs = findShore(Math.atan2(.82, -.55), .5, 1.4), hcx = hs.edge[0] + hs.dir[0] * 7, hcz = hs.edge[1] + hs.dir[1] * 7;   // keep home camp clear
  for (let i = 0; i < 90000 && nr < 1600; i++) {
    const x = (r() - .5) * 640, z = (r() - .5) * 640, h = H(x, z); if (h < -.35 || h > .9 || fbm(x * .03, z * .03, 2) < -.05) continue;
    if (Math.hypot(x - hcx, z - hcz) < 10.5) continue;
    const s = .7 + r() * .6; o.position.set(x, Math.max(h, -.05), z); o.rotation.set(0, r() * 6.28, 0); o.scale.set(s, s * (.8 + r() * .5), s); o.updateMatrix();
    reeds.setMatrixAt(nr, o.matrix); c.setRGB(.16 + r() * .1, .24 + r() * .1, .07 + r() * .03); reeds.setColorAt(nr++, c);
  }
  reeds.userData.full = nr; reeds.count = nr; reeds.castShadow = true; scene.add(reeds); forest.push(reeds);
}
// fireflies live near the shore and the camp (they blink, and come out at dusk and night)
const FF = 220, ffPos = new Float32Array(FF * 3), ffCol = new Float32Array(FF * 3), ffBase = [];
{
  let sd = 77; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < FF; i++) { let x = 0, z = 0; for (let k = 0; k < 400; k++) { x = (r() - .5) * 600; z = (r() - .5) * 600; const h = H(x, z); if (h > .2 && h < 4) break; } ffBase.push([x, H(x, z) + .6 + r() * 1.8, z, r() * 100]); }
}
const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3)); ffGeo.setAttribute('color', new THREE.BufferAttribute(ffCol, 3));
const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ map: dotTex, size: .35, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
fireflies.frustumCulled = false; scene.add(fireflies);
// floating warm motes of light around the camera (pollen / fireflies)
const MN = 160, mPos = new Float32Array(MN * 3), mSeed = new Float32Array(MN);
for (let i = 0; i < MN; i++) { mPos[i * 3] = (Math.random() - .5) * 60; mPos[i * 3 + 1] = .5 + Math.random() * 8; mPos[i * 3 + 2] = (Math.random() - .5) * 60; mSeed[i] = Math.random() * 100; }
const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
const motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ map: dotTex, color: 0xffd9a0, size: .12, transparent: true, opacity: .6, depthWrite: false, blending: THREE.AdditiveBlending }));
motes.frustumCulled = false; scene.add(motes);

// ================= birds =================
const birds = [];
{
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .28, 0, 0, -.22, 1.15, 0, -.12], 3)); wg.computeVertexNormals();
  const bm = new THREE.MeshBasicMaterial({ color: 0x1d2125, side: THREE.DoubleSide }), wm = new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: .7, side: THREE.DoubleSide });
  const flocks = [[30, -120, 55, 30], [-80, 30, 70, 38]];
  for (let i = 0; i < 10; i++) {
    const m = i % 2 ? wm : bm, [cx, cz, r, h] = flocks[i % 2], g = new THREE.Group(), wr = new THREE.Mesh(wg, m), wl = new THREE.Mesh(wg, m);
    wl.scale.x = -1; g.add(wr, wl); g.add(new THREE.Mesh(new THREE.BoxGeometry(.14, .12, .6), m)); if (i % 2) { const nk = new THREE.Mesh(new THREE.CylinderGeometry(.025, .03, .35, 5), m); nk.position.set(0, .08, .42); nk.rotation.x = 1.1; g.add(nk); } g.scale.setScalar(i % 2 ? 1.6 : 1.3); scene.add(g);
    birds.push({ g, wr, wl, cx, cz, r: r + (i * 7 % 20), h: h + (i * 5 % 9), sp: .12 + (i % 3) * .02, ph: i * .55 });
  }
}

// ================= living world: family camp, deer, mist, showers, time =================
const FB_GLSL = `float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.07+vec2(13.1,7.7);a*=.5;}return s;}`;
function mkLimb(parent, a, b, r, m) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(.01, L - 2 * r), 4, 8), m);
  o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); o.castShadow = true; parent.add(o); return o;
}
const stdM = (c, r = .85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// find a gentle shore spot near a preferred angle: the water edge and a flat spot a few metres inland
function findShore(a0, spread, inlandH) {
  let best = null;
  for (let a = a0 - spread; a <= a0 + spread; a += .02) {
    const dx = Math.cos(a), dz = Math.sin(a); let edge = null;
    for (let r = 120; r < 420; r += .5) {
      const h = H(dx * r, dz * r);
      if (!edge && h > -.05) edge = r;
      if (edge && h > inlandH) {
        const x = dx * r, z = dz * r; let v = 0;
        for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) v += Math.abs(H(x + ox, z + oz) - h);
        const score = v + Math.abs(a - a0) * 2 + (r - edge) * .05;
        if (!best || score < best.score) best = { score, a, edge: [dx * edge, dz * edge], spot: [x, z], dir: [dx, dz] };
        break;
      }
    }
  }
  return best;
}
const world = { camp: findShore(Math.atan2(-1, -.55), .7, 1.6), deer: null };
world.deer = findShore(Math.atan2(.35, .94), .5, .9);
const docks = createDocks({ scene, H, ISLANDS, world, findShore });
// [roads] the road and everything beside it
const road = createRoad({ scene, bedAt, rainU, obst, spots: docks.spots, campSpot: world.camp.spot, noise: GLSL_NOISE, tMat, dotTex });
const roadFalls = createWaterfall({ scene, bedAt, road, obst, noise: GLSL_NOISE, dotTex, timeU });
renderer.debug.onShaderError = (gl, prog, vs, fs) => { const src = gl.getShaderSource(fs) || ''; console.error('shader', gl.getProgramInfoLog(prog), gl.getShaderInfoLog(fs), gl.getShaderInfoLog(vs)); if (src.includes('fbR(')) road.plain(); };
const obstGrid = new Map(); for (const o of obst) { const k = Math.floor(o.x / 6) + ',' + Math.floor(o.z / 6); if (!obstGrid.has(k)) obstGrid.set(k, []); obstGrid.get(k).push(o); }
function blockedAt(x, z) {
  const gx = Math.floor(x / 6), gz = Math.floor(z / 6);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = obstGrid.get((gx + i) + ',' + (gz + j)); if (c) for (const o of c) if (o.i < o.m.count && Math.hypot(x - o.x, z - o.z) < o.r) return true; }
  return false;
}
const obstAt = (x, z, r, fn) => { for (let i = Math.floor((x - r) / 6); i <= Math.floor((x + r) / 6); i++) for (let j = Math.floor((z - r) / 6); j <= Math.floor((z + r) / 6); j++) { const c = obstGrid.get(i + ',' + j); if (c) for (const o of c) if (o.i < o.m.count) fn(o); } };
let map = null, lastCar = null; let drive = null;   // [roads] driving mode, created further down
const inRidge = (x, z) => { const n = roadNear(x, z), d = Math.abs(n.d); return d > 4.3 && d < 19.5 && inTunnel(n.a); };   // you can't stand inside the hill the tunnel goes through
docks.setObstacles((x, z) => inRidge(x, z) || blockedAt(x, z) || !!(drive && drive.blocked(x, z)));
for (const s of docks.spots) s.isFree = (x, z) => !blockedAt(x, z);
const avatar = createAvatar(); avatar.root.visible = false; scene.add(avatar.root);
// ---- the quiet landing: a trail, a waterfall you can't see from the lake, the cave behind it, and the train valley beyond ----
const fallsSpot = docks.spots.find(s => s.id === 'falls');
const falls = createHiddenFalls({ scene, onRoad: (x, z) => { const n = roadNear(x, z); return Math.abs(n.d) < 6.5 && !inTunnel(n.a); }, bedAt: (x, z) => { const n = roadNear(x, z); return Math.abs(n.d) < 19.5 && inTunnel(n.a) ? Hraw(x, z) : bedAt(x, z); }, timeU, sky: { HOR, ZEN, SUNC }, bioU, dotTex, leafM: woodM.leaf, barkM: woodM.bark, blocked: (x, z) => blockedAt(x, z) || Math.abs(roadNear(x, z).d) < 8, spot: fallsSpot });
const valley = createTrainValley({ scene, tMat, leafM: woodM.leaf, barkM: woodM.bark, timeU, sky: { HOR, ZEN, SUNC }, sunDir: SUN, dotTex, winU });
const wild = { inside: false, out: false, deep: 0, mist: 0, base: 0 };   // inside: the valley is the world being drawn; out: and you're under its sky
Object.assign(fallsSpot, { canRun: true, fit: falls.fit, ground: (x, z) => falls.ground(x, z) || valley.ground(x, z) });
const floorH = (x, z) => wild.inside ? valley.height(x, z) : walk.spot === fallsSpot ? topH(x, z) : H(x, z);   // what the follow camera must stay above
const homeSpot = docks.spots[0], homeCamp = createHomeCamp({ scene, H, spot: homeSpot });
homeSpot.blocks = homeCamp.blocks;
const campfire = createCampfire({ parent: scene, at: homeCamp.fire, dotTex });
const firewood = createFirewood({ scene, H, spot: homeSpot });
let carry = 0, hintWood = false;
// gentle invitations: a line now and then about what's nice to do at this time of day. never more than one every few minutes
const inv = { t: 30, last: performance.now(), done: {} };
function invitations(dt) {
  if ((inv.t -= dt) > 0 || !started) return; inv.t = 20;
  if (performance.now() - inv.last < 240000) return;
  const m = S.mood, at = modes.name, home = walk.spot === homeSpot && at !== 'sailing';
  const say = (id, msg) => { if (inv.done[id]) return false; inv.done[id] = 1; inv.last = performance.now(); toast(msg, 6500); return true; };
  if (at === 'sailing' && !store.get('foundCave') && Math.hypot(st.x - fallsSpot.moor[0], st.z - fallsSpot.moor[1]) < 85) say('falls', 'listen. somewhere behind those trees, water is falling');
  else if (m === 'golden' && at === 'sailing' && Math.hypot(st.x - homeSpot.moor[0], st.z - homeSpot.moor[1]) > 60) say('gold', 'the light is turning gold. home camp faces the sunset');
  else if (m === 'sunrise' && !fishing.active) say('dawnfish', 'first light. the fish bite well now');
  else if (m === 'night' && home && !campfire.st.lit) say('nightfire', 'it\'s dark. a small fire would be nice');
  else if (m === 'dusk' && at === 'sailing') say('duskdeer', 'dusk. the deer come down to drink at the meadow');
  else if (m === 'night' && home && campfire.st.lit) say('sleep', 'the tent is ready whenever you are');
  else if (cooking.basket.length && home && campfire.st.lit && !cooking.st.fish) say('cook', 'there\'s a fish in the basket, and the fire is going');
}
function toast(msg, ms = 4500) { const n = $('toast'); n.textContent = msg; n.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => n.classList.remove('show'), ms); }
const brew = createBrew({ scene, H, camp: homeCamp, avatar, dotTex, snd: () => sound, toast, onPour: k => moment(k, 'first ' + k + ' by the fire') });
const nearWater = { ok: false, x: 0, z: 0, dir: null };

// ---- moments: a quiet record of firsts, shown in the journal ----
const moments = store.get('moments', []);
function moment(id, text) {
  if (moments.some(m => m.id === id)) return;
  moments.push({ id, text, mood: S.mood, at: Date.now() }); store.set('moments', moments);
  sound.chime && sound.chime(); renderJournal();
}
// one quick question with two answers, as pills above the round button
function choose(opts) {
  const el = $('choice'); el.innerHTML = '';
  for (const o of opts) { const b = document.createElement('button'); b.type = 'button'; b.textContent = o.label; b.onclick = e => { e.stopPropagation(); el.hidden = true; o.run(); }; el.appendChild(b); }
  el.hidden = false; clearTimeout(choose.t); if (opts.timeout) choose.t = setTimeout(() => { el.hidden = true; opts.timeout(); }, 12000);
}
// ---- fishing ----
const fishing = createFishing({ scene, H, snd: () => sound, toast, ripple: (x, z, s, r) => taps.push({ x, z, s, r }), getMood: () => S.mood, onLanded: landed });
const rodG = new THREE.Group(), rodTip = new THREE.Object3D();
{ const m = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: .5 }); const r = new THREE.Mesh(new THREE.CylinderGeometry(.007, .016, 2.1, 6), m); r.position.y = .95; r.castShadow = true; rodG.add(r);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .045, 10), new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: .4, metalness: .6 })); reel.rotation.z = Math.PI / 2; reel.position.set(.04, .12, 0); rodG.add(reel);
  rodTip.position.y = 2; rodG.add(rodTip); rodG.rotation.x = 1.05; }
let rodHeld = false;
const footFishing = () => fishing.active && !fishing.st.onBoat;
function hands() { return carry > 0 ? 'sticks' : radio.holding ? 'radio' : brew.holding() || (cooking.holding ? 'plate' : footFishing() ? 'rod' : null); }
function startFootFishing() {
  if (nearWater.dir == null) return;
  const p = walk.pos, a = nearWater.dir; let L = 11; while (L > 5 && H(p.x + Math.sin(a) * L, p.z + Math.cos(a) * L) > -.7) L -= 1;
  avatar.hold(rodG, 'rod'); rodHeld = true; walk.face(a);
  fishing.start({ tip: v => rodTip.getWorldPosition(v), target: new THREE.Vector3(p.x + Math.sin(a) * L, 0, p.z + Math.cos(a) * L), onBoat: false });
}
const _ft = new THREE.Vector3();
function startBoatFishing() {
  const tgt = crew.localToWorld(new THREE.Vector3(0, 0, 9)); tgt.y = 0;
  if (H(tgt.x, tgt.z) > -.8) { toast('too shallow here. drift out a little'); return; }
  contextButton.withdraw('bfish');
  fishing.start({ tip: v => { angler.rod.updateMatrixWorld(); return v.copy(angler.tip).applyMatrix4(angler.rod.matrixWorld); }, target: tgt, onBoat: true });
}
function landed(c, kg, keep) {
  if (keep === null) {   // just landed: keep it or let it go?
    sound.chime && sound.chime(); toast('a ' + c.sp + ', ' + kg + ' kg', 6000);
    choose([{ label: 'keep it', run: () => fishing.keep(true) }, { label: 'let it go', run: () => fishing.keep(false) }]);
    return;
  }
  const first = !journal[c.sp]; journal[c.sp] = { n: (journal[c.sp] ? journal[c.sp].n : 0) + 1, when: S.mood }; saveJ(); renderJournal();
  if (first) setTimeout(() => toast('new in your journal: ' + c.sp), 2200);
  moment('catch:' + c.sp, 'caught a ' + c.sp + ', ' + kg + ' kg' + (keep ? '' : ', and let it go'));
  if (keep) { cooking.addToBasket(c, kg); toast(cooking.basket.length > 1 ? 'into the basket. ' + cooking.basket.length + ' fish now' : 'into the basket. cook it over the fire at home camp'); }
}
const cooking = createCooking({ scene, camp: homeCamp, avatar, snd: () => sound, toast, fireK: () => campfire.st.k, handsFree: () => !hands(), onMoment: moment });
// ---- swimming: your clothes and hat wait folded where you went in ----
const pile = new THREE.Group(); pile.visible = false; scene.add(pile);
{ const sh = new THREE.Mesh(new THREE.BoxGeometry(.34, .06, .26), new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: .9 })); sh.position.y = .05; pile.add(sh);
  const tr = new THREE.Mesh(new THREE.BoxGeometry(.32, .05, .24), new THREE.MeshStandardMaterial({ color: 0x46505e, roughness: .9 })); tr.position.y = .0; tr.rotation.y = .2; pile.add(tr);
  const hb = new THREE.Mesh(new THREE.CylinderGeometry(.3, .32, .02, 22), new THREE.MeshStandardMaterial({ color: 0xd8b46a, roughness: .85 })); hb.position.y = .1; pile.add(hb);
  const hc = new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, .13, 18), hb.material); hc.position.y = .17; pile.add(hc);
  pile.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }
function startSwim(leap) {   // leap: a running jump off the jetty, the way you're facing, straight under
  const p = walk.pos, sp = walk.spot, a = leap ? walk.hd : nearWater.dir, g = docks.groundAt(sp, p.x, p.z);
  if (avatar.outfit === 'land') { pile.position.set(p.x - Math.sin(a) * .5, (g ? g.y : p.y) + .03, p.z - Math.cos(a) * .5); pile.rotation.y = a; pile.userData.spot = sp; pile.visible = true; }
  if (g && g.surf === 'wood') { let L = 4.5; while (L < 8 && H(p.x + Math.sin(a) * L, p.z + Math.cos(a) * L) > -.6) L += .5; modes.set('swimming', { spot: sp, jump: true, x: p.x, y: g.y, z: p.z, hd: a, dist: leap ? Math.max(L, 5.6) : L, under: !!leap }); return; }
  let L = 1.5; while (L < 12 && H(p.x + Math.sin(a) * L, p.z + Math.cos(a) * L) > -.7) L += .5;
  fadeSoft(() => modes.set('swimming', { spot: sp, x: p.x + Math.sin(a) * L, z: p.z + Math.cos(a) * L, hd: a }));
}
// ---- straight off the boat, anywhere it's deep: over the side, under, and back aboard when you swim up to the hull ----
const lakeSpot = { id: 'lake', open: true, land: [0, 0], hd: 0, dir: [0, 1], area: { x: 0, z: 0, r: 50 }, acts: [] };
function diveSide() {
  const ok = s => { const rx = Math.cos(st.hd) * s, rz = -Math.sin(st.hd) * s; let d = 0; for (const L of [4, 6, 8]) { const h = H(st.x + rx * L, st.z + rz * L); if (h > -2.6) return 0; d -= h; } return d; };
  const a = ok(1), b = ok(-1); return !a && !b ? 0 : a >= b ? 1 : -1;
}
function boatDive() {
  $('choice').hidden = true;
  const s = diveSide(); if (!s || modes.name !== 'sailing' || st.dock || st.moored) { if (!s) toast('too shallow here. drift out a little'); return; }
  if (bino.on) setBino(false); if (S.cruise) { S.cruise = 0; apply(); } fishing.stop(true);
  for (const id of ['bfish', 'dock']) contextButton.withdraw(id);
  const hd = st.hd + s * Math.PI / 2;
  Object.assign(lakeSpot.area, { x: st.x, z: st.z }); st.thr = 0; st.wheel = 0; pile.visible = false;   // your clothes stay on deck
  modes.set('swimming', { spot: lakeSpot, jump: true, under: true, x: st.x + Math.sin(hd) * 1.5, y: st.y + 1.5, z: st.z + Math.cos(hd) * 1.5, hd, dist: 4.8, ride: [st.vx, st.vz] });
}
function climbAboard() {
  fadeSoft(() => {
    modes.set('sailing'); avatar.root.visible = false; avatar.setOutfit('land'); st.camYaw = 0; st.thr = 0;
    camera.position.set(st.x - Math.sin(st.hd) * 23, st.y + 8.5, st.z - Math.cos(st.hd) * 23); camLook.set(st.x, st.y + 2.6, st.z);
    toast('back on deck, dripping');
  });
}
function swimExit(spot, x, z, hd, ladder) {
  fadeSoft(() => {
    if (!st.moored) {   // you left the boat out on the lake and swam ashore: it comes in to the nearest mooring, with your clothes
      st.moored = spot; const g = docks.groundAt(spot, x, z); pile.position.set(x + Math.sin(hd) * .9, (g ? g.y : .5) + .03, z + Math.cos(hd) * .9); pile.rotation.y = hd; pile.userData.spot = spot; pile.visible = true;
      modes.set('walking', { spot, at: [x, z], hd }); avatar.setWet(1); toast('ashore. the boat is tied up and your clothes are here', 5000); return;
    }
    modes.set('walking', { spot, at: [x, z], hd }); avatar.setWet(1); if (pile.visible) toast(ladder ? 'out of the water. your clothes are where you left them' : 'dripping. your clothes are where you went in', 5000); });
}
// ---- sleep: the tent at night ----
const tentFront = (() => { const [tx, , tz] = homeCamp.tent, [fx, , fz] = homeCamp.fire, d = Math.hypot(fx - tx, fz - tz); return [tx + (fx - tx) / d * 1.9, tz + (fz - tz) / d * 1.9]; })();
let days = store.get('days', 1);
function goSleep() {
  if (!['dusk', 'night'].includes(S.mood)) { toast('it\'s still light out. come back when the sky turns dark'); return; }
  const f = $('fade'), tx = $('fadeTxt'); f.style.transitionDuration = '2.6s'; tx.textContent = 'goodnight'; f.classList.add('on');
  contextButton.withdraw('sleep');
  setTimeout(() => {
    campfire.sleep(); brew.st.heat = 0; for (const s2 of firewood.sticks) if (!s2.mesh.visible) s2.place();
    S.mood = 'sunrise'; setMood('sunrise', true); apply();
    walk.exit('walking'); walk.enter('walking', { spot: homeSpot, at: tentFront, hd: homeCamp.seat.hd });   // step out of the tent
    days++; store.set('days', days); tx.textContent = 'day ' + days + '. good morning';
    setTimeout(() => {
      f.classList.remove('on');
      setTimeout(() => { tx.textContent = ''; f.style.transitionDuration = ''; }, 3200);
      toast('morning. mist on the water, and the fire is down to embers', 6500); moment('sleep', 'first night in the tent');
    }, 3600);
  }, 2800);
}
let radioWas = false, paused = false;   // true while the yoga mat is open: Cove draws nothing
const yoga = createYoga({ scene, spot: homeSpot, getMood: () => S.mood,
  onOpen: () => { paused = true; $('radioPanel').hidden = true; const rs = radio.st, on = rs.state === 'playing' || rs.state === 'tuning'; radioWas = on && rs.src === 'stream'; if (on) radio.pause();   // stations come back afterwards; YouTube stays paused, it needs its panel
    $('panel').hidden = true; for (const k in keys) keys[k] = 0; sound.suspend(); },
  onClose: () => { if (!paused) return; paused = false; clock.getDelta(); poke(); if (started) sound.resume(); if (radioWas) radio.resume(); requestAnimationFrame(frame); } });
$('yogaB').onclick = () => { if (started) yoga.open(); };
window.__coveBack = () => yoga.back();   // called by the Android back button
addEventListener('keydown', e => { if (e.code === 'Escape') yoga.back(); });
homeSpot.acts = [
  yoga.act,
  ...brew.acts({ nearWater, fireK: () => campfire.st.k, busyHands: () => carry > 0 || radio.holding || cooking.holding || footFishing() }),
  ...cooking.acts(),
  { id: 'sleep', pri: 5, x: tentFront[0], z: tentFront[1], r: 1.9, label: () => ['dusk', 'night'].includes(S.mood) ? 'sleep in the tent' : 'rest in the tent', on: () => !hands(), run: () => goSleep() },
  { id: 'sit', label: 'sit down', pri: 2.5, x: homeCamp.seat.x, z: homeCamp.seat.z, r: 1.7, on: () => !carry && brew.holding() !== 'kettle' && !radio.holding && !footFishing(), run: () => fadeSoft(() => modes.set('sitting', { seat: homeCamp.seat })) },
  { id: 'fire', pri: 4, x: homeCamp.fire[0], z: homeCamp.fire[2], r: 2.1,
    label: () => carry ? 'add wood' : 'light fire',
    on: () => carry ? campfire.room > 0 : campfire.st.wood > 0 && !campfire.st.lit,
    run: () => {
      if (carry) { const n = campfire.addWood(carry); carry -= n; avatar.setCarry(carry); sound.pick && sound.pick(); if (!campfire.st.lit) toast(campfire.st.wood >= 3 ? 'that\'s a good little stack. light it when you\'re ready' : 'a few more sticks would help'); }
      else if (campfire.light()) { sound.strike && sound.strike(); toast('it catches. sit a while'); moment('fire', 'first fire at home camp'); }
    } },
  ...firewood.sticks.map((s, i) => ({ id: 'stick' + i, pri: 3, get x() { return s.x; }, get z() { return s.z; }, r: 1.6,
    label: 'pick up stick', on: () => s.mesh.visible && carry < 3 && !brew.holding() && !radio.holding && !cooking.holding && !footFishing(),
    run: () => { firewood.take(s); carry++; avatar.setCarry(carry); sound.pick && sound.pick(); if (carry === 3) toast('arms full. take them to the fire ring'); } })),
];
fallsSpot.acts = [{ id: 'log', label: 'sit and watch', pri: 3, x: valley.seat.x, z: valley.seat.z, r: 2, on: () => !hands(), run: () => fadeSoft(() => modes.set('sitting', { seat: valley.seat })) }];
const me = { x: 0, z: 0 };   // where "you" are: the boat, or you on foot
// things you can do at any shore you've tied up at
const commonActs = [
  // at the water's edge: fish, or go for a swim
  { id: 'water', pri: 2, get x() { return walk.pos.x; }, get z() { return walk.pos.z; }, r: 99, label: 'fish or swim', on: () => nearWater.ok && nearWater.dir != null && !hands(),
    run: () => choose([{ label: 'fish here', run: () => startFootFishing() }, { label: 'go for a swim', run: () => startSwim() }]) },
  { id: 'dress', pri: 3.5, get x() { return pile.position.x; }, get z() { return pile.position.z; }, r: 1.8, label: 'get dressed', on: () => avatar.outfit === 'swim' && pile.visible && walk.spot === pile.userData.spot && !hands(),
    run: () => fadeSoft(() => { avatar.setOutfit('land'); pile.visible = false; }) },
  { id: 'sip', pri: 1, get x() { return walk.pos.x; }, get z() { return walk.pos.z; }, r: 99, label: 'sip', on: () => brew.st.mug === 'hand' && brew.st.sips > 0, run: () => brew.sip() },
  { id: 'eat', pri: 1.2, get x() { return walk.pos.x; }, get z() { return walk.pos.z; }, r: 99, label: 'eat', on: () => cooking.st.plate && cooking.st.bites > 0, run: () => cooking.eat() },
];
for (const s2 of docks.spots) s2.acts = [...(s2.acts || []), ...commonActs];

// ---- family camp ----
const camp = new THREE.Group(); scene.add(camp);
const fire = { flames: [], people: [] };
{
  const C = world.camp, [fx, fz] = C.spot, [ox, oz] = C.dir, fy = H(fx, fz);
  camp.position.set(fx, fy, fz); camp.rotation.y = Math.atan2(-ox, -oz);   // local +Z faces the lake
  const stone = stdM(0x6f6a63, .95);
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, m = new THREE.Mesh(new THREE.DodecahedronGeometry(.16, 0), stone); m.position.set(Math.cos(a) * .55, .06, Math.sin(a) * .55); m.rotation.set(i, i * 2, 0); m.castShadow = true; camp.add(m); }
  const bark = stdM(0x4a3222, .9), ash = stdM(0x2a2522, 1);
  for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .8, 6), bark); l.rotation.z = Math.PI / 2 - .5; l.rotation.y = i * Math.PI / 2; l.position.y = .18; camp.add(l); }
  const bed = new THREE.Mesh(new THREE.CircleGeometry(.45, 16), ash); bed.rotation.x = -Math.PI / 2; bed.position.y = .02; camp.add(bed);
  const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  [[.32, .9, 0xff5a10, .8], [.24, .75, 0xff9a2a, .85], [.14, .55, 0xffe07a, .9]].forEach(([r, h, c, o], i) => {
    for (let k = 0; k < 3; k++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(r * (1 - k * .2), h, 7, 1, true), fm(c, o));
      f.position.set(Math.cos(k * 2.1) * .08, h / 2 + .1, Math.sin(k * 2.1) * .08); f.userData = { h, ph: i * 3 + k * 1.7 }; camp.add(f); fire.flames.push(f);
    }
  });
  fire.light = new THREE.PointLight(0xff8a3a, 0, 24, 2); fire.light.position.set(0, .9, 0); camp.add(fire.light);
  const EN = 50; fire.ePos = new Float32Array(EN * 3); fire.eVel = new Float32Array(EN * 3); fire.eLife = new Float32Array(EN);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(fire.ePos, 3)); fire.eGeo = eg;
  fire.embers = new THREE.Points(eg, new THREE.PointsMaterial({ map: dotTex, color: 0xffa040, size: .14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); fire.embers.frustumCulled = false; camp.add(fire.embers);
  const SN2 = 24; fire.sPos = new Float32Array(SN2 * 3); fire.sLife = new Float32Array(SN2).map(() => Math.random() * 6);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(fire.sPos, 3)); fire.sGeo = sg;
  fire.smoke = new THREE.Points(sg, new THREE.PointsMaterial({ map: dotTex, color: 0x9a9690, size: 2.2, transparent: true, opacity: .22, depthWrite: false })); fire.smoke.frustumCulled = false; camp.add(fire.smoke);
  // logs to sit on and the family (two adults, two kids), all facing the fire
  const seats = [[-1.7, .3, 1, 0x5d7f68], [-.6, -1.6, 1, 0xb8533c], [1.1, -1.3, .72, 0x4f6d8f], [1.75, .4, .7, 0xd9a441]];
  const skin = [stdM(0xc68b66), stdM(0x9c6a4a), stdM(0xb47a58), stdM(0xd39b76)], pants = stdM(0x2f3d52), hair = stdM(0x221a15);
  seats.forEach(([x, z, sc, shirtC], i) => {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(.16, .17, 1.1, 8), bark); log.rotation.order = 'YXZ'; log.rotation.set(0, Math.atan2(x, z) + Math.PI / 2, Math.PI / 2); log.position.set(x * 1.12, .16, z * 1.12); log.castShadow = true; camp.add(log);
    const p = new THREE.Group(); p.position.set(x, .3, z); p.rotation.y = Math.atan2(-x, -z); p.scale.setScalar(sc); camp.add(p);
    const shirt = stdM(shirtC), body = new THREE.Group(); body.rotation.x = .1; p.add(body);
    mkLimb(body, [0, .1, 0], [0, .5, 0], .17, shirt);
    for (const sd of [-1, 1]) {
      mkLimb(p, [sd * .1, .05, .02], [sd * .11, .06, .38], .08, pants); mkLimb(p, [sd * .11, .05, .4], [sd * .12, -.28, .45], .065, pants);
      mkLimb(body, [sd * .19, .52, 0], [sd * .13, .36, .22], .055, shirt); mkLimb(body, [sd * .13, .36, .22], [sd * .08, .42, .48], .048, skin[i]);
    }
    const head = new THREE.Group(); head.position.set(0, .78, 0); body.add(head);
    const hm = new THREE.Mesh(new THREE.SphereGeometry(.13, 14, 10), skin[i]); hm.castShadow = true; head.add(hm);
    const hr = new THREE.Mesh(new THREE.SphereGeometry(.135, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair); hr.position.y = .015; hr.rotation.x = -.25; head.add(hr);
    fire.people.push({ body, head, ph: i * 1.9 });
  });
  // tent behind the family
  const tri = new THREE.Shape(); tri.moveTo(-1.25, 0); tri.lineTo(1.25, 0); tri.lineTo(0, 1.7); tri.lineTo(-1.25, 0);
  const tg2 = new THREE.ExtrudeGeometry(tri, { depth: 2.6, bevelEnabled: false }); tg2.translate(0, 0, -1.3);
  const tent = new THREE.Mesh(tg2, new THREE.MeshStandardMaterial({ color: 0xc8662e, roughness: .9, side: THREE.DoubleSide })); tent.position.set(0, 0, -4.2); tent.castShadow = tent.receiveShadow = true; camp.add(tent);
  const dsh = new THREE.Shape(); dsh.moveTo(-.5, 0); dsh.lineTo(.5, 0); dsh.lineTo(0, 1.1); dsh.lineTo(-.5, 0);
  const door = new THREE.Mesh(new THREE.ShapeGeometry(dsh), stdM(0x2a1d16)); door.position.set(0, .01, -2.89); camp.add(door);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, .18, 8), new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffa24a, emissiveIntensity: 1.5 })); lamp.position.set(1.4, .1, -2.7); camp.add(lamp); fire.lamp = lamp;
  camp.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) o.receiveShadow = true; });
}

for (let i = 0; i < 40; i++) { const a = i * 2.4, d = 3 + (i % 7) * 1.3; ffBase[i] = [camp.position.x + Math.cos(a) * d, camp.position.y + .5 + (i % 5) * .35, camp.position.z + Math.sin(a) * d, i * 7.7]; }
// ---- deer on the opposite shore ----
const deers = [];
{
  const D = world.deer, [ex, ez] = D.edge, [dx, dz] = D.dir, px = -dz, pz = dx;
  const fur = stdM(0xa8683a, .85), dark = stdM(0x5a3a24, .9), lightF = stdM(0xf0e4d0, .9), antM = stdM(0x8a7458, .8);
  for (let i = 0; i < 4; i++) {
    const lat = (i - 1.5) * 3.4;
    const water = [ex - dx * 1.2 + px * lat, ez - dz * 1.2 + pz * lat], forest = [ex + dx * 20 + px * (lat * 1.6), ez + dz * 20 + pz * (lat * 1.6)];
    const g = new THREE.Group(); scene.add(g); const body = new THREE.Group(); g.add(body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.25, .7, 4, 10), fur); torso.rotation.x = Math.PI / 2; torso.position.y = .95; body.add(torso);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(.07, .18, 6), lightF); tail.position.set(0, 1.05, -.6); tail.rotation.x = -2.4; body.add(tail);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), lightF); rump.scale.set(1, .9, .35); rump.position.set(0, .95, -.56); body.add(rump);
    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .5, 4, 8), lightF); belly.rotation.x = Math.PI / 2; belly.position.set(0, .86, 0); belly.scale.set(.9, 1, .9); body.add(belly);
    const neck = new THREE.Group(); neck.position.set(0, 1.05, .42); body.add(neck);
    mkLimb(neck, [0, 0, 0], [0, .55, .2], .09, fur);
    const head = new THREE.Group(); head.position.set(0, .6, .24); neck.add(head);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(.16, .17, .3), fur); hd.position.z = .06; head.add(hd);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .12), dark); snout.position.set(0, -.03, .24); head.add(snout);
    for (const sd of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.05, .16, 5), fur); ear.position.set(sd * .1, .12, -.04); ear.rotation.z = -sd * .7; head.add(ear);
      if (i === 0) { mkLimb(head, [sd * .05, .08, -.02], [sd * .16, .42, -.1], .015, antM); mkLimb(head, [sd * .12, .3, -.08], [sd * .2, .4, .08], .012, antM); }
    }
    const legs = [];
    for (const [lx, lz] of [[-.13, .38], [.13, .38], [-.13, -.4], [.13, -.4]]) { const lg = new THREE.Group(); lg.position.set(lx, .9, lz); body.add(lg); mkLimb(lg, [0, 0, 0], [0, -.88, 0], .045, dark); legs.push(lg); }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.scale.setScalar(i === 3 ? .8 : 1.2 + (i % 2) * .1);
    const start = i === 1 || i === 3 ? water : forest;
    deers.push({ g, body, neck, head, legs, x: start[0], z: start[1], hd: Math.atan2(-dx, -dz), water, forest, state: i === 1 || i === 3 ? 'drink' : 'graze', timer: 4 + i * 5, ph: i, spd: 0, alert: 0 });
  }
}

// ---- morning mist: soft noisy sheets at a few heights, following the camera ----
const mistLayers = [];
{
  const geo = new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2);
  [.6, 1.8, 3.4, 5.6].forEach((h, i) => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: timeU, uMist: mistU, uFog: { value: HOR }, uSunCol: { value: SUNC }, uLayer: { value: i } },
      vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uTime,uMist,uLayer;uniform vec3 uFog,uSunCol;varying vec3 vW;${GLSL_NOISE}${FB_GLSL}
      void main(){float d=length(vW.xz-cameraPosition.xz);vec2 p=vW.xz*.011+vec2(uTime*.010,uTime*.006)+uLayer*3.7;float n=fb(p);
      float a=uMist*smoothstep(.36,.72,n)*smoothstep(5.,40.,d)*(1.-smoothstep(380.,500.,d))*(.22-uLayer*.03);
      gl_FragColor=vec4(uFog*1.08+uSunCol*.06,a);}`
    }));
    m.position.y = h; m.frustumCulled = false; m.renderOrder = 2; scene.add(m); mistLayers.push(m);
  });
}

// ---- passing showers ----
const RN = 1400, rPos = new Float32Array(RN * 6);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xc8d3da, transparent: true, opacity: 0, depthWrite: false }));
rainLines.frustumCulled = false; rainLines.visible = false; scene.add(rainLines);
for (let i = 0; i < RN; i++) { rPos[i * 6] = (Math.random() - .5) * 80; rPos[i * 6 + 1] = Math.random() * 30; rPos[i * 6 + 2] = (Math.random() - .5) * 80; }
const shower = { amt: 0, target: 0, end: 0, next: performance.now() / 1000 + 120 + Math.random() * 120 };

// ---- time flows: sunrise -> day -> golden -> dusk -> night -> sunrise (seconds per phase) ----
const CYCLE = { sunrise: ['day', 150], day: ['golden', 300], golden: ['dusk', 180], dusk: ['night', 120], night: ['sunrise', 300] };

// ---- kingfishers: perched on sticks at the water's edge, now and then they dive ----
const kingfishers = [];
{
  const blue = new THREE.MeshStandardMaterial({ color: 0x1e88d0, roughness: .35, emissive: 0x06223a }), orange = stdM(0xe0702a, .6), black = stdM(0x111111, .5), stick = stdM(0x5a4532, .9);
  const spots = [[world.deer, 14], [world.deer, -16], [world.camp, 18]];
  for (const [sp, lat] of spots) {
    const [ex, ez] = sp.edge, [dx, dz] = sp.dir, px = -dz, pz = dx; let x = ex - dx * 2 + px * lat, z = ez - dz * 2 + pz * lat;
    for (let k = 0; k < 20 && H(x, z) > -.2; k++) { x -= dx * .5; z -= dz * .5; }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.03, .04, 1.4, 5), stick); post.position.set(x, .3, z); post.rotation.z = .12; scene.add(post);
    const g = new THREE.Group(); scene.add(g);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), blue); b.scale.set(1, 1, 1.5); g.add(b);
    const be = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), orange); be.scale.set(.9, .8, 1.3); be.position.set(0, -.04, .02); g.add(be);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), blue); hd.position.set(0, .1, .12); g.add(hd);
    const bk = new THREE.Mesh(new THREE.ConeGeometry(.022, .16, 5), black); bk.rotation.x = Math.PI / 2; bk.position.set(0, .09, .25); g.add(bk);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(.06, .02, .14), blue); tl.position.set(0, -.04, -.2); tl.rotation.x = .5; g.add(tl);
    g.scale.setScalar(1.7);
    const perch = new THREE.Vector3(x + .08, 1.06, z), face = Math.atan2(-dx, -dz);
    g.position.copy(perch); g.rotation.y = face;
    kingfishers.push({ g, perch, face, dive: -1, next: 8 + Math.random() * 20, tgt: new THREE.Vector3(x - dx * 3, -.1, z - dz * 3) });
  }
}
function kingStep(dt, t) {
  for (const k of kingfishers) {
    k.g.visible = !!S.deer;
    if (k.dive < 0) { k.next -= dt; k.g.position.y = k.perch.y + Math.sin(t * 3 + k.face) * .01; k.g.rotation.y = k.face + Math.sin(t * .5 + k.face) * .4; if (k.next < 0) k.dive = 0; continue; }
    k.dive += dt / 1.6; const u = Math.min(k.dive, 1), down = u < .45 ? u / .45 : 1 - (u - .45) / .55;
    k.g.position.lerpVectors(k.perch, k.tgt, Math.sin(down * Math.PI / 2)); k.g.position.y = k.perch.y + (k.tgt.y - k.perch.y) * down * down;
    if (u > .44 && u < .47 && !k.splashed) { k.splashed = true; taps.push({ x: k.tgt.x, z: k.tgt.z, s: .25, r: 1.4 }); }
    if (u >= 1) { k.dive = -1; k.splashed = false; k.next = 15 + Math.random() * 25; k.g.position.copy(k.perch); }
  }
}

// ---- binoculars: zoomed look-around from the deck, focus on an animal to add it to your journal ----
const journal = save.get('journal', {});
const saveJ = () => save.set('journal', journal);
const bino = { on: false, yaw: 0, pitch: 0, zoom: 4, focus: 0, cur: null, cool: new Map() };
const spotTargets = () => {
  const T = [];
  if (S.deer) deers.forEach((d, i) => T.push({ o: d.g, sp: i === 0 ? 'chital stag' : i === 3 ? 'chital fawn' : 'chital doe', id: 'deer' + i, y: 1 }));
  birds.forEach((b, i) => { if (b.g.visible) T.push({ o: b.g, sp: i % 2 ? 'little egret' : 'black kite', id: 'bird' + i, y: 0 }); });
  if (S.deer) kingfishers.forEach((k, i) => T.push({ o: k.g, sp: 'common kingfisher', id: 'kf' + i, y: 0 }));
  if (fish.visible) T.push({ o: fish, sp: fish.userData.sp || 'golden mahseer', id: 'fish' + nextFish, y: 0 });
  return T;
};
const _tp = new THREE.Vector3();
function binoStep() {
  const nowB = performance.now(), dt = Math.min(.25, (nowB - (bino.last || nowB)) / 1000); bino.last = nowB;
  if (!bino.on) return;
  let best = null, bd = 1e9;
  for (const T of spotTargets()) {
    T.o.getWorldPosition(_tp); _tp.y += T.y; const dist = _tp.distanceTo(camera.position);
    if (dist > 70 + bino.zoom * 50) continue;
    _tp.project(camera); if (_tp.z > 1) continue;
    const off = Math.hypot(_tp.x * camera.aspect, _tp.y); if (off > .26) continue;
    if (off < bd) { bd = off; best = { ...T, dist }; }
  }
  const lab = $('binoLab'), ring = $('binoRing');
  if (best && (!bino.cur || bino.cur.id !== best.id)) { bino.cur = best; bino.focus = 0; }
  if (!best) { bino.cur = null; bino.focus = Math.max(0, bino.focus - dt * 2); lab.textContent = ''; ring.style.setProperty('--p', 0); return; }
  bino.cur.dist = best.dist; bino.focus = Math.min(1, bino.focus + dt / .9);
  ring.style.setProperty('--p', bino.focus);
  const known = journal[best.sp];
  lab.textContent = bino.focus < 1 ? (known ? best.sp : 'focusing…') : best.sp + ' · ' + Math.round(best.dist) + ' m';
  if (bino.focus >= 1 && !(bino.cool.get(best.id) > performance.now())) {
    bino.cool.set(best.id, performance.now() + 30000);
    const first = !journal[best.sp]; journal[best.sp] = { n: (journal[best.sp] ? journal[best.sp].n : 0) + 1, when: S.mood }; saveJ();
    events.emit('spotted', { species: best.sp, first });
    if (first) { sound.chime && sound.chime(); const n = $('toast'); n.textContent = 'new in your journal: ' + best.sp; n.classList.add('show'); setTimeout(() => n.classList.remove('show'), 3500); }
    renderJournal();
  }
}
function renderJournal() {
  const mm = typeof moments !== 'undefined' ? moments : [];
  $('jMoments').innerHTML = mm.length ? mm.slice().reverse().map(m => `<li><b>${m.text}</b><span>${new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${m.mood}</span></li>`).join('') : '<li><span>your firsts will gather here: a fire, a cup, a catch, a night in the tent</span></li>';
  const got = SPECIES.filter(([n]) => journal[n]).length;
  $('jCount').textContent = got + ' of ' + SPECIES.length + ' spotted';
  $('jList').innerHTML = SPECIES.map(([n, kind, note]) => { const j = journal[n];
    return `<li class="${j ? 'got' : ''}"><b>${j ? n : '???'}</b><span>${j ? note : kind + ', not spotted yet'}</span>${j ? `<i>×${j.n}</i>` : ''}</li>`; }).join('');
}
function setBino(on) {
  bino.on = on; document.body.classList.toggle('bino', on); $('bino').hidden = !on; $('binoBtn').setAttribute('aria-pressed', on);
  if (on) { camera.getWorldDirection(_cd); bino.yaw = Math.atan2(_cd.x, _cd.z); bino.pitch = Math.asin(Math.max(-.9, Math.min(.9, _cd.y))) * .4; $('binoZoom').value = bino.zoom; layoutBino(); }
  else { camera.fov = S.view === 'helm' ? 62 : 55; camera.updateProjectionMatrix(); $('binoLab').textContent = ''; }
}
function layoutBino() {
  const W = innerWidth, Hh = innerHeight, r = Math.min(W * .27, Hh * .44), svg = $('binoSvg');
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  $('bc1').setAttribute('cx', W / 2 - r * .62); $('bc2').setAttribute('cx', W / 2 + r * .62);
  for (const c of [$('bc1'), $('bc2')]) { c.setAttribute('cy', Hh / 2); c.setAttribute('r', r); }
  $('bmr').setAttribute('width', W); $('bmr').setAttribute('height', Hh); $('bfill').setAttribute('width', W); $('bfill').setAttribute('height', Hh);
}
addEventListener('resize', () => { if (bino.on) layoutBino(); });
$('binoBtn').onclick = () => setBino(!bino.on);
$('binoDone').onclick = () => setBino(false);
$('binoZoom').oninput = e => { bino.zoom = +e.target.value; };
$('jOpen').onclick = () => { renderJournal(); $('journal').hidden = false; };
$('journalB').onclick = () => { renderJournal(); $('journal').hidden = false; };
$('jClose').onclick = () => { $('journal').hidden = true; };
addEventListener('wheel', e => { if (bino.on) { bino.zoom = Math.max(2, Math.min(14, bino.zoom * (e.deltaY > 0 ? .9 : 1.1))); $('binoZoom').value = bino.zoom; } }, { passive: true });
addEventListener('keydown', e => { if (e.code === 'KeyB' && !e.repeat && modes.name === 'sailing') setBino(!bino.on); });
renderJournal();

const _lp = new THREE.Vector3(), _cd = new THREE.Vector3(), _cr = new THREE.Vector3(); let lurchL = 0, _pv = 0, hintDeer = false;
function worldStep(dt, t) {
  homeCamp.update(dt, t, curP ? curP.night : 0);
  kingStep(dt, t); binoStep();
  { const vf = st.vx * Math.sin(st.hd) + st.vz * Math.cos(st.hd); lurchL += (Math.max(-.4, Math.min(.4, (vf - _pv) / Math.max(dt, 1e-3) * .12)) - lurchL) * Math.min(1, dt * 2); _pv = vf; }
  const now = performance.now() / 1000;
  if (S.cycle && !moodTr && curP) {
    const c = CYCLE[S.mood];
    if (c && (performance.now() - phaseT) / 1000 > c[1]) { S.mood = c[0]; moodDur = 25; apply(); if (!$('panel').hidden) renderUI(); }
  }
  if (!S.rain) shower.target = 0;
  else if (!shower.target && now > shower.next) { shower.target = 1; shower.end = now + 40 + Math.random() * 45; }
  else if (shower.target && now > shower.end) { shower.target = 0; shower.next = now + 240 + Math.random() * 300; }
  shower.amt += Math.max(-dt / 8, Math.min(dt / 8, shower.target - shower.amt));
  const ra = shower.amt; rainU.value = ra;
  const mt = wild.inside ? (wild.out ? Math.max(.5, curP ? curP.mist : 0) : 0) : S.mist && curP ? curP.mist : 0; mistU.value += (mt - mistU.value) * Math.min(1, dt * (wild.inside ? .9 : .3));   // the valley keeps its own mist
  const mistN = S.preset === 'lite' ? 1 : S.preset === 'low' ? 2 : S.preset === 'medium' ? 3 : 4;
  for (const [mi, m] of mistLayers.entries()) { m.visible = mistU.value > .01 && mi < mistN && !wild.deep; m.position.y = [.6, 1.8, 3.4, 5.6][mi] + (wild.inside ? valley.YF : 0); m.position.x = camera.position.x; m.position.z = camera.position.z; }
  if (curP) {
    sunL.intensity = curP.li * (1 - .55 * ra) * (1 - .97 * wild.deep); hemi.intensity = curP.hemi * (1 - .2 * ra) * (1 - .8 * wild.deep);
    const dens = curP.fog + mistU.value * .0022 + ra * .0024 + (wild.inside ? .0012 : 0); scene.fog.density = dens; wMat.uniforms.uFogD.value = dens;
    motes.material.opacity = curP.glow * (1 - ra) * (1 - curP.night * .85);
    const ffk = Math.max(curP.night, curP.lan > 1 ? .6 : 0) * (1 - ra); fireflies.visible = ffk > .02 && !light() && !wild.inside;
    if (fireflies.visible) for (let i = 0; i < FF; i++) { const b = ffBase[i], j = i * 3, ph = b[3];
      ffPos[j] = b[0] + Math.sin(t * .4 + ph) * 1.5; ffPos[j + 1] = b[1] + Math.sin(t * .7 + ph * 2) * .4; ffPos[j + 2] = b[2] + Math.cos(t * .33 + ph) * 1.5;
      const bl = Math.max(0, Math.sin(t * (1.2 + (ph % 1)) + ph)) ** 6 * ffk; ffCol[j] = .75 * bl; ffCol[j + 1] = 1 * bl; ffCol[j + 2] = .35 * bl; }
    if (fireflies.visible) { ffGeo.attributes.position.needsUpdate = true; ffGeo.attributes.color.needsUpdate = true; }
  }
  rainLines.visible = ra > .01 && !(wild.deep > 0);
  if (rainLines.visible) {
    rainLines.material.opacity = .5 * ra; const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < RN; i++) {
      const j = i * 6; rPos[j + 1] -= 24 * dt;
      if (rPos[j + 1] < -.2 || Math.abs(rPos[j] - cx) > 40 || Math.abs(rPos[j + 2] - cz) > 40) { rPos[j] = cx + (Math.random() - .5) * 80; rPos[j + 2] = cz + (Math.random() - .5) * 80; rPos[j + 1] = cy + 4 + Math.random() * 24; }
      rPos[j + 3] = rPos[j] + .1; rPos[j + 4] = rPos[j + 1] + 1.0; rPos[j + 5] = rPos[j + 2];
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  camp.visible = !!S.camp;
  let fireVol = 0, firePanPos = camp.position;
  firewood.update(dt, me.x, me.z);
  const hk = campfire.update(dt, t, curP ? curP.night : 0, ra);
  if (modes.name === 'walking') {   // are you standing at the water's edge (or on the jetty)?
    const sp2 = walk.spot, p = walk.pos, g = docks.groundAt(sp2, p.x, p.z); let wet = g && g.surf === 'wood';
    if (!wet && H(p.x, p.z) < 1.3) for (let i = 0; i < 8 && !wet; i++) { const a = i / 8 * 6.283; if (H(p.x + Math.sin(a) * 2.2, p.z + Math.cos(a) * 2.2) < -.25) wet = true; }
    nearWater.ok = !!wet; nearWater.x = p.x; nearWater.z = p.z;
    if (wet && (fishing.active || (nearWater.t = (nearWater.t || 0) - dt) > 0)) {} else if (wet) {   // which way is open, deeper water? (checked twice a second)
      nearWater.t = .5; let best = null, bs = 1e9;
      for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; let sc = 0; for (const L of [4, 7, 10]) sc += H(p.x + Math.sin(a) * L, p.z + Math.cos(a) * L); if (sc < bs) { bs = sc; best = a; } }
      nearWater.dir = bs < -2.4 ? best : null;
    }
  } else nearWater.ok = false;
  radio.update(dt, t);
  // fishing: the line, the float, the round button, and the rod in your hand
  fishing.update(dt, t);
  const fl = fishing.label; if (fishing.active && fl) contextButton.offer('fishing', fl, () => fishing.tap(), 9); else contextButton.withdraw('fishing');
  if (footFishing()) { const fs = fishing.st; avatar.rodPose(fs.state === 'cast' ? Math.sin(Math.min(1, fs.t / 1.1) * Math.PI) : 0, fs.state === 'reel' ? 1 : 0); }
  if (!fishing.active && rodHeld) { rodHeld = false; avatar.rodPose(0, 0); avatar.hold(null); }
  angler.line.visible = angler.bob.visible = !(fishing.active && fishing.st.onBoat);
  if (modes.name === 'sailing' && started && !st.dock && !st.moored && !bino.on) {
    const spd = Math.hypot(st.vx, st.vz);
    const side = fishing.active ? 0 : diveSide();   // deep enough beside the boat to jump?
    if (!fishing.active) {
      if (spd < .7 && !S.cruise) contextButton.offer('bfish', side ? 'fish or dive' : 'cast a line', side ? () => choose([{ label: 'cast a line', run: startBoatFishing }, { label: 'dive in', run: boatDive }]) : startBoatFishing, .5);
      else if (side) contextButton.offer('bfish', 'dive in', boatDive, .5); else contextButton.withdraw('bfish');
    } else { contextButton.withdraw('bfish'); if (fishing.st.onBoat && spd > 1.3 && fishing.st.state !== 'caught') fishing.stop(); }
  } else contextButton.withdraw('bfish');
  cooking.update(dt, t, camera.position);
  invitations(dt);
  if (modes.name !== 'swimming' && avatar.wet > 0) avatar.setWet(Math.max(0, avatar.wet - dt / 90));   // drying off in the air
  brew.update(dt, t, hk, camera, (modes.name === 'walking' && walk.fp) || (modes.name === 'sitting' && sit.fp));
  if (camp.visible) {
    const nightK = curP ? curP.night : 0, glowK = .35 + nightK * 1.4;
    fire.light.intensity = (6 + 2.5 * Math.sin(t * 9.3) + 1.5 * Math.sin(t * 23.1)) * glowK * (1 - .4 * ra);
    for (const f of fire.flames) { const u = f.userData; f.scale.set(1 + .15 * Math.sin(t * 11 + u.ph), 1 + .35 * Math.sin(t * 13.7 + u.ph) + .15 * Math.sin(t * 29 + u.ph), 1); f.position.y = u.h * f.scale.y / 2 + .1; f.rotation.y = t * .8 + u.ph; }
    fire.lamp.material.emissiveIntensity = .4 + nightK * 2.5;
    for (let i = 0; i < 50; i++) {
      const j = i * 3; fire.eLife[i] -= dt;
      if (fire.eLife[i] <= 0) { fire.ePos[j] = (Math.random() - .5) * .3; fire.ePos[j + 1] = .3; fire.ePos[j + 2] = (Math.random() - .5) * .3; fire.eVel[j] = (Math.random() - .5) * .3; fire.eVel[j + 1] = .8 + Math.random() * 1.2; fire.eVel[j + 2] = (Math.random() - .5) * .3; fire.eLife[i] = .8 + Math.random() * 1.6; }
      fire.ePos[j] += (fire.eVel[j] + Math.sin(t * 3 + i) * .2) * dt; fire.ePos[j + 1] += fire.eVel[j + 1] * dt; fire.ePos[j + 2] += fire.eVel[j + 2] * dt;
    }
    fire.eGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < 24; i++) {
      const j = i * 3; fire.sLife[i] += dt; if (fire.sLife[i] > 6) fire.sLife[i] = 0; const u = fire.sLife[i];
      fire.sPos[j] = Math.sin(i * 7.1 + u * .6) * .3 + u * .25; fire.sPos[j + 1] = 1.2 + u * .9; fire.sPos[j + 2] = Math.cos(i * 3.3 + u * .5) * .3;
    }
    fire.sGeo.attributes.position.needsUpdate = true;
    for (const p of fire.people) { p.body.scale.y = 1 + Math.sin(t * 1.4 + p.ph) * .012; p.head.rotation.y = Math.sin(t * .25 + p.ph) * .45; p.head.rotation.x = Math.sin(t * .4 + p.ph * 2) * .08; p.body.rotation.x = .1 + Math.sin(t * .3 + p.ph) * .04; }
    fireVol = Math.max(0, 1 - camp.position.distanceTo(camera.position) / 140) ** 2;
    fireLU.value.set(camp.position.x, camp.position.y + .6, camp.position.z, (.15 + nightK * 1.2) * (1 - ra));
  }
  for (const d of deers) {
    d.g.visible = !!S.deer; if (!S.deer) continue;
    const bd = Math.hypot(me.x - d.x, me.z - d.z);
    if (bd < 22 && d.state !== 'flee' && d.state !== 'toForest') { d.state = 'flee'; d.alert = 1.5; }
    const watching = bd < 45 && (d.state === 'drink' || d.state === 'graze');
    let tgt = null, sp = 0, neckT = .15, pitchT = 0;
    if (d.state === 'toWater') { tgt = d.water; sp = .8; }
    else if (d.state === 'toForest') { tgt = d.forest; sp = .8; }
    else if (d.state === 'flee') { if (d.alert > 0) { d.alert -= dt; neckT = -.2; } else { tgt = d.forest; sp = 2.6; } }
    else if (d.state === 'drink') { neckT = 2.05 - (Math.sin(t * .7 + d.ph * 3) > .85 ? 1.6 : 0); pitchT = .2; d.timer -= dt; if (d.timer < 0) d.state = 'toForest'; }
    else if (d.state === 'graze') { neckT = 1.7 + Math.sin(t * .9 + d.ph) * .2; pitchT = .1; d.timer -= dt; if (d.timer < 0 && bd > 50) d.state = 'toWater'; }
    if (tgt) {
      const dx = tgt[0] - d.x, dz = tgt[1] - d.z, l = Math.hypot(dx, dz);
      if (l < .5) { const fled = d.state === 'flee'; if (d.state === 'toWater') { d.state = 'drink'; d.timer = 9 + Math.random() * 8; } else { d.state = 'graze'; d.timer = (fled ? 25 : 10) + Math.random() * 12; } }
      else { let da = Math.atan2(dx, dz) - d.hd; da = Math.atan2(Math.sin(da), Math.cos(da)); d.hd += da * Math.min(1, dt * 2.5); d.spd += (sp - d.spd) * Math.min(1, dt * 2); d.x += Math.sin(d.hd) * d.spd * dt; d.z += Math.cos(d.hd) * d.spd * dt; }
    } else d.spd *= Math.exp(-dt * 4);
    d.ph += dt * d.spd * 3.6;
    d.legs.forEach((lg, k) => { lg.rotation.x = Math.sin(d.ph + (k === 0 || k === 3 ? 0 : Math.PI)) * Math.min(.55, d.spd * .5); });
    if (watching) { neckT = .05; d.hd += (Math.atan2(me.x - d.x, me.z - d.z) - d.hd) * 0; }
    d.neck.rotation.x += (neckT - d.neck.rotation.x) * Math.min(1, dt * 2);
    if (watching) d.head.rotation.y += (Math.max(-1, Math.min(1, Math.atan2(me.x - d.x, me.z - d.z) - d.hd)) - d.head.rotation.y) * Math.min(1, dt * 2); else d.head.rotation.y *= Math.exp(-dt * 2); d.body.rotation.x += (pitchT - d.body.rotation.x) * Math.min(1, dt * 2);
    d.g.position.set(d.x, Math.max(H(d.x, d.z), -.1), d.z); d.g.rotation.y = d.hd;
  }
  if (!camp.visible) fireLU.value.w = 0;
  if (hk > .03) {   // your own fire: light on the water and its crackle, when it's the nearer one
    const hp = campfire.group.position, dh = hp.distanceTo(camera.position), nk = curP ? curP.night : 0;
    if (!camp.visible || dh < camp.position.distanceTo(camera.position)) fireLU.value.set(hp.x, hp.y + .6, hp.z, (.15 + nk * 1.2) * hk * (1 - ra * .5));
    const hv = hk * Math.max(0, 1 - dh / 90) ** 2; if (hv > fireVol) { fireVol = hv; firePanPos = hp; }
  }
  lantern.light.getWorldPosition(_lp); lanLU.value.set(_lp.x, _lp.y, _lp.z, curP ? curP.lan / 7 : 0);
  camera.getWorldDirection(_cd); _cr.crossVectors(_cd, camera.up).normalize(); _lp.copy(firePanPos).sub(camera.position).normalize();
  // lantern swings against the boat's motion
  lantern.pivot.rotation.z += ((-st.roll * 1.6 + Math.sin(t * 1.3) * .05) - lantern.pivot.rotation.z) * Math.min(1, dt * 3);
  lantern.pivot.rotation.x += ((-st.pitch * 1.6 + lurchL * .6 + Math.sin(t * 1.1 + 1) * .04) - lantern.pivot.rotation.x) * Math.min(1, dt * 3);
  if (S.deer && !hintDeer && started && modes.name === 'sailing') { const d = deers[1], bd = Math.hypot(st.x - d.x, st.z - d.z); if (bd < 140) { hintDeer = true; const n = $('toast'); n.textContent = 'deer at the water\'s edge ahead. drift in slowly'; n.classList.add('show'); setTimeout(() => n.classList.remove('show'), 5000); } }
  if (wild.inside) fireVol = 0;
  sound.world(ra * (1 - .8 * wild.deep), fireVol, Math.max(-1, Math.min(1, _lp.dot(_cr))));
}
window.__world = { camp: () => camp.position.toArray(), deer: () => deers.map(d => [d.x, d.g.position.y, d.z, d.state]), rain: v => { shower.target = v; shower.amt = v; shower.end = performance.now() / 1000 + 60; } };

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
  uniforms: { uPrev: { value: null }, uDepth: { value: depthTex }, uBoat: { value: new THREE.Vector4() }, uSpeed: { value: 0 }, uT: { value: 1 / SN }, uTap: { value: new THREE.Vector4() } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `uniform sampler2D uPrev,uDepth;uniform vec4 uBoat,uTap;uniform float uSpeed,uT;varying vec2 vUv;
  void main(){vec4 c=texture2D(uPrev,vUv);float h=c.r,p=c.g,f=c.b;
  vec4 n=texture2D(uPrev,vUv+vec2(uT,0.))+texture2D(uPrev,vUv-vec2(uT,0.))+texture2D(uPrev,vUv+vec2(0.,uT))+texture2D(uPrev,vUv-vec2(0.,uT));
  float nx=(h+(h-p)*.985+.2*(n.r-4.*h))*.993;
  vec2 w=(vUv-.5)*${SS.toFixed(1)};
  float dep=texture2D(uDepth,w/${DS.toFixed(1)}+.5).r*40.-10.;
  vec2 d=w-uBoat.xy,fw=uBoat.zw,sd=vec2(fw.y,-fw.x);float qf=dot(d,fw),qs=dot(d,sd);
  float e=(qf*qf)/(5.8*5.8)+(qs*qs)/(1.6*1.6);float sp=clamp(uSpeed/14.,0.,1.);
  if(e<1.)nx=mix(nx,-.1-.35*sp,.25);
  f=mix(f,n.b*.25,.18)*.992;
  if(qf<-5.6&&qf>-8.5&&abs(qs)<.6+(-5.6-qf)*.35)f+=sp*.05+.002*step(.05,sp);
  f+=smoothstep(1.8,1.,e)*smoothstep(.6,1.,e)*sp*.05;
  f+=smoothstep(.12,.35,abs(nx))*.015;
  if(dep<1.2)f+=abs(nx)*.4;
  if(uTap.z>0.){float td=length(w-uTap.xy);if(td<uTap.w){float k=1.-td/uTap.w;nx-=uTap.z*k*k;f+=.7*k*uTap.z;}}
  if(dep<.05)nx=0.;
  gl_FragColor=vec4(nx,h,clamp(f,0.,1.),1.);}`
});
const simScene = new THREE.Scene(), simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), simMat));

// ================= reflection + refraction targets =================
const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
const refrRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
refrRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);   // how far down you are really looking
const mirrorCam = new THREE.PerspectiveCamera(); mirrorCam.layers.enable(ABOVE); const mirrorVP = new THREE.Matrix4();
const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), .35)];
const resU = new THREE.Vector2(1, 1);

// ================= water =================
const WAVES = [new THREE.Vector4(.95, .31, .10, 26), new THREE.Vector4(-.37, .93, .06, 15), new THREE.Vector4(.76, -.65, .035, 9), new THREE.Vector4(-.98, -.2, .12, 34)];
const boatU = new THREE.Vector4(0, 0, 0, 1);
const wMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  defines: {},
  uniforms: {
    uTime: timeU, uDepth: { value: depthTex }, uSim: { value: null }, uRefl: { value: reflRT.texture }, uRefr: { value: refrRT.texture }, uRefrZ: { value: refrRT.depthTexture }, uNF: { value: new THREE.Vector2(.3, 6000) }, uNight: nightU, uRefrT: { value: new THREE.Vector2() }, uRes: { value: resU },
    uMVP: { value: mirrorVP }, uWaves: { value: WAVES }, uSun: { value: SUN }, uSunCol: { value: SUNC }, uFog: { value: HOR }, uZen: { value: ZEN },
    uFogD: { value: .0023 }, uBoat: { value: boatU }, uRain: rainU, uBio: bioU, uFireL: fireLU, uLanL: lanLU, uReflOn: { value: 1 }, uDetail: { value: 7 }, uUnder: { value: 0 }, uUWCol: { value: new THREE.Color() }, uUWSun: DU.uSunL
  },
  vertexShader: `uniform float uTime;uniform sampler2D uDepth,uSim;uniform vec4 uWaves[4];
  varying vec3 vW;varying float vD,vH,vFade;
  void main(){vec3 w=(modelMatrix*vec4(position,1.)).xyz;
  float d=texture2D(uDepth,w.xz/${DS.toFixed(1)}+.5).r*40.-10.;float fade=clamp(d/4.,.15,1.);
  vec3 o=vec3(0.);for(int i=0;i<4;i++){vec4 v=uWaves[i];float k=6.2831853/v.w,c=sqrt(9.8/k),f=k*(dot(v.xy,w.xz)-c*uTime);o.y+=v.z*fade*sin(f);o.xz+=.6*v.z*fade*v.xy*cos(f);}
  vec2 su=w.xz/${SS.toFixed(1)}+.5;if(su.x>0.&&su.x<1.&&su.y>0.&&su.y<1.)o.y+=texture2D(uSim,su).r;
  w+=o;vW=w;vD=d;vH=o.y;vFade=fade;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
  fragmentShader: `uniform vec3 uUWCol,uUWSun;uniform float uUnder;uniform vec4 uFireL,uLanL;uniform float uTime,uFogD,uReflOn,uDetail,uBio,uRain;uniform sampler2D uSim,uRefl,uRefr;uniform highp sampler2D uRefrZ;uniform float uNight;uniform vec2 uRes,uNF,uRefrT;uniform mat4 uMVP;uniform vec4 uWaves[4];
  uniform vec3 uSun,uSunCol,uFog,uZen;uniform vec4 uBoat;
  varying vec3 vW;varying float vD,vH,vFade;${GLSL_NOISE}
  float eyeZ(vec2 u){return uNF.x*uNF.y/(uNF.y-(uNF.y-uNF.x)*texture2D(uRefrZ,u).r);}
  void main(){
  vec2 d=vW.xz-uBoat.xy,fw=uBoat.zw,sd=vec2(fw.y,-fw.x);float qf=dot(d,fw),qs=dot(d,sd);
  float e=(qf*qf)/(5.7*5.7)+(qs*qs)/(1.55*1.55);if(e<1.)discard;
  float dist=length(cameraPosition-vW);vec3 V=(cameraPosition-vW)/dist;
  vec2 g=vec2(0.);
  for(int i=0;i<4;i++){vec4 v=uWaves[i];float k=6.2831853/v.w,c=sqrt(9.8/k),f=k*(dot(v.xy,vW.xz)-c*uTime);g+=v.z*vFade*k*cos(f)*v.xy;}
  float df=1./(1.+dist*.025);
  for(int i=0;i<9;i++){if(float(i)>=uDetail)break;float a=float(i)*2.39996+.4;vec2 D=vec2(cos(a),sin(a));float L=.9+float(i)*.6,k=6.2831853/L,c=sqrt(9.8/k);
   g+=.08*df*cos(k*(dot(D,vW.xz)-c*uTime*.8)+float(i)*1.7)*D*(.6+.4*vn(vW.xz*.15+float(i)));}
  vec2 su=vW.xz/${SS.toFixed(1)}+.5;float foamW=0.,simE=0.;
  if(su.x>0.&&su.x<1.&&su.y>0.&&su.y<1.){float t=${(1 / SN).toFixed(6)},s=${(SS / SN).toFixed(4)}*2.;
   vec2 sg=vec2(texture2D(uSim,su+vec2(t,0.)).r-texture2D(uSim,su-vec2(t,0.)).r,texture2D(uSim,su+vec2(0.,t)).r-texture2D(uSim,su-vec2(0.,t)).r)/s;g+=sg*1.4;simE=length(sg);
   foamW=texture2D(uSim,su).b;}
  if(uRain>.01&&dist<90.){vec2 rp=vW.xz*.9;vec2 gr=vec2(0.);
   for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 c=floor(rp)+vec2(float(i),float(j));float h=hs(c);vec2 ctr=c+vec2(fract(h*13.7),fract(h*71.3));
    float tt=fract(uTime*.85+h*17.);float r=tt*.8;vec2 dv=rp-ctr;float dl=length(dv);gr+=dv/(dl+.001)*exp(-pow((dl-r)*12.,2.))*(1.-tt)*cos((dl-r)*30.);}
   g+=gr*uRain*.5*(1.-dist/90.);}
  if(uUnder>.5){float k=1./(1.+dist*.05);   // seen from below the small ripples matter most: they break up the window and the mirror
   for(int i=0;i<10;i++){float a=float(i)*2.1+.9;vec2 D=vec2(cos(a),sin(a));float q=2.6+float(i)*2.3;g+=(.088-.0035*float(i))*k*cos(q*dot(D,vW.xz)-sqrt(9.8*q)*uTime*.7+float(i)*2.3+1.6*vn(vW.xz*.6+float(i)*3.))*D;}g*=1.35;}
  vec3 N=normalize(vec3(-g.x,1.,-g.y));
  if(uUnder>.5){   // the surface seen from below: a bright round window of sky straight up (Snell's window), a mirror of the deep outside it
   vec3 Nd=-N;float ci=max(dot(Nd,V),0.);float sinI=sqrt(1.-ci*ci);
   // exact mirror strength from below: past about 49 degrees the surface reflects everything
   float k2=1.-1.7778*sinI*sinI,Fr=1.;vec3 skyT=vec3(0.);
   if(k2>0.){float ct=sqrt(k2),rs=(1.3333*ci-ct)/(1.3333*ci+ct),rp=(1.3333*ct-ci)/(1.3333*ct+ci);Fr=.5*(rs*rs+rp*rp);
    vec3 T=normalize(-V*1.3333-Nd*(1.3333*ci-ct)*-1.);T.y=max(T.y,0.);
    skyT=mix(uFog,uZen,pow(T.y,.45))*1.55;float tl=.10+.09*vn(vec2(atan(T.x,T.z)*9.,2.))+.05*vn(vec2(atan(T.x,T.z)*31.,5.));skyT=mix(skyT*vec3(.10,.16,.07),skyT,smoothstep(tl,tl+.03,T.y));   // the far shore squeezed around the rim
    float sunS=max(dot(T,uSun),0.);skyT+=uSunCol*(pow(sunS,260.)*22.+pow(sunS,14.)*1.1)*(1.-uNight*.9);}
   vec3 Rf=reflect(-V,Nd);Rf.y=-abs(Rf.y);
   vec3 deep=uUWCol*(.25+.95*clamp(1.+Rf.y*1.9,0.,1.))+vec3(.026,.040,.022)*uUWSun*clamp(-Rf.y*2.4-.35,0.,1.);   // the sunlit bed, mirrored in the ripples
   vec3 c=mix(skyT,deep,Fr);
   if(uBio>.01)c+=vec3(.12,.85,1.)*foamW*uBio*1.5;
   gl_FragColor=vec4(c,1.);return;}
  float cosT=max(dot(N,V),0.);float fres=.02+.98*pow(1.-cosT,5.);
  vec3 R=reflect(-V,N);
  vec3 skyR=mix(uFog,uZen,pow(clamp(R.y,0.,1.),.5));
  vec3 refl=skyR;
  if(uReflOn>.5){vec4 mc=uMVP*vec4(vW.x,0.,vW.z,1.);vec2 ruv=clamp(mc.xy/mc.w*.5+.5+N.xz*.05,.002,.998);refl=texture2D(uRefl,ruv).rgb;}
  float rs=max(dot(R,uSun),0.);vec3 spec=uSunCol*(pow(rs,700.)*mix(80.,6.,uBio)+pow(rs,90.)*mix(.9,.12,uBio));
  float dd=max(vD,0.);
  vec3 col;float alpha;
#ifdef REFR
  vec2 suv=gl_FragCoord.xy/uRes;vec2 ruv2=clamp(suv+N.xz*.035*clamp(dd*.4,0.,1.),.001,.999);
  float zw=1./gl_FragCoord.w,zr=eyeZ(ruv2);if(zr<zw){ruv2=suv;zr=eyeZ(suv);}
  vec3 under=texture2D(uRefr,ruv2).rgb;
  zr=(zr+max(eyeZ(ruv2+uRefrT),zw)+max(eyeZ(ruv2-uRefrT),zw)+max(eyeZ(ruv2+uRefrT*vec2(1.,-1.)),zw)+max(eyeZ(ruv2-uRefrT*vec2(1.,-1.)),zw))*.2;   // soft edges
  // real water between you and what you see, along the bent ray
  float L=min(max(zr-zw,0.)*dist/zw*V.y,40.)/sqrt(1.-(1.-V.y*V.y)*.565);
  vec3 tr=exp(-vec3(.190,.040,.021)*L);
  vec3 scat=mix(vec3(.015,.27,.38),vec3(.004,.085,.22),1.-exp(-L*.085))*(1.-exp(-L*.07))*(.55+.6*max(uSun.y,0.))*dot(uSunCol,vec3(.3,.55,.15))*.9;
  scat+=vec3(.015,.09,.11)*clamp(vH*3.,0.,1.);
  scat*=1.-uBio*.45;
  col=(under*tr+scat)*(1.-fres)+refl*fres+spec;alpha=1.;
#else
  vec3 body=mix(vec3(.04,.36,.44),vec3(.006,.10,.22),1.-exp(-dd*.1));
  body*=(.55+.6*max(uSun.y,0.))*dot(uSunCol,vec3(.3,.55,.15))*.95;body+=vec3(.015,.09,.11)*clamp(vH*3.,0.,1.);
  float a=1.-exp(-dd*.075);
  body*=1.-uBio*.45;
  col=body*a*(1.-fres)+refl*fres+spec;alpha=a*(1.-fres)+fres;
#endif
  float n1=vn(vW.xz*.7+uTime*.15),n2=vn(vW.xz*2.1-uTime*.2);
  float shore=smoothstep(1.3,.05,vD)*smoothstep(.35,.8,n1*.55+n2*.25+.35*sin(vD*7.-uTime*1.7));
  float wake=foamW*smoothstep(.3,.75,n2*.75+foamW*.5)*.8;
  float foam=clamp(shore+wake,0.,1.)*smoothstep(-.3,.05,vD);
  vec3 fc=vec3(.9,.95,.94)*(.6+.5*max(uSun.y,0.))*dot(uSunCol,vec3(.3,.55,.15))*1.15;
  col=mix(col,fc,foam*(1.-uBio*.75));alpha=mix(alpha,1.,foam*(1.-uBio*.5));
  if(uBio>.01){vec3 bio=vec3(.12,.85,1.);float sp=.45+.55*vn(vW.xz*5.+uTime*.8)*vn(vW.xz*1.7-uTime*.3);
   float gl=(wake*2.4+shore*1.1+clamp(simE*4.,0.,1.6)+foamW*.6)*sp*uBio;
   col+=bio*gl*2.2;alpha=max(alpha,clamp(gl,0.,1.));}
  col*=1.-.35*exp(-(e-1.)*1.6);
  if(uFireL.w>.01){vec3 L=uFireL.xyz-vW;float ld=length(L);col+=vec3(1.,.55,.2)*pow(max(dot(R,L/ld),0.),260.)*uFireL.w*14./(1.+ld*.03);}
  if(uLanL.w>.01){vec3 L=uLanL.xyz-vW;float ld=length(L);col+=vec3(1.,.66,.33)*pow(max(dot(R,L/ld),0.),300.)*uLanL.w*6./(1.+ld*.15);}
  float fg=1.-exp(-pow(uFogD*dist,2.));col=mix(col,uFog,fg);alpha=mix(alpha,1.,fg);
  gl_FragColor=vec4(col,alpha);}`
});
const water = new THREE.Mesh(lakeSheet(104), wMat); let sheetN = 104;
water.frustumCulled = false; scene.add(water);
const under = createUnderwater({ scene, bedAt, timeU, nightU, fillU, tintU: bedTintU });
const BASEA = WAVES.map(w => w.z);
function waveH(x, z, t) {
  let y = 0; const d = Math.max(0, -H(x, z)), fade = Math.min(Math.max(d / 4, .15), 1);
  for (const v of WAVES) { const k = 6.2831853 / v.w, c = Math.sqrt(9.8 / k); y += v.z * fade * Math.sin(k * (v.x * x + v.y * z - c * t)); }
  return y;
}

// ================= boat (fishing trawler, 12 m, bow along +Z, waterline at y=0) =================
const BL = 6, BW = 1.75; // half length, half beam in metres
const boat = new THREE.Group(); scene.add(boat);
new GLTFLoader().load(new URL('../models/fishing_boat.glb', import.meta.url).href, g => {
  g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.vertexColors = true;
    // the dark window glass glows warm at dusk and night, like a lamp inside the wheelhouse
    o.material.onBeforeCompile = sh => { sh.uniforms.uWin = winU; sh.fragmentShader = 'uniform float uWin;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\nif(vColor.r<.07&&vColor.g<.07&&vColor.b<.08)totalEmissiveRadiance+=vec3(1.,.62,.28)*uWin;\n#endif'); };
    o.material.needsUpdate = true; } });
  boat.add(g.scene);
}, undefined, () => { $('err').textContent = 'The boat model could not load.'; });

// ---- a chill angler: sits on the hatch facing the wake, rod over the stern ----
const lantern = {};
{
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.3, 6), new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: .6 }));
  pole.position.set(.95, 1.75, -2.2); boat.add(pole);
  lantern.glass = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, .22, 10), new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffa24a, emissiveIntensity: .2, roughness: .3 }));
  lantern.pivot = new THREE.Group(); lantern.pivot.position.set(.95, 2.62, -2.2); boat.add(lantern.pivot);
  const hook = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .1, 4), new THREE.MeshStandardMaterial({ color: 0x2a2b2e })); hook.position.y = -.05; lantern.pivot.add(hook);
  lantern.glass.position.set(0, -.17, 0); lantern.pivot.add(lantern.glass);
  lantern.light = new THREE.PointLight(0xffa860, 0, 16, 2); lantern.light.position.set(0, -.22, 0); lantern.pivot.add(lantern.light);
}
// ---- helm at the bow: pedestal, console, brass compass and a wooden ship's wheel ----
const helm = new THREE.Group(); helm.position.set(0, 1.14, 4.85); helm.visible = false; boat.add(helm);
const wheelG = new THREE.Group();
{
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4228, roughness: .55 }), brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: .3, metalness: .85 });
  const ped = new THREE.Mesh(new THREE.BoxGeometry(.24, 1.0, .24), wood); ped.position.y = .5; helm.add(ped);
  const top = new THREE.Mesh(new THREE.BoxGeometry(.72, .07, .42), wood); top.position.set(0, 1.02, .08); top.rotation.x = .25; helm.add(top);
  const comp = new THREE.Mesh(new THREE.SphereGeometry(.05, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass); comp.position.set(.26, 1.08, .14); helm.add(comp);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(.048, 20), new THREE.MeshStandardMaterial({ color: 0x0d1a1c, roughness: .1, metalness: .3 })); glass.rotation.x = -Math.PI / 2; glass.position.set(.26, 1.081, .14); helm.add(glass);
  wheelG.position.set(0, 1.28, -.08); wheelG.rotation.x = -.3; wheelG.scale.setScalar(.8); helm.add(wheelG);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.3, .022, 10, 40), wood); wheelG.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(.12, .015, 8, 24), wood); wheelG.add(rim2);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .08, 16), brass); hub.rotation.x = Math.PI / 2; wheelG.add(hub);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, sp = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .34, 6), wood);
    sp.position.set(Math.cos(a) * .17, Math.sin(a) * .17, 0); sp.rotation.z = a - Math.PI / 2; wheelG.add(sp);
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(.022, .016, .11, 8), wood);
    hd.position.set(Math.cos(a) * .375, Math.sin(a) * .375, 0); hd.rotation.z = a - Math.PI / 2; wheelG.add(hd);
  }
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .2, 8), brass); shaft.rotation.x = Math.PI / 2; shaft.position.set(0, 1.25, .03); helm.add(shaft);
  helm.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
}
const crew = new THREE.Group(); crew.position.set(0, 1.42, -1.25); crew.rotation.y = Math.PI; boat.add(crew);
const angler = {};
{
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: .85 });
  const skin = M(0xc68b66), shirt = M(0xe9e2d2), shorts = M(0x3b5068), straw = M(0xd8b46a), band = M(0x9c4a3a), dark = M(0x222428);
  const Y = new THREE.Vector3(0, 1, 0);
  const limb = (parent, a, b, r, m) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(.01, L - 2 * r), 4, 8), m);
    o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(Y, d.normalize()); o.castShadow = true; parent.add(o); return o;
  };
  const body = new THREE.Group(); body.rotation.x = -.12; crew.add(body); angler.body = body;
  limb(body, [0, .12, 0], [0, .52, -.02], .18, shirt);
  for (const s of [-1, 1]) {                                  // legs: thighs forward, shins hanging
    limb(crew, [s * .1, .06, .02], [s * .11, .07, .4], .085, shorts);
    limb(crew, [s * .11, .06, .42], [s * .12, -.34, .47], .065, skin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(.1, .06, .2), dark); foot.position.set(s * .12, -.38, .52); crew.add(foot);
    limb(body, [s * .2, .55, -.02], [s * .14, .36, .2], .055, shirt);   // upper arm
    limb(body, [s * .14, .36, .2], [s * .03, .4, .36], .05, skin);     // forearm to the rod grip
  }
  const head = new THREE.Group(); head.position.set(0, .8, -.03); body.add(head); angler.head = head;
  const h = new THREE.Mesh(new THREE.SphereGeometry(.13, 16, 12), skin); h.castShadow = true; head.add(h);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(.32, .34, .02, 20), straw); brim.position.y = .08; brim.rotation.x = .08; head.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(.13, .15, .13, 16), straw); crown.position.y = .15; head.add(crown);
  const rib = new THREE.Mesh(new THREE.CylinderGeometry(.152, .152, .035, 16), band); rib.position.y = .11; head.add(rib);
  brim.castShadow = crown.castShadow = true;
  // rod + line
  const rod = new THREE.Group(); rod.position.set(0, .4, .36); body.add(rod); angler.rod = rod;
  limb(rod, [0, -.15, -.25], [0, 1.75, 4.1], .014, dark);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .05, 10), M(0x8a8f96)); reel.rotation.z = Math.PI / 2; reel.position.set(.05, -.02, .05); rod.add(reel);
  angler.tip = new THREE.Vector3(0, 1.75, 4.1);
  const lg = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, () => new THREE.Vector3()));
  angler.line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xf4efe6, transparent: true, opacity: .55 })); crew.add(angler.line);
  angler.bob = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), M(0xe4572e)); crew.add(angler.bob);
}
const _tip = new THREE.Vector3(), _end = new THREE.Vector3();
function updateAngler(t) {
  angler.body.scale.y = 1 + Math.sin(t * 1.6) * .012;                       // breathing
  angler.head.rotation.y = Math.sin(t * .23) * .35 + Math.sin(t * .07) * .2;   // slow look around
  angler.head.rotation.x = .1 + Math.sin(t * .31) * .05;
  angler.rod.rotation.x = Math.sin(t * .9) * .025;
  angler.rod.updateMatrixWorld(); angler.body.updateMatrixWorld();
  _tip.copy(angler.tip).applyMatrix4(angler.rod.matrixWorld); crew.worldToLocal(_tip);
  _end.set(.2 * Math.sin(t * .4), -1.42 + Math.sin(t * 1.3) * .03, 8.2);       // float sits on the water behind the stern
  const pos = angler.line.geometry.attributes.position;
  for (let i = 0; i < 16; i++) { const u = i / 15; pos.setXYZ(i, _tip.x + (_end.x - _tip.x) * u, _tip.y + (_end.y - _tip.y) * u - Math.sin(u * Math.PI) * .45, _tip.z + (_end.z - _tip.z) * u); }
  pos.needsUpdate = true; angler.bob.position.copy(_end);
}

// spray
const SPN = 500, spPos = new Float32Array(SPN * 3).fill(-999), spVel = new Float32Array(SPN * 3), spLife = new Float32Array(SPN);
const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: dotTex, color: 0xeef6f5, size: .22, transparent: true, opacity: .75, depthWrite: false }));
spray.frustumCulled = false; scene.add(spray); let spI = 0;
const dv = createDivingView({ renderer, camera, dotTex, timeU, sunDir: SUN }), garden = createDiveGarden({ scene, bedAt, timeU }), swimArms = createSwimArms({ scene, camera, timeU });
let uwWas = false; window.__dv = dv; window.__S = () => S; window.__apply = () => apply();

// ================= post processing =================
const gradeShader = {
  uniforms: { tDiffuse: { value: null }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.06 }, uTime: timeU, uGrain: { value: .02 }, uUW: { value: 0 }, uUWCol: { value: new THREE.Color() }, uUWDeep: { value: 0 }, uBreath: { value: 1 } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 uLift,uGain,uUWCol;uniform float uSat,uTime,uGrain,uUW,uUWDeep,uBreath;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 uv=vUv;
  if(uUW>0.)uv+=uUW*vec2(sin(uv.y*22.+uTime*1.3),cos(uv.x*17.+uTime*1.1))*.0016;   // the soft swim of light under water
  vec3 c=texture2D(tDiffuse,uv).rgb;
  if(uUW>0.){float l0=dot(c,vec3(.3,.55,.15));c*=1.-uUW*uUWDeep*.15;c=mix(c,mix(c,c*c*(3.-2.*c),.20),uUW);{float lu=dot(c,vec3(.3,.55,.15));c=mix(c,mix(vec3(lu),c,.86),uUW);}
   float r=length((uv-.5)*vec2(1.3,1.));c*=1.-uUW*smoothstep(.45,1.1,r)*(.16+(1.-uBreath)*.6);}
  c=c*uGain+uLift*(1.-c);float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,uSat);c=(c-.5)*1.04+.5;
  c*=mix(1.,.8,smoothstep(.5,1.2,length((vUv-.5)*vec2(1.3,1.))*1.4));
  c+=(h(vUv*vec2(1731.,977.)+fract(uTime*7.3))-.5)*uGrain*(1.-l*.6);
  gl_FragColor=vec4(c,1.);}`
};
// soft light rays from the sun through mist and haze (screen-space radial sampling, linear HDR)
const raysShader = {
  uniforms: { tDiffuse: { value: null }, uSunUv: { value: new THREE.Vector2(.5, .5) }, uAmt: { value: 0 }, uCol: { value: SUNC } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 uSunUv;uniform float uAmt;uniform vec3 uCol;varying vec2 vUv;
  void main(){vec4 base=texture2D(tDiffuse,vUv);if(uAmt<.001){gl_FragColor=base;return;}
  vec2 d=(uSunUv-vUv)/16.;vec2 p=vUv;float acc=0.,w=1.;
  for(int i=0;i<16;i++){p+=d;vec3 s=texture2D(tDiffuse,clamp(p,0.,1.)).rgb;acc+=max(dot(s,vec3(.3,.55,.15))-.75,0.)*w;w*=.95;}
  float fall=1.-smoothstep(0.,.9,length((vUv-uSunUv)*vec2(1.6,1.)));
  gl_FragColor=vec4(base.rgb+uCol*acc*.1*uAmt*fall,base.a);}`
};
let composer, bloom = null, builtAA = -1, gradePass = null, raysPass = null, fxaa = null;
function makeComposer() {
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: S.aa ? 4 : 0 }); rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);   // the diving view reads how far away things are
  composer = new EffectComposer(renderer, rt);
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);   // its own: a cloned one shares the same GPU texture, and drawing while reading it goes black without anti-aliasing
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(dv.pass);
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), curP ? .3 + curP.night * .15 : .3, .55, .92); composer.addPass(bloom);
  raysPass = new ShaderPass(raysShader); composer.addPass(raysPass);
  composer.addPass(new OutputPass());
  fxaa = null; if (!S.aa) { fxaa = new ShaderPass(FXAAShader); composer.addPass(fxaa); }   // the light levels have no multisampling: one cheap pass takes the stair-steps off
  gradePass = new ShaderPass(gradeShader); composer.addPass(gradePass);
  if (curP) applyP(curP);
  builtAA = S.aa;
}

// ================= apply settings =================
let builtRefr = null, builtShadow = -1;
const dyn = createDynRes(() => apply(), { max: touch ? 1.25 : 1 });
let gfxKey = '';
// the little line top left: the controls for what you're doing right now
function setHint() {
  if (!started) return; const at = modes.name;
  $('hint').textContent = at === 'swimming' ? (touch ? 'left side swims · right side looks' : 'wasd to swim · shift for faster · drag to look')
    : at === 'walking' ? (touch ? 'left side walks · right side looks' : 'wasd to walk · shift to run · drag to look')
    : at === 'sitting' ? 'drag to look around'
    : at === 'driving' ? (touch ? 'left side drives · right side looks · or just cruise' : 'wasd to drive · drag to look · or just cruise')
    : S.view === 'helm' ? 'drag low to turn the wheel · drag high to look around'
    : touch ? 'left side drives · right side looks · or just cruise' : 'wasd to drive · drag to look · or just cruise';
}
modes.changed = () => { setHint(); $('roadGo').textContent = modes.name === 'driving' ? 'back to boat' : 'drive the road'; };
function apply() {
  if (builtAA !== S.aa) { makeComposer(); gfxKey = ''; }
  // phones get a lower pixel-ratio ceiling per preset. This is where sharpness starts; "keep it smooth" eases it down on phones that can't hold it
  const cap = touch ? ({ lite: .9, low: 1.15, medium: 1.5, high: 1.75, ultra: 2 }[S.preset] || 1.5) : 2;
  const budget = Math.sqrt((PIXELS[S.preset] || 2.6) * 1e6 / (innerWidth * innerHeight));   // a 4K screen or a big tablet doesn't have to fill every pixel
  const dpr = Math.max(Math.min(.5, budget), Math.min(Math.min(devicePixelRatio, 2, cap / Math.max(S.res, .01)) * S.res, budget) * (S.dyn ? dyn.k : 1));
  const key = [dpr.toFixed(3), S.aa, innerWidth, innerHeight, S.refl, S.refr].join('|');
  if (key !== gfxKey) {
    gfxKey = key;
    renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight);
    composer.setPixelRatio(dpr); composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.zoom = Math.max(.8, Math.min(1, .8 + (camera.aspect - .5) * .5)); camera.updateProjectionMatrix();   // held upright: step back a little, so the lake still fits
    renderer.getDrawingBufferSize(resU); if (fxaa) fxaa.uniforms.resolution.value.set(1 / resU.x, 1 / resU.y);
    const rs = S.refl || .25; reflRT.setSize(Math.max(64, resU.x * rs | 0), Math.max(64, resU.y * rs | 0));
    const fs = { .5: .72, 1: 1 }[S.refr] || S.refr || .25; refrRT.setSize(Math.max(64, resU.x * fs | 0), Math.max(64, resU.y * fs | 0)); wMat.uniforms.uRefrT.value.set(.5 / refrRT.width, .5 / refrRT.height);
  }
  wMat.uniforms.uReflOn.value = S.refl ? 1 : 0;
  wMat.uniforms.uDetail.value = S.detail;
  const refr = !!S.refr;
  if (builtRefr !== refr) { if (refr) wMat.defines.REFR = ''; else delete wMat.defines.REFR; wMat.needsUpdate = true; builtRefr = refr; }
  bedTintU.value = refr ? 0 : 1; if (refr) camera.layers.disable(UNDER); else camera.layers.enable(UNDER);
  bloom.enabled = !!S.bloom; cloudsU.value = S.clouds ? 1 : 0;
  if (builtShadow !== S.shadow) {
    renderer.shadowMap.enabled = !!S.shadow; sunL.castShadow = !!S.shadow;
    if (sunL.shadow.map) { sunL.shadow.map.dispose(); sunL.shadow.map = null; }
    sunL.shadow.mapSize.set(S.shadow || 512, S.shadow || 512);
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    builtShadow = S.shadow;
  }
  for (const m of forest) m.count = Math.round(m.userData.full * S.trees);
  { const n = LOD[S.lod].sheet; if (n !== sheetN) { water.geometry.dispose(); water.geometry = lakeSheet(n); sheetN = n; } }
  for (const b of birds) b.g.visible = !light();
  motes.visible = !light();
  document.body.classList.toggle('light', light() || (touch && S.preset !== 'high' && S.preset !== 'ultra'));   // glassy blur behind buttons is surprisingly costly on phones
  if (builtMood !== S.mood) { setMood(S.mood, builtMood === null, moodDur); moodDur = 6; }
  $('night').setAttribute('aria-pressed', S.mood === 'night');
  const hv = S.view === 'helm';
  helm.visible = hv; $('view').textContent = hv ? 'chase view' : 'helm view'; if (modes.name === 'walking') walk.syncBtn(); else if (modes.name === 'sitting') sit.syncBtn(); else if (modes.name === 'driving') drive.syncBtn(); $('helmui').hidden = !hv; document.body.classList.toggle('helm', hv);
  for (const b of document.querySelectorAll('#helmui button')) b.setAttribute('aria-pressed', +b.dataset.t === S.helmThr);
  if (modes.name === 'sailing') { camera.fov = hv ? 62 : 55; camera.near = hv ? .05 : .3; camera.updateProjectionMatrix(); }
  setHint();
  $('cruise').setAttribute('aria-pressed', !!S.cruise); $('motor').setAttribute('aria-pressed', !!S.motor); $('motor').textContent = S.motor ? 'motor on' : 'motor off';
  $('fps').hidden = !S.fps; if (map) map.sync();
  sound.vol.master = S.master; sound.vol.engine = S.motor ? S.engine : 0; sound.vol.nature = S.nature; sound.vol.music = S.music; sound.setVol();
  saveSettings();
}
addEventListener('resize', apply);

// ================= settings UI =================
const pct = v => Math.round(v * 100) + '%';
const UI = [
  ['h', 'Graphics'],
  ['mood', 'Vibe', 'seg', [['sunrise', 'Sunrise'], ['golden', 'Golden'], ['dusk', 'Dusk'], ['day', 'Day'], ['night', 'Night']]],
  ['preset', 'Quality preset', 'seg', [['auto', 'Auto'], ['lite', 'Lite'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High'], ['ultra', 'Ultra']]],
  ['lod', 'World detail', 'seg', [[0, 'Light'], [1, 'Balanced'], [2, 'Full'], [3, 'Max']]],
  ['cap', 'Frame rate', 'seg', [[30, 'Save battery'], [60, 'Smooth'], [0, 'Max']]],
  ['res', 'Resolution', 'range', .5, 1, .05, pct],
  ['refl', 'Reflections', 'seg', [[0, 'Off'], [.35, 'Low'], [.7, 'High']]],
  ['refr', 'Water refraction', 'seg', [[0, 'Off'], [.5, 'Low'], [1, 'High']]],
  ['shadow', 'Shadows', 'seg', [[0, 'Off'], [1024, 'Low'], [2048, 'High']]],
  ['detail', 'Wave detail', 'range', 2, 9, 1, v => v],
  ['trees', 'Forest density', 'range', .2, 1, .05, pct],
  ['bloom', 'Sun glow', 'seg', [[0, 'Off'], [1, 'On']]],
  ['clouds', 'Clouds', 'seg', [[0, 'Off'], [1, 'On']]],
  ['aa', 'Anti-aliasing', 'seg', [[0, 'Off'], [1, 'On']]],
  ['autoq', 'Lower quality if it gets slow', 'seg', [[0, 'Off'], [1, 'On']]],
  ['dyn', 'Keep it smooth (auto sharpness)', 'seg', [[0, 'Off'], [1, 'On']]],
  ['cine', 'Drifting camera when idle', 'seg', [[0, 'Off'], [1, 'On']]],
  ['autohide', 'Hide buttons when idle', 'seg', [[0, 'Off'], [1, 'On']]],
  ['fps', 'Show FPS', 'seg', [[0, 'Off'], [1, 'On']]],
  ['h', 'Map'],
  ['map', 'Map scroll in the corner', 'seg', [[0, 'Off'], [1, 'On']]],
  ['mapq', 'Map sharpness', 'seg', [[1080, 'HD'], [2160, '2K'], [3840, '4K UHD']]],
  ['h', 'World'],
  ['cycle', 'Time flows', 'seg', [[0, 'Off'], [1, 'On']]],
  ['mist', 'Morning mist', 'seg', [[0, 'Off'], [1, 'On']]],
  ['rain', 'Passing showers', 'seg', [[0, 'Off'], [1, 'On']]],
  ['camp', 'Family camp', 'seg', [[0, 'Off'], [1, 'On']]],
  ['deer', 'Deer', 'seg', [[0, 'Off'], [1, 'On']]],
  ['h', 'Sound'],
  ['master', 'Master volume', 'range', 0, 1, .05, pct],
  ['engine', 'Engine', 'range', 0, 1, .05, pct],
  ['nature', 'Water and nature', 'range', 0, 1, .05, pct],
  ['music', 'Chill music', 'range', 0, 1, .05, pct],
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
  const k = b.dataset.k, v = (k === 'preset' || k === 'mood') ? b.dataset.v : +b.dataset.v;
  if (k === 'preset' && v === 'auto') { S.manual = 0; S.autoq = 1; tuneUp(); startProbe(); renderUI(); return; }
  if (k === 'preset') { S.manual = 1; dyn.reset(); Object.assign(S, PRESETS[v], { preset: v }); } else { S[k] = v; if (!['mood', 'cycle', 'mist', 'rain', 'camp', 'deer', 'autoq', 'dyn', 'cine', 'autohide', 'fps', 'cap', 'map', 'mapq'].includes(k)) markCustom(); }
  apply(); renderUI();
});
$('rows').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return; S[k] = +e.target.value;
  const row = UI.find(r => r[0] === k); $('o-' + k).textContent = row[6](S[k]);
  if (!['master', 'engine', 'nature', 'music'].includes(k)) markCustom();
  apply();
});
$('rows').addEventListener('change', renderUI);
$('set').onclick = () => { renderUI(); $('panel').hidden = false; };
$('close').onclick = () => { $('panel').hidden = true; };
$('cruise').onclick = () => { S.cruise = S.cruise ? 0 : 1; cruiseT = null; apply(); };
$('zen').onclick = () => { document.body.classList.toggle('zen'); };
$('motor').onclick = () => { S.motor = S.motor ? 0 : 1; apply(); };
$('view').onclick = () => { if (modes.name === 'driving') { drive.toggleView(); return; } if (modes.name === 'swimming') { swim.toggleView(); return; } if (modes.name === 'walking') { walk.toggleView(); return; } if (modes.name === 'sitting') { sit.toggleView(); return; } S.view = S.view === 'helm' ? 'chase' : 'helm'; apply(); };
$('helmui').onclick = e => { const b = e.target.closest('button[data-t]'); if (!b) return; S.helmThr = +b.dataset.t; apply(); };
addEventListener('keydown', e => { if (e.code === 'KeyE' && !e.repeat) document.getElementById('ctx').click(); if (e.code === 'KeyC' && !e.repeat && modes.name === 'driving') $('cruise').click(); if (e.code === 'KeyV' && !e.repeat && modes.name === 'driving') drive.toggleView(); else if (e.code === 'KeyV' && !e.repeat && modes.name === 'walking') walk.toggleView(); else if (e.code === 'KeyV' && !e.repeat && modes.name === 'sitting') sit.toggleView(); else if (e.code === 'KeyV' && !e.repeat && modes.name === 'swimming') swim.toggleView(); else if (e.code === 'KeyV' && !e.repeat && modes.name === 'sailing') { S.view = S.view === 'helm' ? 'chase' : 'helm'; apply(); } });
$('night').onclick = () => { if (S.mood === 'night') S.mood = S.dayMood || 'golden'; else { S.dayMood = S.mood; S.mood = 'night'; } apply(); renderUI(); };
const fsBtn = $('full');
if (!document.documentElement.requestFullscreen || !document.fullscreenEnabled || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) fsBtn.hidden = true;
fsBtn.onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); };

// ================= input =================
const sound = new Sound();
const st = { x: 0, z: 60, hd: Math.PI, vx: 0, vz: 0, y: 0, pitch: 0, roll: 0, camYaw: 0, thr: 0, steer: 0, wheel: 0, headYaw: 0, headPitch: 0 };
let started = false;
for (let r = 0; r < 200 && H(st.x, st.z) > -3; r += 4) st.z = 60 - r;
// start a little offshore, facing the deer meadow (sun off to the side, so they're easy to see)
{ const [ex, ez] = world.deer.edge, [dx, dz] = world.deer.dir;
  for (const back of [70, 85, 100, 60, 120]) { const x = ex - dx * back, z = ez - dz * back;
    if (H(x, z) < -4 && H(x + dx * 8, z + dz * 8) < -3 && H(x - dz * 4, z + dx * 4) < -3 && H(x + dz * 4, z - dx * 4) < -3) { st.x = x; st.z = z; st.hd = Math.atan2(dx, dz); break; } } }
let lastInput = performance.now(); const poke = () => { lastInput = performance.now(); document.body.classList.remove('idle'); };
['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, poke, { passive: true }));
const keys = {}; addEventListener('keydown', e => { keys[e.code] = 1; }); addEventListener('keyup', e => { keys[e.code] = 0; });
const stick = $('stick'), knob = $('knob'); let joy = null, lookP = null, wheelP = null; const tj = { x: 0, y: 0 };
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); tapStart = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  if (bino.on) { pins.set(e.pointerId, [e.clientX, e.clientY]); if (!lookP) lookP = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
  if (S.view === 'helm' && modes.name === 'sailing' && e.clientY > innerHeight * .55 && !wheelP) { wheelP = { id: e.pointerId, x: e.clientX }; return; }
  if ((S.view !== 'helm' || modes.name !== 'sailing') && e.pointerType === 'touch' && e.clientX < innerWidth * .5 && !joy) {
    joy = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px';
  } else if (!lookP) lookP = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
cv.addEventListener('pointermove', e => {
  if (joy && e.pointerId === joy.id) {
    let dx = e.clientX - joy.x, dy = e.clientY - joy.y; const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; }
    tj.x = dx / 50; tj.y = -dy / 50; knob.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (wheelP && e.pointerId === wheelP.id) { st.wheel = Math.max(-1, Math.min(1, st.wheel + (e.clientX - wheelP.x) * .0045)); wheelP.x = e.clientX; }
  else if (bino.on) {
    if (pins.has(e.pointerId)) { const prev = [...pins.values()]; pins.set(e.pointerId, [e.clientX, e.clientY]);
      if (pins.size === 2) { const now = [...pins.values()], d0 = Math.hypot(prev[0][0] - prev[1][0], prev[0][1] - prev[1][1]), d1 = Math.hypot(now[0][0] - now[1][0], now[0][1] - now[1][1]); if (d0 > 0) { bino.zoom = Math.max(2, Math.min(14, bino.zoom * d1 / d0)); $('binoZoom').value = bino.zoom; } return; } }
    if (lookP && e.pointerId === lookP.id) { bino.yaw -= (e.clientX - lookP.x) * .005 / bino.zoom * 1.6; bino.pitch = Math.max(-.6, Math.min(.6, bino.pitch - (e.clientY - lookP.y) * .005 / bino.zoom * 1.6)); lookP.x = e.clientX; lookP.y = e.clientY; }
  }
  else if (lookP && e.pointerId === lookP.id) {
    if (modes.name === 'driving') drive.lookBy(e.clientX - lookP.x, e.clientY - lookP.y);
    else if (modes.name === 'walking') walk.lookBy(e.clientX - lookP.x, e.clientY - lookP.y);
    else if (modes.name === 'sitting') sit.lookBy(e.clientX - lookP.x, e.clientY - lookP.y);
    else if (modes.name === 'swimming') swim.lookBy(e.clientX - lookP.x, e.clientY - lookP.y);
    else if (S.view === 'helm') { st.headYaw = Math.max(-1.3, Math.min(1.3, st.headYaw - (e.clientX - lookP.x) * .004)); st.headPitch = Math.max(-.45, Math.min(.5, st.headPitch - (e.clientY - lookP.y) * .003)); }
    else st.camYaw -= (e.clientX - lookP.x) * .006;
    lookP.x = e.clientX; lookP.y = e.clientY;
  }
});
let tapStart = null; const taps = [], ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), wplane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
function tapWater(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  if (ray.ray.intersectPlane(wplane, hitP) && H(hitP.x, hitP.z) < -.3 && hitP.distanceTo(camera.position) < 160) { taps.push({ x: hitP.x, z: hitP.z, s: .45, r: 3.2 }); sound.plop && sound.plop(); }
}
const pins = new Map();
const up = e => {
  pins.delete(e.pointerId);
  if (!bino.on && tapStart && e.pointerId === tapStart.id && !(joy && e.pointerId === joy.id) && performance.now() - tapStart.t < 350 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 10) tapWater(e.clientX, e.clientY);
  tapStart = null; if (joy && e.pointerId === joy.id) { joy = null; tj.x = tj.y = 0; stick.style.display = 'none'; knob.style.transform = ''; } if (lookP && e.pointerId === lookP.id) lookP = null; if (wheelP && e.pointerId === wheelP.id) wheelP = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
document.addEventListener('visibilitychange', () => { document.hidden || paused ? sound.suspend() : sound.resume(); });

// ================= simulation step =================
const clock = new THREE.Clock(); let acc = 0;
const v3 = new THREE.Vector3(), camT = new THREE.Vector3(), look3 = new THREE.Vector3();
// gentle autopilot: wanders between deep spots and steers around shallows
let cruiseT = null;
function pickTarget() {
  if (Math.random() < .45) { const spot = Math.random() < .5 ? world.deer : world.camp, [ex, ez] = spot.edge, [dx, dz] = spot.dir;
    for (const back of [38, 50, 65]) { const x = ex - dx * back, z = ez - dz * back; if (H(x, z) < -3.5) return { x, z }; } } for (let i = 0; i < 200; i++) { const a = Math.random() * 6.28, d = 40 + Math.random() * 150, x = Math.cos(a) * d, z = Math.sin(a) * d; if (H(x, z) < -5) return { x, z }; } return { x: 0, z: 0 }; }
function autopilot() {
  if (!cruiseT || Math.hypot(cruiseT.x - st.x, cruiseT.z - st.z) < 30) cruiseT = pickTarget();
  const want = Math.atan2(cruiseT.x - st.x, cruiseT.z - st.z);
  let best = want, bestScore = 1e9;
  for (let k = -5; k <= 5; k++) {
    const a = want + k * .3; let pen = Math.abs(k) * .3;
    for (const d of [14, 28, 45]) if (H(st.x + Math.sin(a) * d, st.z + Math.cos(a) * d) > -2.6) pen += 60 / d;
    if (pen < bestScore) { bestScore = pen; best = a; }
  }
  let diff = best - st.hd; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return { thr: .42, steer: Math.max(-1, Math.min(1, -diff * 1.6)) };
}
// jumping fish: an arc out of the water with a splash at each end (glows at night)
const fish = new THREE.Group();
{
  const fm = new THREE.MeshStandardMaterial({ color: 0xb9c4cc, metalness: .7, roughness: .3, emissive: 0x0a3a44 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 8), fm); b.scale.set(.8, 1, 3.2); fish.add(b);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(.12, .25, 4), fm); tail.rotation.x = -Math.PI / 2; tail.position.z = -.5; tail.scale.x = .25; fish.add(tail);
  fish.visible = false; scene.add(fish);
}
let fishT = -1, nextFish = 6; const fishA = new THREE.Vector3(), fishB = new THREE.Vector3();
function fishStep(dt, t) {
  if (fishT < 0) {
    if (t < nextFish) return;
    nextFish = t + (curP && curP.night > .5 ? 2.5 : 6) + Math.random() * 6;
    const a = st.hd + (Math.random() - .5) * 2.2, d = 14 + Math.random() * 30, x = st.x + Math.sin(a) * d, z = st.z + Math.cos(a) * d;
    if (H(x, z) > -1.5) return;
    const dir = Math.random() * 6.28, len = 1.8 + Math.random() * 1.6;
    fishA.set(x, 0, z); fishB.set(x + Math.cos(dir) * len, 0, z + Math.sin(dir) * len);
    const FS = curP && curP.night > .5 ? ['glowing mahseer', 'golden mahseer'] : ['golden mahseer', 'rohu', 'catla']; fish.userData.sp = FS[Math.random() * FS.length | 0];
    fish.userData.k = fish.userData.sp === 'rohu' ? .9 : fish.userData.sp === 'catla' ? 1.25 : 1.1; fish.scale.setScalar(fish.userData.k * 1.3);
    fishT = 0; fish.visible = true; taps.push({ x, z, s: .3, r: 1.8 }); sound.splash && sound.splash(.6);
    return;
  }
  fishT += dt / .85; const u = Math.min(fishT, 1);
  fish.position.lerpVectors(fishA, fishB, u); fish.position.y = Math.sin(u * Math.PI) * 1.1 - .1;
  fish.lookAt(fishB.x, fish.position.y + Math.cos(u * Math.PI) * 1.4, fishB.z);
  if (u >= 1) { fish.visible = false; fishT = -1; taps.push({ x: fishB.x, z: fishB.z, s: .35, r: 2 }); sound.splash && sound.splash(1); }
}
const hEu = new THREE.Euler(), hQ = new THREE.Quaternion(), camLook = new THREE.Vector3(0, 2, 40);
function step(dt, t) {
  moodStep(dt); fishStep(dt, t);
  const kT = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? .5 : 0), kS = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const driveB = modes.name === 'sailing' && !st.dock && !st.moored;
  const hv = S.view === 'helm' && modes.name === 'sailing';
  if (hv && !wheelP) st.wheel *= Math.exp(-.7 * dt);                     // wheel drifts back to centre on its own
  const HT = [0, .3, .62];
  let thr = Math.max(-.5, Math.min(1, kT + tj.y + (hv && !kT ? HT[S.helmThr] : 0))), steer = Math.max(-1, Math.min(1, kS + tj.x + (hv ? st.wheel : 0)));
  const manual = driveB && (kT !== 0 || kS !== 0 || tj.x !== 0 || tj.y !== 0 || !!wheelP || (hv && Math.abs(st.wheel) > .05));
  if (!driveB) { thr = 0; steer = 0; }
  else if (S.cruise && !manual) { const a = autopilot(); thr = a.thr; steer = a.steer; }
  wheelG.rotation.z += (-steer * 2.4 - wheelG.rotation.z) * Math.min(1, dt * 3);
  const boost = keys.ShiftLeft || keys.ShiftRight ? 1.45 : 1;
  st.thr += (thr - st.thr) * Math.min(1, dt * 3); st.steer += (steer - st.steer) * Math.min(1, dt * 5);
  const fx = Math.sin(st.hd), fz = Math.cos(st.hd);
  st.vx += fx * st.thr * 3.2 * boost * dt; st.vz += fz * st.thr * 3.2 * boost * dt;
  let vf = st.vx * fx + st.vz * fz, vs = st.vx * fz - st.vz * fx; vf *= Math.exp(-(modes.name === 'swimming' ? 1.1 : .35) * dt); vs *= Math.exp(-1.8 * dt);   // nobody aboard: it settles and waits for you
  st.vx = fx * vf + fz * vs; st.vz = fz * vf - fx * vs;
  st.hd -= st.steer * .6 * Math.min(Math.max(Math.abs(vf) / 4, .3), 1) * Math.sign(vf || 1) * dt;
  st.x += st.vx * dt; st.z += st.vz * dt;
  const nfx = Math.sin(st.hd), nfz = Math.cos(st.hd);
  for (const [a, b] of [[6.3, 0], [-6.2, 0], [2, 1.85], [2, -1.85], [-3, 1.85], [-3, -1.85]]) {
    const px = st.x + nfx * a + nfz * b, pz = st.z + nfz * a - nfx * b, h = H(px, pz), lim = -1.6;
    if (h > lim) {
      let gx = H(px + .6, pz) - H(px - .6, pz), gz = H(px, pz + .6) - H(px, pz - .6); const gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
      const push = Math.min((h - lim) * .6 + .03, .6); st.x -= gx * push; st.z -= gz * push;
      const vn = st.vx * gx + st.vz * gz; if (vn > 0) { st.vx -= gx * vn * 1.4; st.vz -= gz * vn * 1.4; st.vx *= .85; st.vz *= .85; }
    }
  }
  const Rr = Math.hypot(st.x, st.z), RM = SS / 2 - 20; if (Rr > RM) { st.x *= RM / Rr; st.z *= RM / Rr; }
  dockStep(dt);
  const hb = waveH(st.x + nfx * 5, st.z + nfz * 5, t), hs = waveH(st.x - nfx * 5, st.z - nfz * 5, t),
    hp = waveH(st.x + nfz * 1.6, st.z - nfx * 1.6, t), hq = waveH(st.x - nfz * 1.6, st.z + nfx * 1.6, t);
  const sp = Math.hypot(st.vx, st.vz), spN = sp * 1.55;
  const ty = (hb + hs + hp + hq) / 4 + Math.min(sp / 9, 1) * .1 + Math.sin(t * .9) * .03,
    tp = -Math.atan((hb - hs) / 10) - Math.min(Math.max(vf, 0) / 9, 1) * .03 + Math.sin(t * .7) * .006,
    tr = -Math.atan((hp - hq) / 3.2) + st.steer * .06 * Math.min(sp / 7, 1) + Math.sin(t * .55) * .01;
  const k = Math.min(1, dt * 2.2); st.y += (ty - st.y) * k; st.pitch += (tp - st.pitch) * k; st.roll += (tr - st.roll) * k;
  boat.position.set(st.x, st.y, st.z); boat.rotation.set(st.pitch, st.hd, st.roll, 'YXZ');
  boatU.set(st.x, st.z, nfx, nfz);
  // angler: calm idle (breathing, looking around, rod bob)
  if (crew.visible) updateAngler(t);
  // spray
  if (sp > 3) {
    const n = Math.min(6, (sp - 3) * 1.1) | 0;
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1, j = spI; spI = (spI + 1) % SPN;
      spPos[j * 3] = st.x + nfx * 4.6 + nfz * 1.1 * s; spPos[j * 3 + 1] = st.y + .2; spPos[j * 3 + 2] = st.z + nfz * 4.6 - nfx * 1.1 * s;
      const out = 1.5 + sp * .25 + Math.random();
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
  if (window.__camOverride) { const c = window.__camOverride; camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); }
  else if (modes.name !== 'sailing') { /* the walking camera is driven by its mode */ }
  else if (bino.on) {
    camera.position.set(st.x + Math.sin(st.hd) * 2.2, st.y + 4.4, st.z + Math.cos(st.hd) * 2.2);
    camera.rotation.set(bino.pitch + Math.sin(t * .8) * .0015 / bino.zoom * 4, bino.yaw + Math.PI + Math.sin(t * .6) * .002 / bino.zoom * 4, 0, 'YXZ');
    const f = 50 / bino.zoom; if (Math.abs(camera.fov - f) > .01) { camera.fov += (f - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
  }
  else if (hv) {
    // helm view: eyes at the bow, horizon kept steady (only a hint of the boat's rocking)
    if (!lookP) { st.headYaw *= Math.exp(-.45 * dt); st.headPitch *= Math.exp(-.45 * dt); }
    hEu.set(st.pitch * .35, st.hd, st.roll * .3, 'YXZ'); hQ.setFromEuler(hEu);
    camera.position.set(0, 2.95 + Math.sin(t * 1.1) * .012, 3.78).applyQuaternion(hQ).add(boat.position);
    camera.rotation.set(-.04 + st.headPitch + st.pitch * .3, st.hd + Math.PI + st.headYaw, -st.roll * .25, 'YXZ');
  } else {
  if (!lookP) { if (manual && Math.abs(st.thr) > .1) st.camYaw *= Math.exp(-1.2 * dt); else if (S.cruise && !manual) st.camYaw += dt * .03; }
  const cy = st.hd + st.camYaw;
  camT.set(st.x - Math.sin(cy) * 23, st.y + 8.5 + Math.min(sp / 9, 1) * .8, st.z - Math.cos(cy) * 23);
  camT.y = Math.max(camT.y, H(camT.x, camT.z) + 2);
  look3.set(st.x + nfx * 6, st.y + 2.6, st.z + nfz * 6);
  const idle = (performance.now() - lastInput) / 1000;
  if (S.cine && started && idle > 20 && !lookP) {
    // slow cinematic drift between a few gentle shots around the boat
    const shot = Math.floor((idle - 20) / 16) % 4, a = st.hd, sx = Math.sin(a), sz = Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a), k = ((idle - 20) % 16) / 16;
    if (shot === 0) { camT.set(st.x + rx * 10 + sx * (4 - k * 8), .9, st.z + rz * 10 + sz * (4 - k * 8)); look3.set(st.x, st.y + 1.4, st.z); }
    else if (shot === 1) { const o = a + 2.2 + k * .8; camT.set(st.x + Math.sin(o) * 42, 15, st.z + Math.cos(o) * 42); look3.set(st.x, st.y + 1, st.z); }
    else if (shot === 2) { camT.set(st.x - sx * (9 + k * 3) + rx * 1.4, 2.4, st.z - sz * (9 + k * 3) + rz * 1.4); look3.set(st.x + sx * 6, st.y + 1.6, st.z + sz * 6); }
    else { camT.set(st.x + sx * 16 - rx * 6, 1.6 + k * 1.5, st.z + sz * 16 - rz * 6); look3.set(st.x, st.y + 1.8, st.z); }
    camT.y = Math.max(camT.y, H(camT.x, camT.z) + 1.5, .7);
    camera.position.lerp(camT, 1 - Math.exp(-.55 * dt));
  } else camera.position.lerp(camT, 1 - Math.exp(-2.4 * dt));
  camLook.lerp(look3, 1 - Math.exp(-(idle > 20 && S.cine ? .8 : 4) * dt)); camera.lookAt(camLook);
  }
  // shadow box follows you: the boat, the car, or your feet (moved in small steps on land, so shadows don't shimmer)
  { const land = modes.name === 'walking' || modes.name === 'sitting', q = v => land ? Math.round(v / 4) * 4 : v, bx = q(me.x), bz = q(me.z), by = land && walk.spot === fallsSpot ? 8 : modes.name === 'driving' ? drive.car.y : 0; sunL.position.set(bx + SUN.x * 200, by + SUN.y * 200, bz + SUN.z * 200); sunL.target.position.set(bx, by, bz); }
  $('kn').textContent = Math.round(sp * 1.944);
  sound.update(spN, st.thr, Math.abs(st.pitch) * 20);
  if (motes.visible) {
    const cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < MN; i++) {
      const j = i * 3, sd = mSeed[i];
      mPos[j] += Math.sin(t * .3 + sd) * dt * .4; mPos[j + 1] += Math.sin(t * .5 + sd * 2) * dt * .15; mPos[j + 2] += Math.cos(t * .27 + sd) * dt * .4;
      if (mPos[j] - cx > 30) mPos[j] -= 60; else if (mPos[j] - cx < -30) mPos[j] += 60;
      if (mPos[j + 2] - cz > 30) mPos[j + 2] -= 60; else if (mPos[j + 2] - cz < -30) mPos[j + 2] += 60;
    }
    mGeo.attributes.position.needsUpdate = true;
  }
  return spN;
}

// ================= frame =================
let fpsN = 0, fpsT = 0;
const _sp = new THREE.Vector3();
// auto quality: if it stays below ~28 fps, step the preset down quietly (never up, so it doesn't flip-flop)
let aqT = 0, aqN = 0, aqWait = 8;
let aqSamples = [], aqLocked = false, aqCool = 0, aqLow = 0, aqTime = 0;
function pickTier(fps) {
  const order = TIERS;
  let tier = fps < 17 ? 'lite' : fps < 26 ? 'low' : fps < 40 ? 'medium' : fps < 55 ? 'high' : 'ultra';
  const cur = order.indexOf(S.preset); if (cur >= 0 && order.indexOf(tier) > cur) tier = S.preset;   // never raise above what you chose
  return tier;
}
function setTier(tier, note) {
  if (S.preset === tier) return;
  dyn.reset(); Object.assign(S, PRESETS[tier], { preset: tier }); apply();
  try { localStorage.setItem('cove.tier', tier); } catch (e) {}
  if (note) { const n = $('toast'); n.textContent = note; n.classList.add('show'); setTimeout(() => n.classList.remove('show'), 4000); }
}
// time a few real frames and settle on the level this device handles with room to spare (first start, or Settings → Auto)
function tuneUp() {
  const gl = renderer.getContext(); let i = TIERS.indexOf(device.tier);
  const at = n => { dyn.reset(); Object.assign(S, PRESETS[TIERS[n]], { preset: TIERS[n] }); apply(); return timeFrames(gl, drawOnce); };
  const slow = touch ? 21 : 15;   // a phone can still give up half its pixels on the fly, so a little over is fine
  let ms = at(i);
  if (ms > slow) while (i > 0 && ms > slow) ms = at(--i);
  else if (ms < 5 && i < TIERS.length - (touch ? 2 : 1)) { const up = at(i + 1); if (up < 10) i++; else at(i); }   // phones go up to High by themselves; Ultra is yours to choose
  try { localStorage.setItem('cove.tier', S.preset); } catch (e) {}
  aqLocked = true; aqSamples = []; aqCool = 4; window.__tune = { gpu: device.gpu, tier: S.preset, ms };
}
// The quick timing above is often too careful on phones: a chip that has been idle is still running slow. So phones then try the
// real thing: if a level runs at full speed, go one up and look again. Keep it if it holds (sharpness eases down to help), else step back.
let probe = null;
function startProbe() {
  if (!touch) return; const mem = navigator.deviceMemory || 8;
  probe = { xs: [], late: 0, wait: 1.2, from: null, max: mem <= 2 ? 1 : mem <= 3 ? 2 : 3 }; dyn.reset(); apply();
}
function probeStep(dt) {
  if (dt < .1) probe.late = 0; else if (++probe.late < 12) return;   // one long frame is a hitch or a tab that was away; many in a row is a slow device
  if (probe.wait > 0) { probe.wait -= dt; return; }
  probe.xs.push(dt); if (probe.xs.length < 50) return;
  const xs = probe.xs.sort((a, b) => a - b), fps = 1 / xs[xs.length >> 1], i = TIERS.indexOf(S.preset); probe.xs = []; let done = false;
  if (probe.from && fps < 34) { const back = probe.from; probe = null; setTier(back); done = true; }
  else if (fps < 34 && i > 0) { probe.max = i - 1; probe.wait = 1.2; setTier(TIERS[i - 1]); }   // the first guess was too heavy
  else if (fps >= 55 && i >= 0 && i < probe.max) { probe.from = S.preset; probe.wait = 1.2; setTier(TIERS[i + 1]); }
  else { probe = null; done = true; }
  if (done) { aqLocked = true; aqSamples = []; aqCool = 4; aqLow = 0; try { localStorage.setItem('cove.probed', '1'); } catch (e) {} }
  if (!$('panel').hidden) renderUI();
}
function autoQuality(dt) {
  if (!S.autoq || S.manual || S.cap === 30) { probe = null; return; }
  if (probe) { probeStep(dt); return; }
  if (aqCool > 0) { aqCool -= dt; aqSamples = []; return; }
  aqSamples.push(dt);
  if (!aqLocked) {
    // measure ~4 s of frames (start screen + first seconds), skip the first second of shader warm-up
    aqTime += dt;
    if (aqTime > 4.5 || (started && aqTime > 2.5)) {
      const xs = aqSamples.slice(Math.min(20, aqSamples.length >> 2)).sort((a, b) => a - b), med = xs[xs.length >> 1] || 1 / 60;
      aqLocked = true; aqSamples = [];
      if (!localStorage.getItem('cove.tier') || S.preset === 'custom') setTier(pickTier(1 / med));
    }
    return;
  }
  // after that: if it stays slow for about ten seconds, go one step lighter, then give it time to settle
  if (aqSamples.length >= 60) {
    const span = aqSamples.reduce((a, b) => a + b, 0), xs = aqSamples.sort((a, b) => a - b), fps = 1 / xs[xs.length >> 1]; aqSamples = [];
    aqLow = fps < 26 ? aqLow + span : 0;
    if (aqLow >= 10 && started) {
      const order = TIERS, i = order.indexOf(S.preset);
      aqCool = 20; aqLow = 0; if (i > 0) setTier(order[i - 1], 'lowered graphics a little to keep it smooth');
    }
  }
}
// ---- docking, going ashore, boarding ----
const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
function fadeThen(fn) {
  const f = $('fade'); f.classList.add('on');
  setTimeout(() => { fn(); setTimeout(() => f.classList.remove('on'), 120); }, 650);
}
function startDock(spot) {
  if (st.dock || st.moored) return;
  contextButton.withdraw('dock'); if (bino.on) setBino(false);
  if (S.cruise) { S.cruise = 0; apply(); }
  st.dock = { spot, t: 0, dur: 5, x0: st.x, z0: st.z, h0: st.hd, dh: angTo(st.hd, spot.hd), bumped: false };
  events.emit && events.emit('dock:start', spot.id);
}
function dockStep(dt) {
  if (st.dock) {
    const d = st.dock; d.t += dt; const u = Math.min(1, d.t / d.dur), e = u * u * (3 - 2 * u);
    st.x = d.x0 + (d.spot.moor[0] - d.x0) * e; st.z = d.z0 + (d.spot.moor[1] - d.z0) * e; st.hd = d.h0 + d.dh * e;
    st.vx = st.vz = 0;
    if (u > .93 && !d.bumped) { d.bumped = true; sound.thump && sound.thump(); }
    if (u >= 1 && !d.leaving) { d.leaving = true; fadeThen(() => { st.moored = d.spot; st.dock = null; modes.set('walking', { spot: d.spot }); if (d.spot.id === 'home' && !hintWood && !campfire.st.lit) { hintWood = true; setTimeout(() => toast('home. fallen sticks lie in the trees behind the tent', 6000), 900); } }); }
  } else if (st.moored) {
    const m = st.moored; st.x = m.moor[0]; st.z = m.moor[1]; st.hd = m.hd; st.vx = st.vz = 0;
  } else if (modes.name === 'sailing' && started) {
    // offer to tie up when drifting slowly near a dock spot
    let best = null, bd = 34; for (const s of docks.spots) { const dd = Math.hypot(st.x - s.moor[0], st.z - s.moor[1]); if (dd < bd) { bd = dd; best = s; } }
    const v = Math.hypot(st.vx, st.vz), can = v < .7 && !fishing.active && !bino.on && diveSide();
    if (best && can) contextButton.offer('dock', 'tie up or dive', () => choose([{ label: 'tie up · ' + best.name, run: () => startDock(best) }, { label: 'cast a line', run: startBoatFishing }, { label: 'dive in', run: boatDive }]), 1);   // stopped near a mooring: all three
    else if (best && v < 5) contextButton.offer('dock', 'tie up · ' + best.name, () => startDock(best), 1); else contextButton.withdraw('dock');
  }
}
function board(spot) {
  fishing.stop(true);
  fadeThen(() => {
    radio.toBoat(); modes.set('sailing'); st.moored = null;
    st.hd = spot.hd + Math.PI; st.x -= spot.dir[0] * 4; st.z -= spot.dir[1] * 4; st.camYaw = 0; st.thr = 0;
    camera.position.set(st.x + Math.sin(st.hd) * -23, st.y + 8.5, st.z + Math.cos(st.hd) * -23); camLook.set(st.x, st.y + 2.6, st.z);
  });
}
const walk = createWalking({ boatHere: s => st.moored === s, scene, camera, avatar, docks, keys, tj, sound, contextButton, H: floorH, onBoard: board, onLeap: () => startSwim(true), canLeap: () => !hands() && !footFishing(), toast,
  locked: () => footFishing(), onMoveWhileLocked: () => { if (['wait', 'cast'].includes(fishing.st.state)) fishing.stop(); } });

modes.register('sailing', {
  enter() { crew.visible = true; apply(); },
  update: (dt, t) => { me.x = st.x; me.z = st.z; const sp = step(dt, t); camOverride(); return sp; },
});
const swim = createSwimming({ camera, avatar, docks, keys, tj, sound, contextButton, H, toast, breathOut: (p, n) => dv.breatheOut(p, n), BREATH: DIVE.breathSecs, ripple: (x, z, s2, r) => taps.push({ x, z, s: s2, r }),
  getBoat: () => ({ x: st.x, z: st.z, hd: st.hd }), onAboard: climbAboard, onExit: swimExit, floorAt: (x, z, h) => garden.floorAt(x, z, h) });
modes.register('swimming', {
  enter(from, o) { crew.visible = false; avatar.root.traverse(c => c.layers.enable(UNDER)); swim.enter(from, o); },   // seen through the water too
  exit() { swim.exit(); avatar.root.traverse(c => c.layers.disable(UNDER)); },
  update(dt, t) { const sp = step(dt, t); swim.update(dt, t); me.x = swim.pos.x; me.z = swim.pos.z; camOverride(); return sp; },
});
modes.register('walking', {
  enter(from, o) { crew.visible = false; walk.enter(from, o); },
  exit() { walk.exit(); },
  update(dt, t) { const sp = step(dt, t); roam(); walk.update(dt, t); me.x = walk.pos.x; me.z = walk.pos.z; camOverride(); return sp; },
});
// ---- [roads] the cars ----
const roadSpot = { id: 'road', name: 'the lake road', land: [0, 0], hd: 0, dir: [1, 0], area: { x: 0, z: 0, r: 60 }, acts: [] };   // wherever you leave the car
// on foot the shore is one place now: step out of a camp's edge and you're on the lake road, step in and you're at the camp
function roam() {
  const p = walk.pos, sp = walk.spot; if (!sp || footFishing()) return;
  // the trail up to the hidden glen crosses the road: past it, you're on the trail
  const n = roadNear(p.x, p.z), onTrail = n.d > 6.2 && trailAt(p.x, p.z).d < 4 || n.d < -5.6 && Math.hypot(p.x - fallsSpot.land[0], p.z - fallsSpot.land[1]) < 8;
  if (sp === fallsSpot) { if (Math.abs(n.d) < 4.8 && n.d > -4.8 && !wild.inside && !falls.st.inCave && Math.hypot(p.x - SITE.mouth[0], p.z - SITE.mouth[1]) > 24) { Object.assign(roadSpot.area, { x: p.x, z: p.z }); walk.setSpot(roadSpot); } return; }
  if (sp === roadSpot && onTrail && docks.groundAt(fallsSpot, p.x, p.z)) { walk.setSpot(fallsSpot); return; }
  if (sp === roadSpot) { Object.assign(roadSpot.area, { x: p.x, z: p.z }); const q = docks.spots.find(s => s !== fallsSpot && Math.hypot(p.x - s.area.x, p.z - s.area.z) < s.area.r - 4 && docks.groundAt(s, p.x, p.z)); if (q) walk.setSpot(q); }
  else if (avatar.outfit === 'land' && Math.hypot(p.x - sp.area.x, p.z - sp.area.z) > sp.area.r - 1.2 && H(p.x, p.z) > 1) { Object.assign(roadSpot.area, { x: p.x, z: p.z }); walk.setSpot(roadSpot); }
}
const coneOut = [{ x: homeCamp.fire[0], z: homeCamp.fire[2], r: 4.5 }, { x: homeCamp.tent[0], z: homeCamp.tent[2], r: 3.4 }, { x: world.camp.spot[0], z: world.camp.spot[1], r: 8 }, { x: roadFalls.clear.x, z: roadFalls.clear.z, r: 3 }];
drive = createDriving({ scene, camera, road, bedAt, keys, tj, sound, contextButton, obstAt, keepOut: coneOut, dotTex, S, above: aboveWater, dragging: () => !!lookP, onLeave: leaveCar,
  onLoop: c => { toast('once around the whole lake'); moment('loop', 'drove the ' + c.spec.name + ' all the way around the lake'); } });
function enterCar(c) {
  if (radio.holding) toast('the radio rides along'); fishing.stop(true);
  fadeSoft(() => { avatar.setOutfit('land'); pile.visible = false; S.cruise = 0; modes.set('driving', { car: c }); apply(); moment('drive', 'first drive on the lake road'); });
}
function leaveCar(c) {
  fadeSoft(() => {
    const sx = Math.sin(c.hd), sz = Math.cos(c.hd), [w, l] = c.spec.half; let at = null, spot = null;
    Object.assign(roadSpot.area, { x: c.x, z: c.z });
    for (const [s, f] of [[-1, .3], [1, .3], [-1, -1], [1, -1], [0, -(l + .9) / 1], [0, l + .9]]) {   // out of the driver's side first
      const x = c.x + sx * f + sz * s * (w + .75), z = c.z + sz * f - sx * s * (w + .75);
      spot = docks.spots.find(q => q !== fallsSpot && docks.groundAt(q, x, z) && Math.hypot(x - q.area.x, z - q.area.z) < q.area.r - 4) || (docks.groundAt(roadSpot, x, z) ? roadSpot : null);
      if (spot) { at = [x, z]; break; }
    }
    if (!at) { toast('no room to get out here'); return; }
    S.cruise = 0; modes.set('walking', { spot, at, hd: c.hd }); apply();
  });
}
modes.register('driving', {
  enter(from, o) { crew.visible = false; avatar.root.visible = false; $('spd').querySelector('span').textContent = 'km/h'; drive.enter(from, o); },
  exit() { lastCar = drive.car; drive.exit(); $('spd').querySelector('span').textContent = 'knots'; },
  update(dt, t) { const sp = step(dt, t); drive.update(dt, t, { night: curP ? curP.night : 0, dusk: curP && SUN.y < .1 ? 1 : 0, rain: rainU.value }); if (drive.car) { me.x = drive.car.x; me.z = drive.car.z; $('kn').textContent = Math.round(Math.abs(drive.v) * 3.6); } camOverride(); return sp; },
});
drive.ready.then(() => {
  const acts = drive.cars.map((c, i) => ({ id: 'car' + i, pri: 3.2, get x() { return c.x; }, get z() { return c.z; }, r: 3.9, label: 'drive the ' + c.spec.name, on: () => !hands() || radio.holding, run: () => enterCar(c) }));
  roadSpot.acts = [{ id: 'fish', pri: 2, get x() { return walk.pos.x; }, get z() { return walk.pos.z; }, r: 99, label: 'fish here', on: () => nearWater.ok && nearWater.dir != null && !hands(), run: () => startFootFishing() }, ...commonActs.filter(a => a.id !== 'water' && a.id !== 'dress')]; for (const s2 of [...docks.spots, roadSpot]) s2.acts = [...s2.acts, ...acts];
  farProps.push(...drive.cars.map(c => c.g), ...drive.props.map(p => p.g));
}).catch(e => { console.warn(e); $('err').textContent = 'The cars could not load.'; });
// a softer, quicker dip to black for small moves (sitting down, standing up)
function camOverride() { const c = window.__camOverride; if (c) { camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); } }   // test hook
function fadeSoft(fn) { const f = $('fade'); f.style.transitionDuration = '.35s'; f.classList.add('on'); setTimeout(() => { fn(); setTimeout(() => { f.classList.remove('on'); setTimeout(() => f.style.transitionDuration = '', 400); }, 80); }, 380); }
const standUp = () => sit.seat === valley.seat ? modes.set('walking', { spot: fallsSpot, at: valley.standAt, hd: valley.seat.hd }) : modes.set('walking', { spot: homeSpot, at: homeCamp.standAt, hd: homeCamp.seat.hd });
const sit = createSitting({
  camera, avatar, contextButton, H: floorH, isFp: () => walk.fp,
  onStand: () => fadeSoft(standUp),
  onPassTime: () => {
    const c = CYCLE[S.mood]; if (!c || moodTr) return;
    S.mood = c[0]; moodDur = 22; apply();
    const n = $('toast'); n.textContent = { day: 'the morning opens up', golden: 'the light turns gold', dusk: 'the sun slips behind the hills', night: 'the stars come out', sunrise: 'first light over the water' }[c[0]] || '';
    n.classList.add('show'); setTimeout(() => n.classList.remove('show'), 4500);
  },
});
$('passT').onclick = () => sit.passTime();
$('standB').onclick = () => { if (modes.name === 'sitting') fadeSoft(standUp); };
modes.register('sitting', {
  enter(from, o) { crew.visible = false; sit.enter(from, o); },
  exit(to) { contextButton.withdraw('sip'); contextButton.withdraw('eat'); sit.exit(to); if (to !== 'walking') { avatar.root.visible = false; document.body.classList.remove('walk'); } },
  update(dt, t) {
    if (brew.st.mug === 'hand' && brew.st.sips > 0) contextButton.offer('sip', 'sip', () => brew.sip(), 3); else contextButton.withdraw('sip');
    if (cooking.st.plate && cooking.st.bites > 0) contextButton.offer('eat', 'eat', () => cooking.eat(), 3.5); else contextButton.withdraw('eat');
    if (S.mood === 'sunrise' && sit.seat === homeCamp.seat) moment('dawnlog', 'watched the sun come up from the log');
    const sp = step(dt, t); sit.update(dt, t); camOverride(); me.x = sit.seat.x; me.z = sit.seat.z; return sp; },
});
const radio = createRadio({
  scene, H, boat, avatar, docks, toast, snd: () => sound,
  getMe: () => modes.name === 'driving' ? { x: drive.car.x, y: drive.car.y, z: drive.car.z, hd: drive.car.hd } : modes.name === 'walking' ? { x: walk.pos.x, y: walk.pos.y, z: walk.pos.z, hd: walk.hd } : modes.name === 'sitting' ? { x: sit.seat.x, y: sit.seat.y, z: sit.seat.z, hd: sit.seat.hd } : { x: st.x, y: st.y, z: st.z, hd: st.hd },
  busyHands: () => carry > 0 || !!brew.holding(), getMode: () => modes.name, getSpot: () => walk.spot,
});
$('radioBtn').onclick = () => radio.open();
{ // [roads] the map scroll
  const at = (a, off) => roadAt(a, off), e = at(ROAD.park.a, 0), f = { x: roadFalls.x, z: roadFalls.z }, M = docks.spots.find(s => s.id === 'meadow'), I = docks.spots.find(s => s.id === 'island');
  map = createMap({ big: Math.min(innerWidth, innerHeight) < 600 ? 1.2 : 1, Hraw, roadAt, hash, S, trees: treeSpots,
    places: [{ x: 15, z: -10, lx: 0, ly: 0, text: 'the lake', big: 1, clear: 0 },
      { x: homeCamp.tent[0], z: homeCamp.tent[2], icon: 'tent', text: 'my private camp', side: 'left', lx: 40, ly: -6, clear: 40 },
      { x: e.x, z: e.z, icon: 'entry', text: 'road entry', lx: 6, ly: 44, clear: 40 },
      { x: f.x, z: f.z, icon: 'falls', text: 'waterfall', lx: -6, ly: 42, clear: 40 },
      { x: SITE.mouth[0], z: SITE.mouth[1], icon: () => store.get('foundCave') ? 'cave' : 'secret', text: () => store.get('foundCave') ? 'hidden falls' : '?', lx: 0, ly: 40, clear: 44 },
      { x: world.camp.spot[0], z: world.camp.spot[1], icon: 'camp', text: 'family camp', lx: 10, ly: 42, clear: 34 },
      ...(M ? [{ x: M.edge[0] + M.dir[0] * 8, z: M.edge[1] + M.dir[1] * 8, text: 'deer meadow', side: 'right', lx: -24, ly: -42, clear: 34 }] : []),
      ...(I ? [{ x: I.edge[0], z: I.edge[1], icon: 'anchor', clear: 20 }] : [])],
    live: () => { const d = modes.name === 'driving' && drive.car, s = modes.name === 'sailing', n = roadNear(me.x, me.z), near = (x, z, r) => Math.hypot(me.x - x, me.z - z) < r;
      return { mode: modes.name, x: d ? d.x : s ? st.x : me.x, z: d ? d.z : s ? st.z : me.z, hd: d ? d.hd : s ? st.hd : walk.hd || 0, boat: st, car: (drive.cars || []).length ? lastCar || drive.cars[0] : null, deer: deers,
        where: 'you are ' + (near(f.x, f.z, 40) ? 'at the waterfall' : wild.inside ? 'somewhere beyond the hills' : near(SITE.mouth[0], SITE.mouth[1], 30) ? 'at the hidden falls' : near(homeCamp.tent[0], homeCamp.tent[2], 24) ? 'at your private camp' : M && near(M.edge[0], M.edge[1], 30) ? 'at the deer meadow' : Math.abs(n.d) < 12 ? 'on the lake road' : s ? 'out on the lake' : 'by the lake') }; },
    onToggle: on => document.body.classList.toggle('mapOpen', on) });
  addEventListener('keydown', ev => { if (ev.repeat || !started) return; if (ev.code === 'KeyM' && S.map && $('panel').hidden) map.open ? map.hide() : map.show(); else if (ev.code === 'Escape') map.hide(); });
  map.sync(); window.__map = map; window.__falls = roadFalls;
}
window.__roam = roam; window.__tj = a => { if (a == null) { tj.x = tj.y = 0; return; } const y = walk.camYaw - a; tj.x = Math.sin(y) * .9; tj.y = Math.cos(y) * .9; };   // test hooks
window.__roads = { road, drive, enterCar, leaveCar, roadAt, roadNear, H, bedAt, roadSpot, S, apply };
window.__dock = { falls, valley, wild, yaw: () => walk.yaw, swim, startSwim, avatar, fishing, cooking, tentFront, mood: () => S.mood, radio, sit, homeCamp, campfire, brew, nearWater, setMood: m => { S.mood = m; apply(); }, docks, startDock, board: () => walk.spot && board(walk.spot), walk, modes, st };
contextButton.init();
// ---- the falls, the cave and the valley, every frame ----
const avMats = new Set(), _wl = new THREE.Vector3(), _wr = new THREE.Vector3(); let hornFor = -1;
const panTo = (x, z) => { _wl.set(x - camera.position.x, 0, z - camera.position.z).normalize(); _wr.setFromMatrixColumn(camera.matrixWorld, 0); return _wl.dot(_wr); };
function wildStep(dt, t) {
  const here = (modes.name === 'walking' || modes.name === 'sitting') && walk.spot === fallsSpot, was = wild.inside, night = curP ? curP.night : 0, li = curP ? curP.li / 2.3 : 1;
  wild.inside = here && falls.locate(camera.position); wild.deep = here ? falls.st.deep : 0; wild.out = wild.inside && !falls.st.inCave;
  if (was !== wild.inside) { if (!wild.inside) { camera.layers.set(0); camera.layers.enable(ABOVE); if (!S.refr) camera.layers.enable(UNDER); } else avatar.root.traverse(c => c.layers.enable(VALLEY)); mistU.value = 0; }
  if (here || avMats.dim) { if (!avMats.size) avatar.root.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) avMats.add(o.material); }); for (const m of avMats) m.envMapIntensity = 1 - .9 * wild.deep; avMats.dim = wild.deep > 0; }   // daylight stays outside
  motes.position.y = here ? Math.max(0, (modes.name === 'walking' ? walk.pos.y : valley.seat.y) - 1) : 0; if (!light()) motes.visible = !wild.deep;
  falls.update(dt, t, camera.position, li * (1 - rainU.value * .6), S.trees); if (wild.inside) falls.spray.visible = false;
  valley.update(dt, t, camera.position, { inside: wild.inside, out: wild.out, night, dusk: S.mood === 'dusk' ? 1 : 0, li: li * (1 - rainU.value * .6), trees: S.trees });
  const tr = valley.st, near = wild.inside && tr.on ? Math.max(0, 1 - tr.dist / 150) ** 2 : 0, fk = here && wild.inside ? 0 : falls.st.near * (falls.st.inCave ? .55 : 1);
  sound.wild({ falls: fk, fallsPan: fk ? panTo(SITE.mouth[0], SITE.mouth[1]) : 0, cave: wild.deep, land: here && (wild.inside || wild.deep > 0) ? 1 : 0, train: near * (falls.st.inCave ? .4 : 1), trainPan: near ? panTo(tr.x, tr.z) : 0 });
  if (wild.inside && tr.on && hornFor !== tr.gone) { hornFor = tr.gone; sound.horn(falls.st.inCave ? .6 : 1, panTo(valley.portal[0], valley.portal[1]) * .6); }
  if (!here || !started) return;
  if (wild.deep > .5 && !store.get('foundCave')) { store.set('foundCave', 1); moment('cave', 'found the cave behind the falls'); toast('a cave behind the water. there\'s a breeze coming from the far end', 6000); }
  if (wild.out && tr.on && tr.dist < 70) moment('train', 'a train in the misty valley');
}
let dtS = 1 / 60;
let frameN = 0; const _boat = { x: 0, z: 0, speed: 0 }; window.__uw = () => under.stats(); window.__scene = scene; window.__tier = t => setTier(t); window.__info = () => new Promise(res => { renderer.info.autoReset = false; renderer.info.reset(); requestAnimationFrame(() => { const r = renderer.info.render; const o = { calls: r.calls, tris: r.triangles, progs: renderer.info.programs.length }; renderer.info.autoReset = true; res(o); }); });
const hasLight = o => { let f = false; o.traverse(c => { f = f || c.isLight; }); return f; };
bakeJoints(camp, [fire.lamp]); bakeJoints(crew, [angler.bob]); bakeJoints(homeCamp.group, [homeCamp.mug]); for (const d of deers) bakeJoints(d.g); for (const b of birds) bakeJoints(b.g, [b.wr, b.wl]);
const farProps = [camp, homeCamp.group, campfire.group].flatMap(g => g.children).filter(o => !hasLight(o)).concat(radio.meshes, deers.map(d => d.g), birds.map(b => b.g));   // never lights: changing their number makes every material rebuild
const pacer = createPacer(), eyeFar = { air: 6000, water: 115 };   // past 115 m the water has swallowed everything
let lodT = 0;
function worldLOD(uw) {
  const L = LOD[S.lod], e = camera.position; if (wild.inside) return;
  tileLOD(terrain, e, L.near, L.far);
  for (const m of leafLOD.parts) { const b = m.boundingSphere; m.userData.near = L.leaf > 0 && Math.hypot(b.center.x - e.x, b.center.z - e.z) - b.radius < L.leaf; m.geometry = m.userData.near ? leafLOD.full : leafLOD.lite; }
  water.position.set(Math.round(e.x / 2) * 2, 0, Math.round(e.z / 2) * 2);
  const far = uw ? eyeFar.water : eyeFar.air; if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
}
function frame(now) {
  if (paused) return;
  if (!pacer.tick(now ?? performance.now(), S.cap)) { requestAnimationFrame(frame); return; }
  const raw = Math.min(clock.getDelta(), .1); dtS += (Math.min(raw, .05) - dtS) * .12; const dt = dtS, t = clock.elapsedTime; timeU.value = t;
  autoQuality(raw); if (S.dyn && started && !probe && S.cap !== 30 && (aqLocked || !S.autoq)) dyn.sample(raw);
  const sp = modes.update(dt, t);
  wildStep(dt, t);
  worldStep(dt, t);
  _boat.x = st.x; _boat.z = st.z; _boat.speed = Math.hypot(st.vx, st.vz); if (!wild.inside) under.update(dt, t, me, _boat, S.trees, SUN, camera.position.y < -.05 ? 70 : S.lod > 1 ? 130 : 95);
  acc += dt; let n = 0;
  while (acc > 1 / 60 && n < 3) {
    acc -= 1 / 60; n++;
    simMat.uniforms.uPrev.value = simA.texture; simMat.uniforms.uBoat.value.copy(boatU); simMat.uniforms.uSpeed.value = sp;
    const tp = taps.shift(); if (tp) simMat.uniforms.uTap.value.set(tp.x, tp.z, tp.s, tp.r); else simMat.uniforms.uTap.value.z = 0;
    renderer.setRenderTarget(simB); renderer.render(simScene, simCam); const tmp = simA; simA = simB; simB = tmp;
  }
  wMat.uniforms.uSim.value = simA.texture;
  // the mirror image is redrawn every frame so the lake never flickers; only the slow-moving shadows rest every other frame (not on ultra)
  const every = S.preset === 'ultra' || frameN < 4, mirrorNow = true, shadowNow = every || frameN % 2 === 1; frameN++;
  // ---- eyes under the surface? then the lake becomes the sky: water haze, no mirror, no looking-down pass ----
  const uw = camera.position.y < -.05; worldLOD(uw);
  dv.update(dt, t, { under: uw, mood: S.mood, night: curP ? curP.night : 0, tier: S.preset, fog: scene.fog });
  road.update(t, camera.position, S.trees); if (!wild.inside) roadFalls.update(t, me, sound, 1 - .75 * (curP ? curP.night : 0)); garden.update(uw, camera.position.x, camera.position.z, S.trees);
  swimArms.update(uw && modes.name === 'swimming' && swim.firstPerson, dt, t, avatar.swimPhase, swim.speed);
  if (uw !== uwWas) {
    uwWas = uw; wMat.side = uw ? THREE.BackSide : THREE.FrontSide; wMat.uniforms.uUnder.value = uw ? 1 : 0; skyMesh.visible = !uw;
    scene.background = uw ? dv.color : null; sound.setUnder && sound.setUnder(uw, DIVE.muffle);
    if (uw) { camera.layers.disable(ABOVE); camera.layers.enable(UNDER); } else { camera.layers.enable(ABOVE); camera.layers.disable(UNDER); if (!S.refr) camera.layers.enable(UNDER); }
  }
  if (uw) { camera.layers.disable(ABOVE); camera.layers.enable(UNDER); }   // only what lives below the surface
  wMat.uniforms.uUWCol.value.copy(dv.color);
  if (gradePass) { const gu = gradePass.uniforms; gu.uUW.value += ((uw ? 1 : 0) - gu.uUW.value) * Math.min(1, dt * 6); gu.uUWCol.value.copy(dv.color); gu.uUWDeep.value = Math.min(1, Math.max(0, -camera.position.y / 14)); gu.uBreath.value = swim.under ? swim.breath : 1; }
  if (wild.inside) camera.layers.set(VALLEY);   // the far side of the cave: only the valley is drawn, the lake rests
  renderer.shadowMap.needsUpdate = shadowNow && !!S.refl && !uw;
  water.visible = false; spray.visible = false; const fpV = brew.fpMug.visible; brew.fpMug.visible = false;   // the cup in your hand stays out of reflections
  // little camp things are too small to see mirrored from far away
  // people, tents and logs that would be a speck on this screen are skipped; in the mirror, so is anything small past 80 m
  const speck = resU.y * .5 * camera.zoom / Math.tan(camera.fov * Math.PI / 360);
  for (const o of farProps) {
    const u = o.userData; if (u.rad === undefined) u.rad = Math.max(.3, new THREE.Box3().setFromObject(o).getSize(v3).length() / 2) || .3;
    const d = o.getWorldPosition(v3).distanceTo(camera.position); u.was = o.visible; u.seen = o.visible && u.rad * speck / d > 1.3; o.visible = u.seen && d < 80;
  }
  if (S.refl && mirrorNow && !uw && !wild.inside) {
    for (const m of leafLOD.parts) m.geometry = leafLOD.lite;   // ripples hide the difference
    mirrorCam.fov = camera.fov; mirrorCam.zoom = camera.zoom; mirrorCam.aspect = camera.aspect; mirrorCam.near = camera.near; mirrorCam.far = camera.far; mirrorCam.updateProjectionMatrix();
    camera.getWorldDirection(v3); mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    mirrorCam.lookAt(camera.position.x + v3.x, -(camera.position.y + v3.y), camera.position.z + v3.z); mirrorCam.updateMatrixWorld();
    mirrorVP.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
    renderer.clippingPlanes = clip; renderer.setRenderTarget(reflRT); renderer.render(scene, mirrorCam); renderer.clippingPlanes = [];
    for (const m of leafLOD.parts) if (m.userData.near) m.geometry = leafLOD.full;
  }
  for (const o of farProps) o.visible = o.userData.seen;
  // looking down through the water: only the lake bed, rocks and hull matter, so skip everything above it
  if (S.refr && !uw && !wild.inside) {
    const fd = scene.fog.density; scene.fog.density = 0; wMat.uniforms.uNF.value.set(camera.near, camera.far);   // no air haze under water
    camera.layers.disable(ABOVE); camera.layers.enable(UNDER); renderer.setRenderTarget(refrRT); renderer.render(scene, camera); camera.layers.enable(ABOVE); camera.layers.disable(UNDER); scene.fog.density = fd;
  }
  if (shadowNow && (wild.inside || !(mirrorNow && S.refl)) && !uw) renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(null); water.visible = !wild.inside; spray.visible = true; brew.fpMug.visible = fpV;
  if (raysPass) {
    _sp.copy(camera.position).addScaledVector(SUN, 1000).project(camera);
    const vis = _sp.z < 1 && Math.abs(_sp.x) < 1.6 && Math.abs(_sp.y) < 1.6 ? 1 : 0;
    raysPass.uniforms.uSunUv.value.set(_sp.x * .5 + .5, _sp.y * .5 + .5);
    raysPass.uniforms.uAmt.value = vis * (S.bloom && (S.preset === 'high' || S.preset === 'ultra') ? 1 : 0) * (.25 + mistU.value * 1.1 + rainU.value * .3) * (1 - (curP ? curP.night : 0) * .7);
    raysPass.enabled = raysPass.uniforms.uAmt.value > .01 && !uw;
  }
  composer.render();
  for (const o of farProps) o.visible = o.userData.was;
  if (S.autohide && started && performance.now() - startedAt > 60000 && performance.now() - lastInput > 6000 && $('panel').hidden && !(map && map.open)) document.body.classList.add('idle');
  fpsN++; fpsT += dt; if (fpsT > .5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' fps'; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}

apply();
camera.position.set(st.x - Math.sin(st.hd) * 26, 12, st.z - Math.cos(st.hd) * 26); camLook.set(st.x + Math.sin(st.hd) * 30, 2, st.z + Math.cos(st.hd) * 30);
requestAnimationFrame(frame);

// ================= start + install =================
// one full picture the way the game draws it: mirror, look-down pass, then the scene (used for timing)
function drawOnce() {
  water.visible = false; worldLOD(false);
  if (S.refl) { mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z); renderer.setRenderTarget(reflRT); renderer.render(scene, mirrorCam); }
  if (S.refr) { camera.layers.disable(ABOVE); camera.layers.enable(UNDER); renderer.setRenderTarget(refrRT); renderer.render(scene, camera); camera.layers.enable(ABOVE); camera.layers.disable(UNDER); }
  renderer.setRenderTarget(null); water.visible = true; composer.render();
}
function prewarm() {
  const hidden = []; scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  const keepFog = scene.fog.density;
  try {
    renderer.compile(scene, camera);
    renderer.clippingPlanes = clip; renderer.compile(scene, mirrorCam); renderer.clippingPlanes = [];   // reflection pass variants
    dv.prewarm(() => composer.render());
    if (firstRun && S.autoq) tuneUp();
    let probed = false; try { probed = !!localStorage.getItem('cove.probed'); } catch (e) {}
    if (S.autoq && !S.manual && (firstRun || (saved && saved.manual === 0 && !probed))) startProbe();   // also once for players an earlier version left on too low a level
  } catch (e) { console.warn('prewarm', e); }
  for (const o of hidden) o.visible = false; scene.fog.density = keepFog;
}
const go = $('go'); $('golabel').textContent = 'warming up…';
Promise.race([Promise.allSettled([drive.ready, road.ready]), new Promise(r => setTimeout(r, 12000))]).then(() => requestAnimationFrame(() => requestAnimationFrame(() => { prewarm(); go.disabled = $('goRoad').disabled = false; $('golabel').textContent = 'drift'; })));
go.onclick = () => begin();
// [roads] start on the road: the boat is tied up at home, and you're in the pickup, just past the car park
let going = false;
function toRoad() {   // from anywhere: into the car on the lake road. The boat waits at home camp
  if (going || modes.name === 'driving') return;
  if (st.dock) { toast('tying up first'); return; }
  if (modes.name !== 'sailing' && modes.name !== 'walking') { toast(modes.name === 'swimming' ? 'climb out of the water first' : 'stand up first'); return; }
  if (modes.name === 'walking' && hands() && !radio.holding) { toast('put that down first'); return; }
  going = true; if (!drive.cars.length) toast('getting the car ready…');
  drive.ready.then(() => {
    fishing.stop(true); if (bino.on) $('binoBtn').click();
    fadeSoft(() => {
      going = false; const c = drive.car || drive.cars[0]; contextButton.withdraw('dock'); contextButton.withdraw('board');
      if (!st.moored) { st.moored = homeSpot; st.vx = st.vz = st.thr = 0; }
      avatar.setOutfit('land'); pile.visible = false; drive.toRoad(c, road.park - 30, -1); S.cruise = 0; modes.set('driving', { car: c }); apply();
    });
  }).catch(() => { going = false; toast('the cars could not load. check your connection and reload'); });
}
function toBoat() {   // and back: the car stays where you left it
  if (going || modes.name !== 'driving') return; going = true;
  fadeSoft(() => {
    going = false; const s = st.moored || homeSpot; S.cruise = 0; modes.set('sailing'); st.moored = null; st.vx = st.vz = 0;
    st.x = s.moor[0] - s.dir[0] * 4; st.z = s.moor[1] - s.dir[1] * 4; st.hd = s.hd + Math.PI; st.camYaw = 0; st.thr = 0; apply();
    camera.position.set(st.x + Math.sin(st.hd) * -23, st.y + 8.5, st.z + Math.cos(st.hd) * -23); camLook.set(st.x, st.y + 2.6, st.z);
  });
}
$('roadGo').onclick = () => modes.name === 'driving' ? toBoat() : toRoad();
$('goRoad').onclick = () => { begin(); toRoad(); };
let startedAt = 0;   // buttons stay up for the first minute, so you can find them
function begin() {
  startedAt = performance.now();
  const sc = $('start'); sc.style.opacity = 0; sc.style.pointerEvents = 'none'; setTimeout(() => sc.remove(), 900); sound.start(); started = true; apply();
  setHint();
}
for (const o of [...radio.meshes, homeCamp.group, camp, campfire.group, avatar.root, ...birds.map(b => b.g), ...deers.map(d => d.g), ...mistLayers, rainLines, fireflies, motes]) if (o) aboveWater(o);
// seen from both worlds: the sky, the lights, you and what you carry, mist, rain and drifting specks
for (const o of [skyMesh, avatar.root, rodG, ...radio.meshes, ...mistLayers, rainLines, motes]) if (o) o.traverse(c => c.layers.enable(VALLEY));
scene.traverse(o => { if (o.isLight) o.layers.enable(VALLEY); });
let deferred = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('inst').hidden = false; });
$('inst').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $('inst').hidden = true; };
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('./sw.js').catch(() => {});

// ---- live status from the host: "update in progress" notes and "fresh update ready" (browser only) ----
const myBuild = (import.meta.url.match(/@([0-9a-f]{7,40})\//) || [])[1] || null;
function showStatus(j) {
  const n = $('notice'), sn = $('startNote');
  const mins = j.eta ? Math.round((new Date(j.eta) - Date.now()) / 60000) : null;
  const when = mins == null ? '' : mins > 1 ? ' · back to normal in about ' + mins + ' min' : ' · any minute now';
  if (j.state === 'updating' || j.state === 'maintenance') {
    const msg = (j.message || 'a small update is on its way') + when + (j.state === 'updating' ? '. keep sailing, nothing will break' : '. come back a little later');
    n.textContent = msg; n.dataset.kind = 'upd'; n.hidden = false; n.onclick = null; if (sn) { sn.textContent = msg; sn.hidden = false; }
  } else if (j.build && myBuild && !j.build.startsWith(myBuild) && !myBuild.startsWith(j.build)) {
    n.textContent = 'a fresh update is ready · tap to refresh'; n.dataset.kind = 'fresh'; n.hidden = false; n.onclick = () => location.reload(); if (sn) sn.hidden = true;
  } else { n.hidden = true; if (sn) sn.hidden = true; }
}
async function checkStatus() {
  if (window.Capacitor || location.protocol === 'file:') return;
  try { const r = await fetch(new URL('status.json', location.href).href + '?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) showStatus(await r.json()); } catch (e) {}
}
checkStatus(); setInterval(() => { if (!document.hidden) checkStatus(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkStatus(); });
window.__aim = (x, y, z, zoom) => { const ex = st.x + Math.sin(st.hd) * 2.2, ey = st.y + 4.4, ez = st.z + Math.cos(st.hd) * 2.2; bino.yaw = Math.atan2(x - ex, z - ez); bino.pitch = Math.atan2(y - ey, Math.hypot(x - ex, z - ez)); if (zoom) bino.zoom = zoom; };
