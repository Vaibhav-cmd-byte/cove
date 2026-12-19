// Dock spots: where the boat can tie up and you can step ashore.
// home camp (a wooden jetty on the shore facing the sunset), the deer meadow beach, and the big island's cove.
import * as THREE from 'three';
import { SITE } from '../world/terrain-height.js';

export function createDocks({ scene, H, ISLANDS, world, findShore }) {
  const spots = [];
  const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  const edgeAlong = (sx, sz, dx, dz) => { // walk from water toward land along d until dry
    let x = sx, z = sz; for (let i = 0; i < 400 && H(x, z) < -.05; i++) { x += dx * .25; z += dz * .25; } return [x, z];
  };
  const deepAlong = (ex, ez, dx, dz, need) => { // from the edge go out into the lake until deep enough
    for (let L = 4; L < 60; L += .5) if (H(ex - dx * L, ez - dz * L) < need) return L; return 30;
  };

  // ---- home camp: on the shore opposite the setting sun, with a jetty ----
  const home = findShore(Math.atan2(.82, -.55), .5, 1.4);
  {
    const [ex, ez] = home.edge, [dx, dz] = home.dir, px = -dz, pz = dx;
    const L = Math.min(22, deepAlong(ex, ez, dx, dz, -2.4) + 2);
    const jStart = 3, jLen = L + jStart, jy = .55, jw = 2.2;
    const cx = ex - dx * (L - jLen / 2), cz = ez - dz * (L - jLen / 2);  // centre of the planks
    const jetty = new THREE.Group(); jetty.position.set(cx, 0, cz); jetty.rotation.y = Math.atan2(dx, dz); scene.add(jetty);
    const plank = new THREE.MeshStandardMaterial({ color: 0x7b5a3c, roughness: .8 }), post = new THREE.MeshStandardMaterial({ color: 0x4d3826, roughness: .9 });
    const n = Math.round(jLen / .32), pg = new THREE.BoxGeometry(jw, .06, .28);
    const planks = new THREE.InstancedMesh(pg, plank, n), o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { o.position.set((Math.sin(i * 7.3) * .03), jy, -jLen / 2 + i * .32 + .16); o.rotation.set(0, Math.sin(i * 3.1) * .015, 0); o.updateMatrix(); planks.setMatrixAt(i, o.matrix); const g = .85 + .3 * ((i * 37 % 11) / 11); c.setRGB(g, g * .97, g * .92); planks.setColorAt(i, c); }
    planks.castShadow = planks.receiveShadow = true; jetty.add(planks);
    const pn = Math.ceil(jLen / 2.4) + 1, posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .11, 3.2, 7), post, pn * 2);
    let k = 0; for (let i = 0; i < pn; i++) for (const s of [-1, 1]) { o.position.set(s * (jw / 2 + .02), jy - 1.2, -jLen / 2 + i * (jLen / (pn - 1))); o.rotation.set(0, 0, 0); o.updateMatrix(); posts.setMatrixAt(k++, o.matrix); }
    posts.castShadow = true; jetty.add(posts);
    // two mooring bollards at the far end
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, .35, 8), post); b.position.set(s * (jw / 2 - .15), jy + .2, -jLen / 2 + .5); jetty.add(b); }
    const endX = ex - dx * L, endZ = ez - dz * L;
    const moor = [endX + dx * 2.5 + px * (jw / 2 + 2.1), endZ + dz * 2.5 + pz * (jw / 2 + 2.1)];
    spots.push({
      id: 'home', name: 'home camp', moor, hd: Math.atan2(dx, dz), edge: home.edge, dir: home.dir,
      land: [endX + dx * 2.5, endZ + dz * 2.5], area: { x: ex + dx * 7, z: ez + dz * 7, r: 30 },
      jetty: { cx, cz, ang: Math.atan2(dx, dz), half: jLen / 2, w: jw / 2, y: jy + .03 },
    });
    world.home = home;
  }

  // ---- deer meadow: a sandy beach a little along the shore from the deer ----
  {
    const D = world.deer, [dx, dz] = D.dir, px = -dz, pz = dx;
    const [ex, ez] = edgeAlong(D.edge[0] + px * 26 - dx * 15, D.edge[1] + pz * 26 - dz * 15, dx, dz);
    const L = deepAlong(ex, ez, dx, dz, -2.2);
    spots.push({ id: 'meadow', name: 'deer meadow', moor: [ex - dx * (L + 6.4), ez - dz * (L + 6.4)], hd: Math.atan2(dx, dz), edge: [ex, ez], dir: [dx, dz],
      land: [ex + dx * 1.6, ez + dz * 1.6], area: { x: ex + dx * 8 - px * 10, z: ez + dz * 8 - pz * 10, r: 28 } });
  }

  // ---- the big island's cove, on the side facing the open lake ----
  {
    const [cx, cz, r] = ISLANDS[0], [ux, uz] = norm(-cx, -cz), dx = -ux, dz = -uz;
    let ex = cx, ez = cz; for (let s = 0; s < 120 && H(ex, ez) > -.05; s += .25) { ex = cx + ux * s; ez = cz + uz * s; }
    const L = deepAlong(ex, ez, dx, dz, -2.2);
    spots.push({ id: 'island', name: 'island cove', moor: [ex - dx * (L + 6.4), ez - dz * (L + 6.4)], hd: Math.atan2(dx, dz), edge: [ex, ez], dir: [dx, dz],
      land: [ex + dx * 1.8, ez + dz * 1.8], area: { x: cx, z: cz, r: Math.hypot(ex - cx, ez - cz) + 4 } });
  }

  // ---- the quiet landing: a bit of beach under steep woods. Where the trail goes is for you to find (world/hidden-falls.js) ----
  {
    const [dx, dz] = SITE.dir, [ex, ez] = edgeAlong(SITE.edge[0] - dx * 15, SITE.edge[1] - dz * 15, dx, dz), L = deepAlong(ex, ez, dx, dz, -2.2);
    spots.push({ id: 'falls', name: 'quiet landing', moor: [ex - dx * (L + 6.4), ez - dz * (L + 6.4)], hd: Math.atan2(dx, dz), edge: [ex, ez], dir: [dx, dz],
      land: [ex + dx * 1.8, ez + dz * 1.8], area: { x: ex + dx * 8, z: ez + dz * 8, r: 12 } });
  }

  // ground height where you can stand, or null where you can't (water, outside the area)
  function groundAt(spot, x, z) {
    if (spot.ground) return spot.ground(x, z);   // a place with its own idea of where you can walk
    const j = spot.jetty;
    if (j) { const ddx = x - j.cx, ddz = z - j.cz, c = Math.cos(j.ang), s = Math.sin(j.ang), lz = ddx * s + ddz * c, lx = ddx * c - ddz * s;
      if (Math.abs(lx) <= j.w - .15 && Math.abs(lz) <= j.half) return { y: j.y, surf: 'wood' }; }
    const a = spot.area; if (Math.hypot(x - a.x, z - a.z) > a.r) return null;
    if (obstacle && obstacle(x, z)) return null;
    if (spot.blocks) for (const b of spot.blocks) {
      if (b.len) { const c = Math.cos(b.ang), s = Math.sin(b.ang), ox = x - b.x, oz = z - b.z, lx = Math.max(-b.len, Math.min(b.len, ox * c - oz * s));
        if (Math.hypot(ox - lx * c, oz + lx * s) < b.r) return null; }
      else if (Math.hypot(x - b.x, z - b.z) < b.r) return null;
    }
    const h = H(x, z); if (h < .12) return null;
    return { y: h, surf: h < 1.6 ? 'sand' : 'grass' };
  }
  let obstacle = null;
  return { spots, groundAt, setObstacles(fn) { obstacle = fn; } };
}
