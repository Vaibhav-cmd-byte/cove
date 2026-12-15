// Water: depth map, wake simulation, reflection/refraction targets and the water surface shader.
import * as THREE from 'three';
import { S } from './settings.js';
import { renderer, scene, camera, SUN, SUNC, HOR, ZEN, timeU, rainU, bioU, fogDU, GLSL_NOISE } from './core.js';
import { onMood } from './sky.js';
import { H } from './terrain.js';

// ---- depth map (also the collision map) ----
const DS = 1200, DN = 512;
const depthTex = (() => {
  const a = new Uint8Array(DN * DN);
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const x = ((i + .5) / DN - .5) * DS, z = ((j + .5) / DN - .5) * DS;
    a[j * DN + i] = Math.max(0, Math.min(255, Math.round((-H(x, z) + 10) / 40 * 255)));
  }
  const t = new THREE.DataTexture(a, DN, DN, THREE.RedFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();

// ---- wake simulation ----
export const SS = 520, SN = 512;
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
// ripples to stamp into the sim (taps on the water, fish splashes), one per sim step
export const taps = [];

// ---- reflection + refraction targets ----
export const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
export const refrRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
const mirrorCam = new THREE.PerspectiveCamera(), mirrorVP = new THREE.Matrix4(), v3 = new THREE.Vector3();
const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), .35)];
export const resU = new THREE.Vector2(1, 1);

// ---- water surface ----
const WAVES = [new THREE.Vector4(.95, .31, .10, 26), new THREE.Vector4(-.37, .93, .06, 15), new THREE.Vector4(.76, -.65, .035, 9), new THREE.Vector4(-.98, -.2, .12, 34)];
export const boatU = new THREE.Vector4(0, 0, 0, 1);
export const wMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  defines: {},
  uniforms: {
    uTime: timeU, uDepth: { value: depthTex }, uSim: { value: null }, uRefl: { value: reflRT.texture }, uRefr: { value: refrRT.texture }, uRes: { value: resU },
    uMVP: { value: mirrorVP }, uWaves: { value: WAVES }, uSun: { value: SUN }, uSunCol: { value: SUNC }, uFog: { value: HOR }, uZen: { value: ZEN },
    uFogD: fogDU, uBoat: { value: boatU }, uRain: rainU, uBio: bioU, uReflOn: { value: 1 }, uDetail: { value: 7 }
  },
  vertexShader: `uniform float uTime;uniform sampler2D uDepth,uSim;uniform vec4 uWaves[4];
  varying vec3 vW;varying float vD,vH,vFade;
  void main(){vec3 w=(modelMatrix*vec4(position,1.)).xyz;
  float d=texture2D(uDepth,w.xz/${DS.toFixed(1)}+.5).r*40.-10.;float fade=clamp(d/4.,.15,1.);
  vec3 o=vec3(0.);for(int i=0;i<4;i++){vec4 v=uWaves[i];float k=6.2831853/v.w,c=sqrt(9.8/k),f=k*(dot(v.xy,w.xz)-c*uTime);o.y+=v.z*fade*sin(f);o.xz+=.6*v.z*fade*v.xy*cos(f);}
  vec2 su=w.xz/${SS.toFixed(1)}+.5;if(su.x>0.&&su.x<1.&&su.y>0.&&su.y<1.)o.y+=texture2D(uSim,su).r;
  w+=o;vW=w;vD=d;vH=o.y;vFade=fade;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
  fragmentShader: `uniform float uTime,uFogD,uReflOn,uDetail,uBio,uRain;uniform sampler2D uSim,uRefl,uRefr;uniform vec2 uRes;uniform mat4 uMVP;uniform vec4 uWaves[4];
  uniform vec3 uSun,uSunCol,uFog,uZen;uniform vec4 uBoat;
  varying vec3 vW;varying float vD,vH,vFade;${GLSL_NOISE}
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
  vec3 N=normalize(vec3(-g.x,1.,-g.y));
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
  vec3 under=texture2D(uRefr,ruv2).rgb;
  vec3 tr=exp(-vec3(.42,.11,.095)*dd*1.1);
  vec3 scat=mix(vec3(.04,.25,.22),vec3(.005,.045,.05),1.-exp(-dd*.15))*(1.-exp(-dd*.35))*(.55+.6*max(uSun.y,0.))*dot(uSunCol,vec3(.3,.55,.15))*1.15;
  scat+=vec3(.02,.10,.085)*clamp(vH*3.,0.,1.);
  scat*=1.-uBio*.55;
  col=(under*tr+scat)*(1.-fres)+refl*fres+spec;alpha=1.;
#else
  vec3 body=mix(vec3(.05,.30,.26),vec3(.004,.04,.045),1.-exp(-dd*.2));
  body*=(.55+.6*max(uSun.y,0.))*dot(uSunCol,vec3(.3,.55,.15))*1.15;body+=vec3(.02,.10,.085)*clamp(vH*3.,0.,1.);
  float a=1.-exp(-dd*.5);
  body*=1.-uBio*.55;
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
  float fg=1.-exp(-pow(uFogD*dist,2.));col=mix(col,uFog,fg);alpha=mix(alpha,1.,fg);
  gl_FragColor=vec4(col,alpha);}`
});
export const water = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200, 300, 300).rotateX(-Math.PI / 2), wMat);
water.frustumCulled = false; scene.add(water);
const BASEA = WAVES.map(w => w.z);
onMood(P => { WAVES.forEach((w, i) => { w.z = BASEA[i] * P.calm; }); });
export function waveH(x, z, t) {
  let y = 0; const d = Math.max(0, -H(x, z)), fade = Math.min(Math.max(d / 4, .15), 1);
  for (const v of WAVES) { const k = 6.2831853 / v.w, c = Math.sqrt(9.8 / k); y += v.z * fade * Math.sin(k * (v.x * x + v.y * z - c * t)); }
  return y;
}

// advance the wake sim at a fixed 60 Hz (at most 3 steps a frame); sp is the boat speed
let acc = 0;
export function simStep(dt, sp) {
  acc += dt; let n = 0;
  while (acc > 1 / 60 && n < 3) {
    acc -= 1 / 60; n++;
    simMat.uniforms.uPrev.value = simA.texture; simMat.uniforms.uBoat.value.copy(boatU); simMat.uniforms.uSpeed.value = sp;
    const tp = taps.shift(); if (tp) simMat.uniforms.uTap.value.set(tp.x, tp.z, tp.s, tp.r); else simMat.uniforms.uTap.value.z = 0;
    renderer.setRenderTarget(simB); renderer.render(simScene, simCam); const tmp = simA; simA = simB; simB = tmp;
  }
  wMat.uniforms.uSim.value = simA.texture;
}

// render the mirrored scene and the refraction pass (call with the water hidden)
export function renderMirrors() {
  if (S.refl) {
    mirrorCam.fov = camera.fov; mirrorCam.aspect = camera.aspect; mirrorCam.near = camera.near; mirrorCam.far = camera.far; mirrorCam.updateProjectionMatrix();
    camera.getWorldDirection(v3); mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    mirrorCam.lookAt(camera.position.x + v3.x, -(camera.position.y + v3.y), camera.position.z + v3.z); mirrorCam.updateMatrixWorld();
    mirrorVP.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
    renderer.clippingPlanes = clip; renderer.setRenderTarget(reflRT); renderer.render(scene, mirrorCam); renderer.clippingPlanes = [];
  }
  if (S.refr) { renderer.setRenderTarget(refrRT); renderer.render(scene, camera); }
}
