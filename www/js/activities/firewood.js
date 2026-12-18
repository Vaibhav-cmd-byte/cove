// Fallen sticks in the trees behind home camp. Pick them up (up to three in your arms) and carry them to the fire.
// A picked stick grows back after a few minutes, somewhere nearby.
import * as THREE from 'three';
import { bakeJoints } from '../core/perf.js';

export function createFirewood({ scene, H, spot, count = 12 }) {
  const [ex, ez] = spot.edge, [dx, dz] = spot.dir, px = -dz, pz = dx, A = spot.area;
  let sd = 77; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const barkA = new THREE.MeshStandardMaterial({ color: 0x5e4330, roughness: .95 }), barkB = new THREE.MeshStandardMaterial({ color: 0x75553b, roughness: .95 });
  const mainG = new THREE.CylinderGeometry(.035, .05, 1, 6); mainG.rotateZ(Math.PI / 2);
  const twigG = new THREE.CylinderGeometry(.012, .02, .35, 5); twigG.translate(0, .175, 0);
  const free = p => {
    if (Math.hypot(p[0] - A.x, p[1] - A.z) > A.r - 1.5) return false;
    const h = H(p[0], p[1]); if (h < 1.8) return false;
    if (spot.isFree && !spot.isFree(p[0], p[1])) return false;
    for (const b of spot.blocks || []) if (Math.hypot(p[0] - b.x, p[1] - b.z) < b.r + (b.len || 0) + 1) return false;
    return true;
  };
  const pickSpot = () => {
    for (let k = 0; k < 60; k++) { const f = 15 + r() * 16, s = (r() - .5) * 34, p = [ex + dx * f + px * s, ez + dz * f + pz * s]; if (free(p)) return p; }
    return [ex + dx * 18, ez + dz * 18];
  };
  const sticks = [];
  for (let i = 0; i < count; i++) {
    const m = new THREE.Group(), len = .8 + r() * .5;
    const main = new THREE.Mesh(mainG, i % 2 ? barkA : barkB); main.scale.set(len, 1, 1); m.add(main);
    for (let k = 0; k < 2; k++) { const tw = new THREE.Mesh(twigG, barkA); tw.position.x = (r() - .5) * len * .7; tw.rotation.set(0, r() * 6.28, .5 + r() * .7); m.add(tw); }
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    bakeJoints(m); scene.add(m);
    const s = { mesh: m, x: 0, z: 0, gone: 0 };
    const place = () => { const p = pickSpot(); s.x = p[0]; s.z = p[1]; m.position.set(p[0], H(p[0], p[1]) + .04, p[1]); m.rotation.set(0, r() * 6.28, (r() - .5) * .1); m.visible = true; s.gone = 0; };
    place(); s.place = place; sticks.push(s);
  }
  return {
    sticks,
    take(s) { s.mesh.visible = false; s.gone = 200 + r() * 120; },
    update(dt, nearX, nearZ) {
      for (const s of sticks) if (s.gone > 0) { s.gone -= dt; if (s.gone <= 0) { s.place(); if (Math.hypot(s.x - nearX, s.z - nearZ) < 12) s.gone = 20; if (s.gone > 0) s.mesh.visible = false; } }
    },
  };
}
