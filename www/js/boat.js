// Boat: the trawler model, lantern, helm and wheel, the angler, spray, and the boat's state.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { $ } from './settings.js';
import { scene } from './core.js';
import { onMood } from './sky.js';
import { H } from './terrain.js';
import { dotTex } from './world.js';

// ---- boat (fishing trawler, 12 m, bow along +Z, waterline at y=0) ----
const BL = 6, BW = 1.75; // half length, half beam in metres
export const boat = new THREE.Group(); scene.add(boat);
new GLTFLoader().load(new URL('../models/fishing_boat.glb', import.meta.url).href, g => {
  g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.vertexColors = true; o.material.needsUpdate = true; } });
  boat.add(g.scene);
}, undefined, () => { $('err').textContent = 'The boat model could not load.'; });

// ---- a chill angler: sits on the hatch facing the wake, rod over the stern ----
const lantern = {};
{
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.3, 6), new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: .6 }));
  pole.position.set(.95, 1.75, -2.2); boat.add(pole);
  lantern.glass = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, .22, 10), new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffa24a, emissiveIntensity: .2, roughness: .3 }));
  lantern.glass.position.set(.95, 2.45, -2.2); boat.add(lantern.glass);
  lantern.light = new THREE.PointLight(0xffa860, 0, 16, 2); lantern.light.position.set(.95, 2.4, -2.2); boat.add(lantern.light);
}
onMood(P => { lantern.light.intensity = P.lan; lantern.glass.material.emissiveIntensity = .2 + P.lan * .6; });
// ---- helm at the bow: pedestal, console, brass compass and a wooden ship's wheel ----
export const helm = new THREE.Group(); helm.position.set(0, 1.14, 4.85); helm.visible = false; boat.add(helm);
export const wheelG = new THREE.Group();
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
export function updateAngler(t) {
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

// ---- spray off the bow ----
const SPN = 500, spPos = new Float32Array(SPN * 3).fill(-999), spVel = new Float32Array(SPN * 3), spLife = new Float32Array(SPN);
const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
export const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: dotTex, color: 0xeef6f5, size: .22, transparent: true, opacity: .75, depthWrite: false }));
spray.frustumCulled = false; scene.add(spray); let spI = 0;
export function sprayStep(dt, sp, nfx, nfz) {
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
}

// ---- boat state: position, heading, velocity, attitude, controls, helm look ----
export const st = { x: 0, z: 60, hd: Math.PI, vx: 0, vz: 0, y: 0, pitch: 0, roll: 0, camYaw: 0, thr: 0, steer: 0, wheel: 0, headYaw: 0, headPitch: 0 };
for (let r = 0; r < 200 && H(st.x, st.z) > -3; r += 4) st.z = 60 - r;   // start in deep water
