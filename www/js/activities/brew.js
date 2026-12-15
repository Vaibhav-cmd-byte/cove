// Chai and coffee: take the kettle from beside the crate, fill it at the lake, set it on the grate over a lit fire,
// wait for it to sing, then pour a cup of chai or coffee and sip it by the fire.
import * as THREE from 'three';

const M = (c, r = .5, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o });
function makeKettle() {
  const g = new THREE.Group(), metal = M(0x2f3a3f, .35, { metalness: .7 }), brass = M(0xb08a4a, .35, { metalness: .8 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.1, .125, .15, 16), metal); body.position.y = .075; g.add(body);
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal); shoulder.position.y = .15; shoulder.scale.y = .45; g.add(shoulder);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.022, 8, 6), brass); knob.position.y = .2; g.add(knob);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(.014, .028, .16, 8), metal); spout.position.set(0, .13, .13); spout.rotation.x = .9; g.add(spout);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.085, .011, 6, 16, Math.PI), brass); handle.position.y = .19; g.add(handle);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function makeMug(col = 0x3d6b73) {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.045, .04, .1, 14, 1, true), M(col, .45, { side: THREE.DoubleSide })); cup.position.y = .05; g.add(cup);
  const base = new THREE.Mesh(new THREE.CircleGeometry(.04, 14), M(col, .45)); base.rotation.x = -Math.PI / 2; base.position.y = .002; g.add(base);
  const hd = new THREE.Mesh(new THREE.TorusGeometry(.026, .007, 6, 12), M(col, .45)); hd.position.set(.05, .05, 0); hd.rotation.y = 0; g.add(hd);
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(.041, 14), new THREE.MeshStandardMaterial({ color: 0xc8925a, roughness: .25 })); liquid.rotation.x = -Math.PI / 2; liquid.position.y = .085; g.add(liquid);
  g.userData.liquid = liquid; g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function createBrew({ scene, H, camp, avatar, dotTex, snd, toast, onPour }) {
  const [fx, fy, fz] = camp.fire, [cx, cy, cz] = camp.crate;
  // grate over the fire ring
  const grate = new THREE.Group(); grate.position.set(fx, fy, fz); scene.add(grate);
  const iron = M(0x26292b, .6, { metalness: .6 });
  for (let i = -2; i <= 2; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .7, 5), iron); b.rotation.z = Math.PI / 2; b.position.set(0, .36, i * .07); grate.add(b); }
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, .32, 5), iron); b.rotation.x = Math.PI / 2; b.position.set(s * .3, .36, 0); grate.add(b);
    for (const z of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .36, 5), iron); l.position.set(s * .3, .18, z * .15); grate.add(l); } }
  // where the kettle rests when not in use: on the ground beside the crate
  const rest = [cx + Math.cos(camp.crateRot) * .5, cz - Math.sin(camp.crateRot) * .5]; rest.push(H(rest[0], rest[1]));
  const kettle = makeKettle(); scene.add(kettle);
  const kHand = makeKettle(); kHand.scale.setScalar(.95); kHand.position.y = -.2; const kHold = new THREE.Group(); kHold.add(kHand);
  const mugHand = makeMug(); const mHold = new THREE.Group(); mugHand.position.set(-.01, -.02, .02); mHold.add(mugHand);
  const fpMug = makeMug(); fpMug.visible = false; fpMug.scale.setScalar(.75); scene.add(fpMug);
  // drawn last and on top, so mist and water never wash over the cup in your hand
  fpMug.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.depthTest = false; o.renderOrder = 999; o.castShadow = false; } });
  const LIQ = { chai: 0xc8925a, coffee: 0x3b2416 };

  const st = { kettle: 'rest', water: 0, heat: 0, sung: false, mug: 'crate', drink: null, sips: 0 };
  const placeKettle = () => {
    if (st.kettle === 'rest') { kettle.visible = true; kettle.position.set(rest[0], rest[2], rest[1]); kettle.rotation.y = camp.crateRot; }
    else if (st.kettle === 'fire') { kettle.visible = true; const a = camp.seat.hd + Math.PI / 2; kettle.position.set(fx + Math.sin(a) * .2, fy + .37, fz + Math.cos(a) * .2); kettle.rotation.y = camp.seat.hd + 1.2; }
    else kettle.visible = false;
  };
  placeKettle();

  // steam: one small emitter, used by the kettle or the mug
  const SN = 26, sPos = new Float32Array(SN * 3), sLife = new Float32Array(SN).map(() => Math.random() * 2.5), sOff = new Float32Array(SN * 2).map(() => Math.random() - .5);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({ map: dotTex, color: 0xf2f2ee, size: .22, transparent: true, opacity: 0, depthWrite: false });
  const steam = new THREE.Points(sg, sMat); steam.frustumCulled = false; scene.add(steam);
  const MN = 12, mPos = new Float32Array(MN * 3), mLife = new Float32Array(MN).map(() => Math.random() * 1.6);
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  const mugSteam = new THREE.Points(mg, new THREE.PointsMaterial({ map: dotTex, color: 0xf2f2ee, size: .07, transparent: true, opacity: .2, depthWrite: false })); mugSteam.frustumCulled = false; scene.add(mugSteam);
  let fpSip = 0;

  const holding = () => st.kettle === 'hand' ? 'kettle' : st.mug === 'hand' ? 'mug' : null;
  const sync = () => {
    avatar.hold(st.kettle === 'hand' ? kHold : st.mug === 'hand' ? mHold : null, st.kettle === 'hand' ? 'kettle' : 'mug');
    camp.mug.visible = st.mug === 'crate'; placeKettle();
    const liq = st.drink ? LIQ[st.drink] : 0;
    for (const m of [mugHand, fpMug]) { m.userData.liquid.visible = st.sips > 0; if (liq) m.userData.liquid.material.color.setHex(liq); m.userData.liquid.position.y = .03 + .055 * Math.min(1, st.sips / 5); }
  };
  sync();
  let simmerT = 0;
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

  // the choice pills (chai or coffee)
  function choose(opts) {
    let el = document.getElementById('choice'); el.innerHTML = '';
    for (const o of opts) { const b = document.createElement('button'); b.type = 'button'; b.textContent = o.label; b.onclick = e => { e.stopPropagation(); el.hidden = true; o.run(); }; el.appendChild(b); }
    el.hidden = false; clearTimeout(choose.t); choose.t = setTimeout(() => { el.hidden = true; }, 9000);
  }
  function pour(kind) {
    st.drink = kind; st.sips = 5; st.mug = 'hand'; st.water = Math.max(0, st.water - 1); onPour && onPour(kind);
    snd().pour && snd().pour(); sync();
    toast(kind === 'chai' ? 'masala chai, ginger and cardamom. sip it slow' : 'black coffee, strong and hot. sip it slow');
  }

  return {
    st, holding, fpMug,
    get kettleBusy() { return st.kettle === 'hand'; },
    sip() {
      if (st.mug !== 'hand' || st.sips <= 0 || avatar.sipping) return;
      avatar.sip(); st.sips--; fpSip = 2.4; setTimeout(() => { snd().sip && snd().sip(); sync(); if (st.sips === 0) toast('the cup is empty. that was good'); }, 700);
    },
    // things to do around camp; `near` tells if you're at the water's edge
    acts({ nearWater, fireK, busyHands }) {
      return [
        { id: 'kTake', pri: 3.5, x: rest[0], z: rest[1], r: 1.6, label: 'pick up kettle', on: () => st.kettle === 'rest' && !holding() && !busyHands(),
          run: () => { st.kettle = 'hand'; snd().pick && snd().pick(); sync(); if (!st.water) toast('fill it at the water\'s edge'); } },
        { id: 'kDown', pri: 3, x: rest[0], z: rest[1], r: 1.6, label: 'put kettle down', on: () => st.kettle === 'hand',
          run: () => { st.kettle = 'rest'; st.heat = 0; snd().pick && snd().pick(); sync(); } },
        { id: 'kFill', pri: 5, get x() { return nearWater.x; }, get z() { return nearWater.z; }, r: 99, label: 'fill kettle', on: () => st.kettle === 'hand' && st.water < 3 && nearWater.ok,
          run: () => { st.water = 3; st.heat = 0; st.sung = false; snd().fill && snd().fill(); toast('full. now to the fire'); } },
        { id: 'kFire', pri: 5, x: fx, z: fz, r: 2.1, label: 'kettle on the fire', on: () => st.kettle === 'hand' && st.water > 0,
          run: () => { st.kettle = 'fire'; snd().pick && snd().pick(); sync(); toast(fireK() > .2 ? 'now wait for it to sing' : 'light the fire under it'); } },
        { id: 'kPour', pri: 5, x: fx, z: fz, r: 2.1, label: 'pour a cup', on: () => st.kettle === 'fire' && st.heat >= 1 && st.water > 0 && (st.mug === 'crate' || (st.mug === 'hand' && st.sips === 0)) && !busyHands(),
          run: () => choose([{ label: 'chai', run: () => pour('chai') }, { label: 'coffee', run: () => pour('coffee') }]) },
        { id: 'kBack', pri: 2, x: fx, z: fz, r: 2.1, label: 'take the kettle off', on: () => st.kettle === 'fire' && !holding() && !busyHands() && !(st.heat >= 1 && st.water > 0),
          run: () => { st.kettle = 'hand'; snd().pick && snd().pick(); sync(); } },
        { id: 'mDown', pri: 3, x: cx, z: cz, r: 1.6, label: 'put the mug down', on: () => st.mug === 'hand',
          run: () => { st.mug = 'crate'; st.sips = 0; snd().pick && snd().pick(); sync(); } },
      ];
    },
    update(dt, t, fireK, camera, fpOn) {
      // heat the kettle over the fire
      if (st.kettle === 'fire' && st.water > 0) st.heat = Math.min(1.2, st.heat + dt * (fireK > .15 ? fireK / 28 : -1 / 120));
      else st.heat = Math.max(0, st.heat - dt / 90);
      if (st.heat >= 1 && !st.sung && st.kettle === 'fire') { st.sung = true; snd().kettle && snd().kettle(); toast('the kettle is singing. pour a cup'); }
      if (st.heat < .9) st.sung = false;
      const boil = st.kettle === 'fire' && st.water > 0 ? Math.max(0, (st.heat - .4) / .6) : 0;
      if (boil > 0) { simmerT -= dt; if (simmerT < 0) { simmerT = .5 + Math.random() * .8 * (1.2 - boil); snd().simmer && snd().simmer(boil, kettle.position.distanceTo(camera.position)); } }
      // steam from the spout
      sMat.opacity = Math.min(.5, boil * .5);
      steam.visible = boil > .02;
      if (steam.visible) {
        const a = kettle.rotation.y, bx = kettle.position.x + Math.sin(a) * .2, bz = kettle.position.z + Math.cos(a) * .2, by = kettle.position.y + .2;
        for (let i = 0; i < SN; i++) { const j = i * 3; sLife[i] += dt; if (sLife[i] > 2.5) sLife[i] = 0; const u = sLife[i];
          sPos[j] = bx + sOff[i * 2] * .1 * u + Math.sin(t * 2 + i) * .03 * u + u * .08; sPos[j + 1] = by + u * .45; sPos[j + 2] = bz + sOff[i * 2 + 1] * .1 * u; }
        sg.attributes.position.needsUpdate = true;
      }
      // the mug in first person: low on the right, lifted to your lips for a sip
      const showFp = st.mug === 'hand' && fpOn;
      mHold.visible = !showFp; fpMug.visible = showFp;
      if (showFp) {
        fpSip = Math.max(0, fpSip - dt); const sk = fpSip > 0 ? Math.sin(Math.min(1, (2.4 - fpSip) / 2.4) * Math.PI) ** .6 : 0;
        _v.set(.17 - sk * .16, -.19 + sk * .13 + Math.sin(t * 1.3) * .004, -.42 + sk * .18).applyQuaternion(camera.quaternion).add(camera.position);
        fpMug.position.copy(_v);
        _e.setFromQuaternion(camera.quaternion, 'YXZ'); fpMug.rotation.set(-sk * .7, _e.y + 2.6, 0, 'YXZ');
      }
      // a thin curl of steam off a hot mug
      const mugHot = st.mug === 'hand' && st.sips > 0;
      mugSteam.visible = mugHot; mugSteam.material.opacity = mugHot ? .18 : 0;
      if (mugHot) {
        (showFp ? fpMug : mugHand).getWorldPosition(_v);
        for (let i = 0; i < MN; i++) { const j = i * 3; mLife[i] += dt; if (mLife[i] > 1.6) mLife[i] = 0; const u = mLife[i];
          mPos[j] = _v.x + Math.sin(t * 2.3 + i * 1.7) * .02 * u; mPos[j + 1] = _v.y + .09 + u * .22; mPos[j + 2] = _v.z + Math.cos(t * 1.9 + i * 2.3) * .02 * u; }
        mg.attributes.position.needsUpdate = true;
      }
    },
  };
}
