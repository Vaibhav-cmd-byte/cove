// The player character: a low-poly angler built from jointed parts (a puppet rig), animated in code.
// Faces +Z. Feet at the group's origin. About 1.75 m tall.
import * as THREE from 'three';

export function createAvatar() {
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: .85 });
  const skin = M(0xc68b66), shirt = M(0xe9e2d2), pants = M(0x46505e), straw = M(0xd8b46a), band = M(0x9c4a3a), sandal = M(0x5a3d28), hair = M(0x241a14);
  const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };
  // a capsule hanging down (or up) from a joint
  const seg = (parent, len, r, mat, up = false) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(.01, len - 2 * r), 4, 10), mat);
    m.position.y = up ? len / 2 : -len / 2; m.castShadow = true; parent.add(m); return m;
  };
  const root = new THREE.Group();
  const hips = joint(root, 0, .95, 0);
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(.16, 12, 8), pants); pelvis.scale.set(1.05, .7, .8); pelvis.castShadow = true; hips.add(pelvis);
  const spine = joint(hips, 0, .04, 0);
  seg(spine, .52, .17, shirt, true).scale.set(1.05, 1, .78);
  const chest = joint(spine, 0, .44, 0);
  const neck = joint(chest, 0, .07, 0); seg(neck, .1, .05, skin, true);
  const head = joint(neck, 0, .17, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(.115, 16, 12), skin); skull.scale.set(.95, 1.05, 1); skull.castShadow = true; head.add(skull);
  const hr = new THREE.Mesh(new THREE.SphereGeometry(.12, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), hair); hr.position.set(0, .01, -.01); hr.rotation.x = -.3; head.add(hr);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(.02, .05, 5), skin); nose.rotation.x = Math.PI / 2; nose.position.set(0, -.01, .115); head.add(nose);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(.3, .32, .02, 22), straw); brim.position.y = .08; brim.rotation.x = .06; brim.castShadow = true; head.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, .13, 18), straw); crown.position.y = .15; crown.castShadow = true; head.add(crown);
  const rib = new THREE.Mesh(new THREE.CylinderGeometry(.142, .142, .035, 18), band); rib.position.y = .11; head.add(rib);
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const sh = joint(chest, s * .22, -.02, 0); seg(sh, .3, .058, shirt);
    const el = joint(sh, 0, -.3, 0); seg(el, .27, .048, skin);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(.052, 10, 8), skin); hand.position.y = -.3; hand.scale.set(.85, 1.1, .7); el.add(hand);
    arms.push({ s, sh, el, hand });
    const th = joint(hips, s * .1, -.03, 0); seg(th, .45, .078, pants);
    const kn = joint(th, 0, -.45, 0); seg(kn, .42, .064, pants);
    const ft = joint(kn, 0, -.43, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(.1, .05, .23), sandal); foot.position.set(0, -.015, .055); foot.castShadow = true; ft.add(foot);
    legs.push({ s, th, kn, ft });
  }
  // an armful of sticks, held against the chest
  const bundle = new THREE.Group(); bundle.position.set(0, .12, .24); chest.add(bundle);
  const bm = M(0x6a4b33), bsticks = [];
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, .9, 6), bm); b.rotation.z = Math.PI / 2 + (i - 1) * .12; b.position.set((i - 1) * .03, i * .065, (i % 2) * .04); b.castShadow = true; b.visible = false; bundle.add(b); bsticks.push(b); }
  let carryN = 0, held = null, holdPose = null, sipT = 0, castK = 0, reelK = 0;
  const grip = new THREE.Group(); grip.position.set(0, -.33, .02); arms[0].el.add(grip);   // right hand
  root.traverse(o => { if (o.isMesh) o.receiveShadow = true; });

  let ph = 0, sitK = 0;
  const lerp = (a, b, k) => a + (b - a) * k;
  // speed in m/s; t = time in s; sit = 0 standing / 1 seated on something knee-high
  function update(dt, t, speed, sit = 0) {
    sitK += (sit - sitK) * Math.min(1, dt * 2.2);
    const S = sitK, w = Math.min(speed / 1.4, 1) * (1 - S), k = Math.min(1, dt * 10);
    ph += dt * (1.2 + speed * 3.2) * (w > .02 ? 1 : 0);
    const breathe = Math.sin(t * 1.5);
    for (const L of legs) {
      const p = ph + (L.s > 0 ? Math.PI : 0);
      L.th.rotation.x = lerp(L.th.rotation.x, lerp(Math.sin(p) * .5 * w, -1.45, S), k);
      L.th.rotation.z = lerp(L.th.rotation.z, L.s * .08 * S, k);
      L.kn.rotation.x = lerp(L.kn.rotation.x, lerp(Math.max(0, Math.sin(p + 1.3)) * .85 * w + .04, 1.4, S), k);
      L.ft.rotation.x = lerp(L.ft.rotation.x, lerp(-Math.max(0, Math.sin(p + .3)) * .3 * w, .05, S), k);
    }
    const C = carryN > 0 ? 1 : 0;
    sipT = Math.max(0, sipT - dt); const sipK = sipT > 0 ? Math.sin(Math.min(1, (2.4 - sipT) / 2.4) * Math.PI) ** .6 : 0;
    for (const A of arms) {
      const p = ph + (A.s > 0 ? 0 : Math.PI);
      const swing = lerp(Math.sin(p) * .42 * w + Math.sin(t * .9 + A.s) * .03 * (1 - w), -.75 + Math.sin(t * .5 + A.s) * .02, S);
      A.sh.rotation.x = lerp(A.sh.rotation.x, lerp(swing, -.55, C), k);
      A.sh.rotation.z = lerp(A.sh.rotation.z, A.s * lerp(lerp(.07 + .02 * breathe * (1 - w), .12, S), .3, C), k);
      A.el.rotation.x = lerp(A.el.rotation.x, lerp(lerp(-.18 - .25 * w, -.55, S), -1.15, C), k);
      A.el.rotation.z = lerp(A.el.rotation.z, -A.s * .9 * C, k);
      if (A === arms[0] && held) {   // right hand holds something
        const mugP = holdPose === 'mug', rodP = holdPose === 'rod';
        A.sh.rotation.x = lerp(A.sh.rotation.x, lerp(mugP ? -.45 - S * .2 : rodP ? -.6 + castK * -1.1 + reelK * Math.sin(t * 14) * .08 : -.05, -1.25, sipK), k);
        A.sh.rotation.z = lerp(A.sh.rotation.z, lerp(mugP ? -.12 : rodP ? -.05 : -.18, .35, sipK), k);
        A.el.rotation.x = lerp(A.el.rotation.x, lerp(mugP ? -1.15 : rodP ? -.55 : -.1, -1.9, sipK), k);
        A.el.rotation.z = lerp(A.el.rotation.z, 0, k);
        grip.rotation.x = -A.sh.rotation.x - A.el.rotation.x - (mugP ? 0 : 0);   // keep the cup upright
      }
    }
    hips.position.y = lerp(.95 - Math.abs(Math.cos(ph)) * .035 * w, .5, S) + breathe * .004;
    hips.rotation.y = Math.sin(ph) * .06 * w;
    spine.rotation.y = -Math.sin(ph) * .1 * w;
    spine.rotation.x = lerp(spine.rotation.x, lerp(.04 * w, .16, S), k);
    chest.scale.set(1 + breathe * .012, 1, 1 + breathe * .018);
    // the head looks around now and then when you're still
    head.rotation.y = lerp(head.rotation.y, (1 - w) * Math.sin(t * .23) * .5 * (1 - S * .6), Math.min(1, dt * 2));
    head.rotation.x = lerp(head.rotation.x, (1 - w) * Math.sin(t * .17) * .08 - S * .1 - sipK * .25, Math.min(1, dt * 4));
    return Math.sin(ph); // footstep phase
  }
  function hold(obj, pose = 'mug') { if (held) grip.remove(held); held = obj; holdPose = pose; if (obj) { obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); grip.add(obj); } }
  function sip() { sipT = 2.4; }
  function rodPose(cast, reel) { castK = cast; reelK = reel; }
  function setCarry(n) { carryN = n; bsticks.forEach((b, i) => { b.visible = i < n; }); }
  return { setCarry, hold, sip, rodPose, get sipping() { return sipT > 0; }, grip, root, hips, spine, chest, head, arms, legs, update };
}
