// What the lake looks like with your eyes under the surface. Everything you can tune is in CFG.
//   1. light caustics: a small wavy sheet of light is really bent and gathered on the GPU each frame (one 512 px tile)
//   2. DIVE_GLSL: how the bed, stones, plants, fish and skin catch that light (materials switch to it with uDive)
//   3. the water itself: one full-screen pass that fades colours with distance (red goes first) and adds sunbeams,
//      which are the same caustics followed down through the haze, so beams and the dancing light on the sand match
//   4. silt and bubbles, drawn after the water so they stay crisp
// None of it runs while you are above the surface.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const CFG = {
  // per time of day: deep (looking down), open (looking level), glow (toward the sun), sun and ambient light on things
  look: {
    sunrise: { deep: [.016, .036, .034], open: [.085, .19, .16], glow: [.34, .27, .17], sun: [2.5, 2.0, 1.5], amb: [.15, .23, .21] },
    day:     { deep: [.010, .040, .032], open: [.050, .215, .165], glow: [.16, .34, .21], sun: [3.1, 2.7, 2.2], amb: [.17, .28, .245] },
    golden:  { deep: [.016, .038, .026], open: [.085, .20, .12], glow: [.36, .30, .13], sun: [3.0, 2.35, 1.45], amb: [.14, .24, .18] },
    dusk:    { deep: [.008, .018, .028], open: [.045, .095, .125], glow: [.20, .12, .10], sun: [1.2, .85, .75], amb: [.09, .14, .18] },
    night:   { deep: [.001, .005, .010], open: [.006, .026, .042], glow: [.020, .045, .06], sun: [.20, .32, .42], amb: [.020, .055, .085] },
  },
  fade: [.155, .054, .074],   // how fast red, green and blue disappear, per metre
  caus: { lite: 64, low: 96, medium: 144, high: 200, ultra: 256 },      // how finely the light sheet is cut
  beams: { lite: 0, low: 0, medium: 10, high: 16, ultra: 24 },         // steps along each beam (0 = no beams)
  beamGlow: .030,
  silt: { lite: 60, low: 120, medium: 260, high: 420, ultra: 600 },
  breathSecs: 38,             // how long a breath lasts
  muffle: 520,                // Hz: how muffled sound gets under water
};

// shared by every material that can be seen while diving; the values are filled in by createDivingView
export const DU = {
  uDive: { value: 0 }, uCaus: { value: null }, uSunUW: { value: new THREE.Vector3(0, 1, 0) },
  uSunL: { value: new THREE.Vector3() }, uAmbL: { value: new THREE.Vector3() },
};
const V3 = a => a.map(v => v.toFixed(4)).join(',');
export const DIVE_GLSL = `
uniform float uDive;uniform sampler2D uCaus;uniform vec3 uSunUW,uSunL,uAmbL;
float dSoft=0.;   // set above 0 for skin and thin stems, where crisp lines would look like stripes
float dcaus(vec3 w){vec2 q=w.xz-uSunUW.xz/uSunUW.y*w.y;float so=max(clamp(-w.y*.28,.5,2.4),dSoft);   // the light nets get wider and softer the deeper they land
 float k=1.+so*.22,a=texture2D(uCaus,q/(2.6*k),so).r,b=texture2D(uCaus,vec2(q.x*.8+q.y*.6,q.y*.8-q.x*.6)/(4.1*k)+.3,so).r;return .25+.42*a+.38*b*sqrt(a+.05);}
// w: where, n: which way it faces, alb: its colour, tr: how much light shines through it (leaves), ao: how tucked away it is, gl: wet shine
vec3 diveLight(vec3 w,vec3 n,vec3 alb,float tr,float ao,float gl){float dep=max(-w.y,0.);vec3 att=exp(vec3(${V3(CFG.fade.map(v => -v * .72))})*dep);
 float nl=dot(n,uSunUW);float dif=max(nl,0.)+tr*(.35+.5*max(-nl,0.));float cs=dcaus(w);
 vec3 c=alb*(att*uSunL*dif*cs*mix(.45,1.,ao)+uAmbL*(.58+.42*n.y)*exp(-dep*.05)*ao);
 if(gl>0.){vec3 V=normalize(cameraPosition-w);c+=att*uSunL*gl*pow(max(dot(n,normalize(uSunUW+V)),0.),40.)*cs*ao;c+=uAmbL*gl*pow(1.-max(dot(n,V),0.),3.)*ao;}
 return c;}
`;
// 3D noise for moss, rock and skin
export const DIVE_NOISE = `
float d3h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float d3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(d3h(i),d3h(i+vec3(1,0,0)),f.x),mix(d3h(i+vec3(0,1,0)),d3h(i+vec3(1,1,0)),f.x),f.y),mix(mix(d3h(i+vec3(0,0,1)),d3h(i+vec3(1,0,1)),f.x),mix(d3h(i+vec3(0,1,1)),d3h(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
// moss and grain for stone and old wood; changes the normal a little too
export const MOSSY = `
void mossy(vec3 w,inout vec3 n,inout vec3 alb,float amt){float f=d3(w*5.)*.5+d3(w*11.)*.3+d3(w*23.)*.2;
 n=normalize(n+(vec3(d3(w*9.),d3(w*9.+31.),d3(w*9.+67.))-.5)*.55+(vec3(d3(w*26.),d3(w*26.+31.),d3(w*26.+67.))-.5)*.4);
 alb*=.55+.9*f;float m=smoothstep(.38,.72,n.y*.62+(d3(w*1.7)*.6+d3(w*4.1)*.4)*.75-.08)*amt;
 alb=mix(alb,vec3(.085,.15,.030)*(.55+1.1*d3(w*34.)),m);}
