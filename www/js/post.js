// Post-processing: bloom, output and a light colour grade.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { S } from './settings.js';
import { renderer, scene, camera } from './core.js';
import { curP, onMood } from './sky.js';

const gradeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;
  float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.08);c=(c-.5)*1.04+.5;
  c*=mix(1.,.8,smoothstep(.5,1.2,length((vUv-.5)*vec2(1.3,1.))*1.4));gl_FragColor=vec4(c,1.);}`
};
export let composer, bloom = null;
let builtAA = -1;
function makeComposer() {
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: S.aa ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), curP ? .3 + curP.night * .15 : .3, .55, .92); composer.addPass(bloom);
  composer.addPass(new OutputPass()); composer.addPass(new ShaderPass(gradeShader));
  builtAA = S.aa;
}
// (re)build the composer when anti-aliasing changes
export function ensureComposer() { if (builtAA !== S.aa) makeComposer(); }
onMood(P => { if (bloom) bloom.strength = .3 + P.night * .15; });
