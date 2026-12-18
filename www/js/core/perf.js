// Frame-speed helpers. The picture stays the same: these only skip work nobody can see.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
    const lods = [g, ...[2, 4].map(s => { const c = new THREE.BufferGeometry(); for (const name in geo.attributes) c.setAttribute(name, geo.attributes[name]); c.setIndex(coarse(tx * per, tz * per, per, s, segs + 1)); c.boundingBox = box; c.boundingSphere = g.boundingSphere; return c; })];
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; group.add(m); m.userData.lods = lods; m.userData.shore = box.min.y < 2 && box.max.y > -2;
  }
  return group;
}

// A lighter version of one tile: squares s times bigger, each a fan around its middle point. Along the tile's border every
// original point is kept, so a light tile and a full tile always meet exactly, without cracks.
function coarse(x0, z0, per, s, row) {
  const idx = [], at = (x, z) => (z0 + z) * row + x0 + x;
  for (let z = 0; z < per; z += s) for (let x = 0; x < per; x += s) {
    const ring = [], side = (ax, az, dx, dz, edge) => { for (let i = 0; i < s; i += edge ? 1 : s) ring.push(at(ax + dx * i, az + dz * i)); };
    side(x, z, 0, 1, x === 0); side(x, z + s, 1, 0, z + s === per); side(x + s, z + s, 0, -1, x + s === per); side(x + s, z, -1, 0, z === 0);
    const mid = at(x + s / 2, z + s / 2); for (let i = 0; i < ring.length; i++) idx.push(mid, ring[i], ring[(i + 1) % ring.length]);
  }
  return new THREE.BufferAttribute(new Uint32Array(idx), 1);
}
// pick a detail level for each tile by how far away it is; tiles with a shoreline stay finer for longer
export function tileLOD(group, eye, near, far) {
  for (const m of group.children) {
    const b = m.geometry.boundingBox, dx = Math.max(b.min.x - eye.x, 0, eye.x - b.max.x), dz = Math.max(b.min.z - eye.z, 0, eye.z - b.max.z), d = Math.hypot(dx, dz) * (m.userData.shore ? .6 : 1), now = m.userData.lods.indexOf(m.geometry), k = d < near ? 0 : d < far || m.userData.shore ? 1 : 2;
    if (k !== now && (k < now || d > (k === 1 ? near : far) + 12)) m.geometry = m.userData.lods[k];   // a little slack, so it never flips back and forth
  }
}

// People and animals are built from many little shapes. Everything that hangs on the same joint moves together,
// so it can be one mesh: same look, a fraction of the draw calls. Glowing, see-through and double-sided parts stay apart.
const jointMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .87 });
export function bakeJoints(root, keep = []) {
  const skip = new Set(keep), groups = []; root.traverse(o => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) {
    const parts = g.children.filter(o => o.isMesh && !o.isInstancedMesh && o.visible && !o.children.length && !skip.has(o) && o.material.isMeshStandardMaterial && !o.material.transparent && !o.material.map && !o.material.vertexColors && !o.material.flatShading && o.material.side === THREE.FrontSide && o.material.emissive.getHex() === 0 && o.material.metalness === 0);
    if (parts.length < 2) continue;
    const geos = parts.map(o => {
      o.updateMatrix(); const q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); for (const n in q.attributes) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); q.applyMatrix4(o.matrix);
      const c = o.material.color, a = new Float32Array(q.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q;
    });
    const m = new THREE.Mesh(mergeGeometries(geos), jointMat); m.castShadow = parts.some(o => o.castShadow); m.receiveShadow = parts.some(o => o.receiveShadow);
    for (const o of parts) g.remove(o); g.add(m);
  }
  return root;
}

// The lake surface: one sheet that follows you, with small squares close by and big ones far away.
export function lakeSheet(segs, reach = 700, a = 100) {
  const g = new THREE.PlaneGeometry(2, 2, segs, segs).rotateX(-Math.PI / 2), p = g.attributes.position, w = u => Math.sign(u) * (a * Math.abs(u) + (reach - a) * Math.abs(u) ** 3);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, w(p.getX(i)), 0, w(p.getZ(i)));
  return g;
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