`;

const HOLD = new THREE.Color();

export function createDivingView({ renderer, camera, dotTex, timeU, sunDir }) {
  const col = new THREE.Color(.05, .2, .16);   // the plain water colour, for anything that only needs one
  const cur = JSON.parse(JSON.stringify(CFG.look.day));
  let on = false, fogWas = 0, steps = 16, first = true;

  // ---- 1. caustics ----
  const CR = 512;
  const cRT = new THREE.WebGLRenderTarget(CR, CR, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  DU.uCaus.value = cRT.texture;
  let sd = 5; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647; r(); r();
  const W = []; while (W.length < 20) { const a = Math.round(r() * 18 - 9), b = Math.round(r() * 18 - 9), k = Math.hypot(a, b); if (k > 2) W.push(new THREE.Vector4(a, b, .0165 / Math.pow(k, 1.25), r() * 6.283)); }   // whole-number waves, so the tile repeats without a seam
  const cMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    uniforms: { uW: { value: W }, uTime: timeU },
    vertexShader: `uniform vec4 uW[20];uniform float uTime;varying vec2 vO;
      void main(){vec2 p=position.xy,o=vec2(0.);for(int i=0;i<20;i++){vec4 w=uW[i];o+=cos(6.2831853*dot(w.xy,p)+w.w+uTime*.62*sqrt(length(w.xy)))*w.z*w.xy;}
      vO=p;gl_Position=vec4((p+o)*2.-1.,0.,1.);}`,
    // where the sheet bunches up, the same light lands on a smaller spot: brightness = old area / new area
    fragmentShader: `varying vec2 vO;void main(){vec2 a=dFdx(vO),b=dFdy(vO);gl_FragColor=vec4(vec3(min(abs(a.x*b.y-a.y*b.x)*${(CR * CR).toFixed(1)},7.)),1.);}`,
  });
  const cScene = new THREE.Scene(), cCam = new THREE.Camera(), cMesh = new THREE.Mesh(new THREE.BufferGeometry(), cMat); cMesh.frustumCulled = false; cScene.add(cMesh);
  let cSeg = 0;
  const sheet = n => { if (n === cSeg) return; cSeg = n; cMesh.geometry.dispose(); cMesh.geometry = new THREE.PlaneGeometry(1.3, 1.3, n, n).translate(.5, .5, 0); };
  sheet(CFG.caus.medium);
  function drawCaustics() {
    const rt = renderer.getRenderTarget(); renderer.getClearColor(HOLD); const al = renderer.getClearAlpha();
    renderer.setClearColor(0, 0); renderer.setRenderTarget(cRT); renderer.clear(); renderer.render(cScene, cCam); renderer.setRenderTarget(rt); renderer.setClearColor(HOLD, al);
  }

  // ---- 3. the water between you and everything ----
  const U = { tDiffuse: { value: null }, tDepth: { value: null }, tBeam: { value: null }, uPI: { value: new THREE.Matrix4() }, uCW: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() },
    uDeep: { value: new THREE.Vector3() }, uOpen: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uBeam: { value: 0 }, uTime: timeU, uBreath: { value: 1 }, ...DU };
  const VS = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
  const COMMON = `varying vec2 vUv;uniform sampler2D tDiffuse,tBeam,uCaus;uniform highp sampler2D tDepth;uniform mat4 uPI,uCW;uniform vec3 uEye,uDeep,uOpen,uGlow,uSunUW;uniform float uBeam,uTime;
    const vec3 EXT=vec3(${V3(CFG.fade)});
    vec3 ray(out float t){float z=texture2D(tDepth,vUv).r;vec4 v=uPI*vec4(vUv*2.-1.,z*2.-1.,1.);v.xyz/=v.w;t=length(v.xyz);vec3 d=mat3(uCW)*(v.xyz/t);
     if(d.y>.0001)t=min(t,-uEye.y/d.y);t=min(t,90.);return d;}`;   // the surface leaves no depth behind, so meet it here
  const beamMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: U, defines: { STEPS: 16 }, vertexShader: VS,
    fragmentShader: COMMON + `
    float bay(){ivec2 p=ivec2(gl_FragCoord.xy)&3;int x=p.x^p.y;int v=((x&1)<<3)|((p.y&1)<<2)|(x&2)|((p.y&2)>>1);return (float(v)+.5)/16.;}   // every 4x4 block covers all the in-between steps; the blur below averages them out
    float shaft(vec3 p){vec2 q=p.xz-uSunUW.xz/uSunUW.y*p.y;float a=textureLod(uCaus,q/3.6,3.6).r,b=textureLod(uCaus,q/9.+.4,3.2).r;float s=clamp(a*b-.62,0.,4.);return 1.5*s*s+.5*s;}
    void main(){float t;vec3 d=ray(t);float L=min(t,15.),j=bay();vec3 acc=vec3(0.);
     for(int i=0;i<STEPS;i++){float s=L*(float(i)+j)/float(STEPS);vec3 p=uEye+d*s;if(p.y>-.02)break;acc+=exp(-EXT*(s*.75-p.y*1.5))*shaft(p);}
     gl_FragColor=vec4(acc*L/float(STEPS),1.);}`,
  });
  const waterMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: U, vertexShader: VS,
    fragmentShader: COMMON + `
    void main(){float t;vec3 d=ray(t);vec3 c=texture2D(tDiffuse,vUv).rgb;float mu=max(dot(d,uSunUW),0.),dk=exp(uEye.y*.055);
     vec3 fog=(mix(uDeep,uOpen,pow(clamp(d.y*.5+.5,0.,1.),1.7))+uGlow*pow(mu,5.)*.6)*dk;
     vec3 tr=exp(-EXT*t);c=c*tr+fog*(1.-tr);
     if(uBeam>0.)c+=texture2D(tBeam,vUv).rgb*(uOpen*3.+uGlow*.9)*uBeam*(.30+1.25*pow(mu,3.));
     gl_FragColor=vec4(c,1.);}`,
  });
  const softMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: VS,
    fragmentShader: `varying vec2 vUv;uniform sampler2D t;void main(){vec2 e=1./vec2(textureSize(t,0)),u=vUv+e*.5;gl_FragColor=(texture2D(t,u+e*vec2(1.,1.))+texture2D(t,u+e*vec2(-1.,1.))+texture2D(t,u+e*vec2(1.,-1.))+texture2D(t,u-e))*.25;}` });
  const bRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), bRT2 = bRT.clone();
  const quad = new FullScreenQuad(waterMat);

  // ---- 4. silt and bubbles: their own little scene, hidden behind things by checking the depth picture ----
  const over = new THREE.Scene(); over.matrixWorldAutoUpdate = true;
  const OCC = `uniform highp sampler2D tDepth;uniform vec2 uRes;varying float vZ;bool hid(){return texture2D(tDepth,gl_FragCoord.xy/uRes).r<vZ;}`;
  const oU = { tDepth: U.tDepth, uRes: { value: new THREE.Vector2(1, 1) }, uTime: timeU, uMap: { value: dotTex }, uCam: { value: camera.position }, uCol: { value: new THREE.Vector3() }, uPx: { value: 1 }, ...DU };
  const SN = 600, sP = new Float32Array(SN * 3); for (let i = 0; i < SN * 3; i++) sP[i] = (Math.random() - .5) * 14;
  const siltGeo = new THREE.BufferGeometry(); siltGeo.setAttribute('position', new THREE.BufferAttribute(sP, 3));
  const silt = new THREE.Points(siltGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: oU,
    vertexShader: `uniform vec3 uCam,uSunUW;uniform sampler2D uCaus;uniform float uTime,uPx;varying float vA,vZ;
      void main(){vec3 p=position+vec3(sin(uTime*.11+position.y)*.6,uTime*.04,cos(uTime*.09+position.x)*.6);p=mod(p-uCam+7.,14.)-7.+uCam;
       vec4 mv=viewMatrix*vec4(p,1.);float d=-mv.z;vec2 q=p.xz-uSunUW.xz/uSunUW.y*p.y;float li=textureLod(uCaus,q/3.6,3.).r;
       float blur=clamp(1.-d/.9,0.,1.);vA=(1.-smoothstep(2.,7.,d))*smoothstep(.2,.5,d)*(.25+.75*li)*(1.-blur*.8)*step(p.y,-.05);
       gl_PointSize=clamp(uPx*(.008+.03*blur)/max(d,.2),1.6,26.);gl_Position=projectionMatrix*mv;vZ=gl_Position.z/gl_Position.w*.5+.5;}`,
    fragmentShader: OCC + `uniform sampler2D uMap;uniform vec3 uCol;varying float vA;void main(){if(hid())discard;gl_FragColor=vec4(uCol*texture2D(uMap,gl_PointCoord).a*vA,1.);}`,
  })); silt.frustumCulled = false; over.add(silt);

  const BN = 90, bP = new Float32Array(BN * 3).fill(-999), bR = new Float32Array(BN), bV = new Float32Array(BN), bS = new Float32Array(BN);
  const bubGeo = new THREE.BufferGeometry(); bubGeo.setAttribute('position', new THREE.BufferAttribute(bP, 3)); bubGeo.setAttribute('aR', new THREE.BufferAttribute(bR, 1));
  const bubbles = new THREE.Points(bubGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, uniforms: oU,
    vertexShader: `attribute float aR;uniform float uPx;varying float vZ;varying float vF;void main(){vec4 mv=viewMatrix*vec4(position,1.);float d=max(-mv.z,.1);vF=exp(-d*.1);gl_PointSize=clamp(uPx*aR*2./d,0.,90.);gl_Position=projectionMatrix*mv;vZ=gl_Position.z/gl_Position.w*.5+.5;}`,
    // a little glass ball: bright rim on top, a glint, almost clear in the middle
    fragmentShader: OCC + `uniform vec3 uCol;varying float vF;void main(){if(hid())discard;vec2 p=gl_PointCoord*2.-1.;p.y*=1.12;float q=dot(p,p);if(q>1.)discard;
      float rim=pow(q,2.6),up=.35+.65*smoothstep(.4,-.8,p.y);vec3 c=uCol*(rim*up*1.5+.05)+uCol*3.*smoothstep(.26,.06,length(p-vec2(-.34,-.42)));
      gl_FragColor=vec4(c*vF,clamp(rim*.75+.10+smoothstep(.26,.06,length(p-vec2(-.34,-.42))),0.,1.)*smoothstep(1.,.86,q)*vF);}`,
  })); bubbles.frustumCulled = false; over.add(bubbles);
  let bi = 0;
  function breatheOut(at, n = 6) { for (let k = 0; k < n * 2; k++) { const i = bi++ % BN, s = Math.pow(Math.random(), 2.2); bP[i * 3] = at.x + (Math.random() - .5) * .10; bP[i * 3 + 1] = at.y - Math.random() * .22; bP[i * 3 + 2] = at.z + (Math.random() - .5) * .10; bR[i] = .0035 + s * .016; bV[i] = .45 + s * .5 + Math.random() * .15; bS[i] = Math.random() * 6; } }

  class WaterPass extends Pass {
    constructor() { super(); this.enabled = false; }
    setSize(w, h) { for (const q of [bRT, bRT2]) q.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); oU.uRes.value.set(w, h); oU.uPx.value = h; }
    render(rd, write, read) {
      U.tDiffuse.value = read.texture; U.tDepth.value = read.depthTexture; U.uPI.value.copy(camera.projectionMatrixInverse); U.uCW.value.copy(camera.matrixWorld); U.uEye.value.copy(camera.position);
      if (U.uBeam.value > 0) { U.tBeam.value = null; quad.material = beamMat; rd.setRenderTarget(bRT); quad.render(rd); quad.material = softMat; softMat.uniforms.t.value = bRT.texture; rd.setRenderTarget(bRT2); quad.render(rd); U.tBeam.value = bRT2.texture; }
      quad.material = waterMat; rd.setRenderTarget(this.renderToScreen ? null : write); quad.render(rd);
      const ac = rd.autoClear, bg = camera.layers.mask; rd.autoClear = false; camera.layers.enable(0); oU.uPx.value = oU.uRes.value.y / (2 * Math.tan(camera.fov * Math.PI / 360)); rd.render(over, camera); rd.autoClear = ac; camera.layers.mask = bg;
      U.tDiffuse.value = U.tDepth.value = null;
    }
  }
  const pass = new WaterPass();

  const ease = (a, b, k) => { for (const q in a) for (let i = 0; i < 3; i++) a[q][i] += (b[q][i] - a[q][i]) * k; };
  return {
    CFG, color: col, breatheOut, pass, get on() { return on; },
    // so the first dive doesn't hitch: draw everything once while the start screen is up
    prewarm(go) { const e = pass.enabled; pass.enabled = true; U.uBeam.value = 1; drawCaustics(); go(); pass.enabled = e; },
    // call every frame before rendering. mood: the time of day, tier: quality preset
    update(dt, t, { under, mood, night, tier, fog }) {
      ease(cur, CFG.look[mood] || CFG.look.day, first || !on ? 1 : Math.min(1, dt * .8)); first = false;
      col.setRGB(...cur.open);
      if (under && !on) { fogWas = fog.density; on = true; }
      if (!under && on) { if (fog.density === 0) fog.density = fogWas; on = false; }
      DU.uDive.value = on ? 1 : 0; pass.enabled = on;
      for (let i = 0; i < BN; i++) { if (bP[i * 3 + 1] < -900) continue; bS[i] += dt; bP[i * 3] += Math.sin(bS[i] * 9) * dt * .10; bP[i * 3 + 1] += bV[i] * dt; bP[i * 3 + 2] += Math.cos(bS[i] * 7) * dt * .10; if (bP[i * 3 + 1] > -.06) bP[i * 3 + 1] = -999; }
      if (!on) return;
      fog.density = 0;   // the water pass does the fading now, the air haze would only add to it
      // sunlight bends toward straight down as it enters the water
      const hl = Math.hypot(sunDir.x, sunDir.z) || 1, sh = Math.min(.74, Math.sqrt(Math.max(0, 1 - sunDir.y * sunDir.y)) / 1.333); DU.uSunUW.value.set(sunDir.x / hl * sh, Math.sqrt(1 - sh * sh), sunDir.z / hl * sh);
      DU.uSunL.value.fromArray(cur.sun); DU.uAmbL.value.fromArray(cur.amb); U.uDeep.value.fromArray(cur.deep); U.uOpen.value.fromArray(cur.open); U.uGlow.value.fromArray(cur.glow);
      oU.uCol.value.set(cur.open[0] * 2 + cur.glow[0], cur.open[1] * 2.6 + cur.glow[1], cur.open[2] * 2.4 + cur.glow[2]);
      steps = CFG.beams[tier] ?? 10; U.uBeam.value = steps ? CFG.beamGlow * (1 - night * .5) : 0;
      if (steps && beamMat.defines.STEPS !== steps) { beamMat.defines.STEPS = steps; beamMat.needsUpdate = true; }
      sheet(CFG.caus[tier] ?? 144); drawCaustics();
      siltGeo.setDrawRange(0, CFG.silt[tier] ?? 260); bubGeo.attributes.position.needsUpdate = bubGeo.attributes.aR.needsUpdate = true;
    },
  };
}
