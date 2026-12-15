// Jumping fish: an arc out of the water with a splash at each end (glows at night).
import * as THREE from 'three';
import { scene, sound } from './core.js';
import { curP } from './sky.js';
import { H } from './terrain.js';
import { taps } from './water.js';
import { st } from './boat.js';

const fish = new THREE.Group();
{
  const fm = new THREE.MeshStandardMaterial({ color: 0xb9c4cc, metalness: .7, roughness: .3, emissive: 0x0a3a44 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 8), fm); b.scale.set(.8, 1, 3.2); fish.add(b);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(.12, .25, 4), fm); tail.rotation.x = -Math.PI / 2; tail.position.z = -.5; tail.scale.x = .25; fish.add(tail);
  fish.visible = false; scene.add(fish);
}
let fishT = -1, nextFish = 6; const fishA = new THREE.Vector3(), fishB = new THREE.Vector3();
export function fishStep(dt, t) {
  if (fishT < 0) {
    if (t < nextFish) return;
    nextFish = t + (curP && curP.night > .5 ? 2.5 : 6) + Math.random() * 6;
    const a = st.hd + (Math.random() - .5) * 2.2, d = 14 + Math.random() * 30, x = st.x + Math.sin(a) * d, z = st.z + Math.cos(a) * d;
    if (H(x, z) > -1.5) return;
    const dir = Math.random() * 6.28, len = 1.8 + Math.random() * 1.6;
    fishA.set(x, 0, z); fishB.set(x + Math.cos(dir) * len, 0, z + Math.sin(dir) * len);
    fishT = 0; fish.visible = true; taps.push({ x, z, s: .3, r: 1.8 }); sound.splash && sound.splash(.6);
    return;
  }
  fishT += dt / .85; const u = Math.min(fishT, 1);
  fish.position.lerpVectors(fishA, fishB, u); fish.position.y = Math.sin(u * Math.PI) * 1.1 - .1;
  fish.lookAt(fishB.x, fish.position.y + Math.cos(u * Math.PI) * 1.4, fishB.z);
  if (u >= 1) { fish.visible = false; fishT = -1; taps.push({ x: fishB.x, z: fishB.z, s: .35, r: 2 }); sound.splash && sound.splash(1); }
}
