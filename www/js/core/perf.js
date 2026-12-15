// Frame-speed helpers. The picture stays the same: these only skip work nobody can see.
import * as THREE from 'three';

// Things above the water (trees, birds, camps) live on this layer, so the "look down through the water" pass can skip them.
export const ABOVE = 1;
export const aboveWater = o => { o.traverse(c => { if (!c.isLight) c.layers.set(ABOVE); }); return o; };

// One big grid mesh -> n x n tiles sharing the same vertices, so tiles behind you are never drawn.
export function tileGrid(geo, mat, segs, n) {
  const group = new THREE.Group(), src = geo.index.array, per = segs / n, pos = geo.attributes.position, v = new THREE.Vector3();
  for (let tz = 0; tz < n; tz++) for (let tx = 0; tx < n; tx++) {
    const idx = new Uint32Array(per * per * 6), box = new THREE.Box3(); let k = 0;
    for (let z = 0; z < per; z++) for (let x = 0; x < per; x++) {
      const q = ((tz * per + z) * segs + tx * per + x) * 6;
      for (let i = 0; i < 6; i++) { const id = src[q + i]; idx[k++] = id; box.expandByPoint(v.fromBufferAttribute(pos, id)); }
    }
    const g = new THREE.BufferGeometry();
    for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name]);
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; group.add(m);
  }
  return group;
}

// src.userData.at[i] tells where tree i ended up, for code that points at single trees (like walking collisions).
// One huge InstancedMesh -> one per map square, each with its own bounds, so whole groves are skipped when out of view.
export function splitInstances(src, cell) {
  const n = src.userData.full ?? src.count, map = new Map(), M = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    src.getMatrixAt(i, M); const k = Math.floor(M.elements[12] / cell) + '|' + Math.floor(M.elements[14] / cell);
    if (!map.has(k)) map.set(k, []); map.get(k).push(i);
  }
  const at = src.userData.at = [];
  return [...map.values()].map(ids => {
    const m = new THREE.InstancedMesh(src.geometry, src.material, ids.length);
    ids.forEach((id, j) => { at[id] = [m, j]; src.getMatrixAt(id, M); m.setMatrixAt(j, M); if (src.instanceColor) { src.getColorAt(id, c); m.setColorAt(j, c); } });
    m.castShadow = src.castShadow; m.receiveShadow = src.receiveShadow; m.userData.full = ids.length; m.matrixAutoUpdate = false;
    m.computeBoundingSphere(); m.boundingSphere.radius += 1.5;   // room for the wind sway
    return m;
  });
}

// Smooth resolution control: eases sharpness down when frames run late and back up when there is room.
// It remembers a level that was too much, so it settles instead of flip-flopping.
export function createDynRes(onChange, { min = .7, max = 1.25 } = {}) {
  let k = 1, xs = [], good = 0, ceil = max, cool = 4, age = 0, moves = 0;
  return {
    get k() { return k; },
    reset() { moves = 0; k = 1; xs = []; good = 0; ceil = max; cool = 4; },
    sample(dt) {
      if (cool > 0) { cool -= dt; return; }
      age += dt; xs.push(dt); if (xs.length < 45) return;
      xs.sort((a, b) => a - b); const fps = 1 / xs[xs.length >> 1]; xs = [];
      if (moves >= 5 && fps >= 38) return;   // settled: the picture is left alone unless it gets really slow
      if (fps < 50 && k > min) { moves++; ceil = Math.min(ceil, k - .05); k = Math.max(min, k - (fps < 35 ? .15 : .08)); good = 0; cool = 1.5; onChange(); }
      else if (fps > 57) { if (++good >= 8 && k + .08 <= ceil) { moves++; k = Math.min(ceil, k + .08); good = 0; cool = 1.5; onChange(); } }
      else good = 0;
      if (age > 240) { age = 0; ceil = max; }   // phones cool down: allow another try now and then
    },
  };
}
