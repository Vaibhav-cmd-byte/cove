// Home camp: your own little spot above the jetty. A canvas tent, a stone fire ring (unlit for now),
// a log to sit on facing the lake, and a crate with a lantern. Everything sits on the real ground height.
import * as THREE from 'three';

export function createHomeCamp({ scene, H, spot }) {
  const [ex, ez] = spot.edge, [dx, dz] = spot.dir, px = -dz, pz = dx;
  const at = (f, s) => { const x = ex + dx * f + px * s, z = ez + dz * f + pz * s; return [x, H(x, z), z]; };
  const M = (c, r = .9, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o });
  const g = new THREE.Group(); scene.add(g);
  const face = Math.atan2(-dx, -dz);     // facing the lake
  const shadow = o => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // ---- fire ring ----
  const [fx, fy, fz] = at(9, 0);
  const ring = new THREE.Group(); ring.position.set(fx, fy, fz); g.add(ring);
  const stone = M(0x77726a, .95), stoneG = new THREE.DodecahedronGeometry(.17, 0);
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, s = new THREE.Mesh(stoneG, stone);
    s.position.set(Math.cos(a) * .62, .06, Math.sin(a) * .62); s.scale.set(1.1 + Math.sin(i * 3.7) * .25, .7 + Math.sin(i * 1.3) * .15, .9);
    s.rotation.set(i * .7, i * 1.3, i * .4); ring.add(s);
  }
  const ash = new THREE.Mesh(new THREE.CircleGeometry(.5, 20), M(0x2e2a27, 1)); ash.rotation.x = -Math.PI / 2; ash.position.y = .02; ring.add(ash);
  const char = M(0x231b16, 1);
  for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .6, 7), char); l.rotation.set(Math.PI / 2 - .25, i * 2.1, 0); l.position.set(Math.cos(i * 2.1) * .1, .12, Math.sin(i * 2.1) * .1); ring.add(l); }
  shadow(ring);

  // ---- log seat, on the land side of the fire so you look over it to the water ----
  const [lx, ly, lz] = at(10.9, 0);
  const bark = M(0x5b4331, .95), wood = M(0xb08a62, .8);
  const log = new THREE.Group(); log.position.set(lx, ly, lz); log.rotation.y = face; g.add(log);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.21, .23, 1.9, 12), bark); trunk.rotation.z = Math.PI / 2; trunk.position.y = .2; log.add(trunk);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(.205, 12), wood); e.position.set(s * .951, .2, 0); e.rotation.y = s * Math.PI / 2; log.add(e); }
  const flat = new THREE.Mesh(new THREE.BoxGeometry(1.7, .03, .2), wood); flat.position.y = .41; log.add(flat);   // the worn top you sit on
  shadow(log);

  // ---- tent, off to one side, door turned toward the fire ----
  const [tx, ty, tz] = at(14.5, 5.2);
  const tent = new THREE.Group(); tent.position.set(tx, ty, tz); tent.rotation.y = Math.atan2(fx - tx, fz - tz); g.add(tent);
  const canvas = M(0xc9b48a, .95, { side: THREE.DoubleSide }), canvasD = M(0xa8916a, .95, { side: THREE.DoubleSide });
  const W = 1.2, Ht = 1.45, L = 2.4, sl = Math.hypot(W, Ht), ang = Math.atan2(W, Ht);
  for (const s of [-1, 1]) { const pg = new THREE.PlaneGeometry(sl, L); pg.rotateX(Math.PI / 2); pg.rotateZ(-s * (Math.PI / 2 - ang));
    const p = new THREE.Mesh(pg, canvas); p.position.set(s * W / 2, Ht / 2, 0); tent.add(p); }
  const tri = new THREE.Shape(); tri.moveTo(-W, 0); tri.lineTo(W, 0); tri.lineTo(0, Ht); tri.lineTo(-W, 0);
  const back = new THREE.Mesh(new THREE.ShapeGeometry(tri), canvasD); back.position.z = -L / 2; tent.add(back);
  // front door flaps, tied open
  for (const s of [-1, 1]) { const f = new THREE.Shape(); f.moveTo(0, Ht); f.lineTo(s * W * .55, 0); f.lineTo(s * W, 0); f.lineTo(0, Ht);
    const fl = new THREE.Mesh(new THREE.ShapeGeometry(f), canvasD); fl.position.z = L / 2 + .01; tent.add(fl); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, L), M(0x3f4a3a, 1)); floor.rotation.x = -Math.PI / 2; floor.position.y = .03; tent.add(floor);
  const bag = new THREE.Mesh(new THREE.CapsuleGeometry(.24, 1.4, 4, 10), M(0x8a3b2c, .8)); bag.rotation.x = Math.PI / 2; bag.scale.y = 1; bag.scale.z = .45; bag.position.set(.25, .12, -.1); tent.add(bag);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(.45, .12, .28), M(0xe6dfcf, .9)); pillow.position.set(.25, .1, -.95); tent.add(pillow);
  const pole = M(0x6b5038, .8);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, Ht + .15, 6), pole); p.position.set(0, (Ht + .15) / 2, s * (L / 2 + .02)); tent.add(p); }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, L + .3, 6), pole); ridge.rotation.x = Math.PI / 2; ridge.position.y = Ht; tent.add(ridge);
  // guy ropes and pegs
  const ropeM = new THREE.LineBasicMaterial({ color: 0xd9cdb0, transparent: true, opacity: .8 });
  for (const s of [-1, 1]) { const pts = [new THREE.Vector3(0, Ht + .1, s * (L / 2 + .02)), new THREE.Vector3(0, .02, s * (L / 2 + 1.1))];
    tent.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeM));
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(.02, .01, .2, 5), pole); peg.position.set(0, .06, s * (L / 2 + 1.1)); tent.add(peg); }
  shadow(tent);

  // ---- a crate with a little lantern, between tent and fire ----
  const [cx, cy, cz] = at(12.6, 2.6);
  const crate = new THREE.Group(); crate.position.set(cx, cy, cz); crate.rotation.y = face + .4; g.add(crate);
  const box = new THREE.Mesh(new THREE.BoxGeometry(.55, .4, .4), M(0x8b6a47, .85)); box.position.y = .2; crate.add(box);
  for (const y of [.08, .32]) { const sl2 = new THREE.Mesh(new THREE.BoxGeometry(.57, .05, .42), M(0x6e5236, .85)); sl2.position.y = y; crate.add(sl2); }
  const lanBase = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, .04, 10), M(0x2b2b2b, .5, { metalness: .6 })); lanBase.position.set(.1, .42, 0); crate.add(lanBase);
  const glassM = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb35c, emissiveIntensity: .4, roughness: .3, transparent: true, opacity: .85 });
  const lanGlass = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .14, 10), glassM); lanGlass.position.set(.1, .51, 0); crate.add(lanGlass);
  const lanTop = new THREE.Mesh(new THREE.ConeGeometry(.08, .06, 10), M(0x2b2b2b, .5, { metalness: .6 })); lanTop.position.set(.1, .61, 0); crate.add(lanTop);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(.045, .04, .1, 10), M(0x3d6b73, .5)); mug.position.set(-.14, .45, .05); crate.add(mug);
  shadow(crate);
  const lanLight = new THREE.PointLight(0xffb066, 0, 7, 2); lanLight.position.set(cx, cy + .7, cz); g.add(lanLight);

  // ---- a small firewood pile beside the log (fuel for later) ----
  const [wx, wy, wz] = at(11.4, -1.9);
  const pile = new THREE.Group(); pile.position.set(wx, wy, wz); pile.rotation.y = face + 1.2; g.add(pile);
  for (let i = 0; i < 6; i++) { const r = i < 3 ? 0 : 1, c = i % 3, l = new THREE.Mesh(new THREE.CylinderGeometry(.06, .065, .7, 7), i % 2 ? bark : M(0x6a4e38, .95));
    l.rotation.z = Math.PI / 2; l.position.set(0, .07 + r * .12, (c - 1) * .14 + r * .07); pile.add(l); }
  shadow(pile);

  // things you can't walk through
  const blocks = [{ x: fx, z: fz, r: .75 }, { x: lx, z: lz, r: .3, len: .95, ang: face }, { x: tx, z: tz, r: 1.35 }, { x: cx, z: cz, r: .35 }, { x: wx, z: wz, r: .4 }];
  // the seat: middle of the log, facing the lake
  const seat = { x: lx + Math.sin(face) * .02, y: ly + .43, z: lz + Math.cos(face) * .02, hd: face };
  // stand-up point: just behind the log
  const standAt = [lx - Math.sin(face) * .7, lz - Math.cos(face) * .7];

  function update(dt, t, night) {
    const k = Math.max(0, night - .15);
    lanLight.intensity = k * 1.6 * (1 + Math.sin(t * 7.3) * .04 + Math.sin(t * 13.1) * .03);
    glassM.emissiveIntensity = .3 + k * 2.4;
  }
  return { group: g, blocks, seat, standAt, fire: [fx, fy, fz], tent: [tx, ty, tz], crate: [cx, cy, cz], crateRot: face + .4, mug, update };
}
