// Sky: the cloud and star dome, sun and fill light, and the moods (time of day) that drive the lighting.
import * as THREE from 'three';
import { S } from './settings.js';
import { renderer, scene, HOR, ZEN, SUNC, SUN, timeU, cloudsU, nightU, bioU, rainU, fogDU, GLSL_NOISE } from './core.js';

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
scene.add(new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), skyMat));
const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, builtMood = null;
export const sunL = new THREE.DirectionalLight(SUNC, 2.3); scene.add(sunL, sunL.target);
sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .4;
{ const c = sunL.shadow.camera; c.left = c.bottom = -60; c.right = c.top = 60; c.near = 1; c.far = 400; }
export const hemi = new THREE.HemisphereLight(0x9fb4c4, 0x3a4128, .35); scene.add(hemi);

// ---- moods: the light, haze and how calm the water is ----
const MOODS = {
  sunrise: { sun: [-.5, .08, -.86], sunc: [1, .62, .52], hor: [.80, .62, .66], zen: [.30, .38, .62], li: 1.7, hemi: .32, exp: 1.0, calm: .3, fog: .0032, glow: .45, night: 0, bio: 0, lan: 0, mcol: [1, .88, .8], msz: .22, mist: 1 },
  golden: { sun: [.55, .13, -.82], sunc: [1, .66, .40], hor: [.80, .62, .52], zen: [.24, .32, .52], li: 2.0, hemi: .3, exp: .95, calm: .6, fog: .0026, glow: .6, night: 0, bio: 0, lan: 0, mcol: [1, .85, .63], msz: .24, mist: 0.4 },
  dusk:   { sun: [.6, .035, -.8], sunc: [1, .45, .28], hor: [.55, .38, .42], zen: [.10, .12, .26], li: 1.1, hemi: .25, exp: 1.1, calm: .45, fog: .0028, glow: 1, night: .2, bio: .2, lan: 2, mcol: [1, .8, .6], msz: .26, mist: 0.7 },
  day:    { sun: [.32, .27, -.9], sunc: [1, .9, .74], hor: [.60, .68, .72], zen: [.20, .36, .58], li: 2.3, hemi: .35, exp: .85, calm: 1, fog: .0023, glow: .25, night: 0, bio: 0, lan: 0, mcol: [1, .85, .63], msz: .24, mist: 0 },
  night:  { sun: [-.35, .42, -.84], sunc: [.32, .40, .58], hor: [.035, .045, .075], zen: [.004, .008, .026], li: .55, hemi: .06, exp: 1.35, calm: .5, fog: .002, glow: .95, night: 1, bio: 1, lan: 7, mcol: [.7, 1, .35], msz: .4, mist: 0.35 },
};
export let curP = null, moodTr = null;
let phaseT = performance.now(), moodDur = 6;
const lerpP = (a, b, e) => { const o = {}; for (const k in b) o[k] = Array.isArray(b[k]) ? b[k].map((v, i) => a[k][i] + (v - a[k][i]) * e) : a[k] + (b[k] - a[k]) * e; return o; };
function regenEnv() { if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene, 0, .1, 200); scene.environment = envRT.texture; }
// other modules hook in here to follow the mood (waves, motes, lantern, lotus, bloom, sound)
const moodHooks = [];
export const onMood = fn => { moodHooks.push(fn); };
function applyP(P) {
  curP = P;
  SUN.set(...P.sun).normalize(); SUNC.setRGB(...P.sunc); HOR.setRGB(...P.hor); ZEN.setRGB(...P.zen);
  scene.fog.color.copy(HOR); scene.fog.density = P.fog; fogDU.value = P.fog;
  sunL.color.copy(SUNC); sunL.intensity = P.li; hemi.intensity = P.hemi; renderer.toneMappingExposure = P.exp;
  nightU.value = P.night; bioU.value = P.bio;
  for (const fn of moodHooks) fn(P);
}
function setMood(m, instant, dur = 6) {
  const to = MOODS[m] || MOODS.golden;
  if (instant || !curP) { applyP(lerpP(to, to, 1)); regenEnv(); moodTr = null; }
  else moodTr = { from: curP, to, t0: performance.now(), dur, env: 0 };
  phaseT = performance.now();
  builtMood = m;
}
export function moodStep(dt) {
  if (!moodTr) return;
  const k = Math.min(1, (performance.now() - moodTr.t0) / 1000 / moodTr.dur), e = k * k * (3 - 2 * k); moodTr.t = k;
  applyP(lerpP(moodTr.from, moodTr.to, e));
  if (k - moodTr.env > .2 || k === 1) { regenEnv(); moodTr.env = k; }
  if (k === 1) moodTr = null;
}

// ---- time flows: sunrise -> day -> golden -> dusk -> night -> sunrise (seconds per phase) ----
const CYCLE = { sunrise: ['day', 150], day: ['golden', 300], golden: ['dusk', 180], dusk: ['night', 120], night: ['sunrise', 300] };
// true when the time-of-day cycle moved S.mood on: the caller then applies settings (which fades to it over 25 s)
export function cycleStep() {
  if (S.cycle && !moodTr && curP) {
    const c = CYCLE[S.mood];
    if (c && (performance.now() - phaseT) / 1000 > c[1]) { S.mood = c[0]; moodDur = 25; return true; }
  }
  return false;
}
// start fading to S.mood if it changed (instantly the first time)
export function syncMood() {
  if (builtMood !== S.mood) { setMood(S.mood, builtMood === null, moodDur); moodDur = 6; }
}
