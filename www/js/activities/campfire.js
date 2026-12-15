// The home campfire: sticks you bring go in the ring as a little teepee, then you light it.
// Each stick burns about a minute and a half; the flames shrink as the wood runs low, then the coals glow and fade.
import * as THREE from 'three';

export function createCampfire({ parent, at, dotTex }) {
  const g = new THREE.Group(); g.position.set(at[0], at[1], at[2]); parent.add(g);
  const MAXW = 6, PER = 90;
  const st = { wood: 0, lit: false, fuel: 0, coals: 0, k: 0 };

  // teepee of sticks, one per stick in the ring
  const bark = new THREE.MeshStandardMaterial({ color: 0x6a4b33, roughness: .95 }), burnt = new THREE.Color(0x1d1612), barkC = new THREE.Color(0x6a4b33);
  const sticks = [];
  for (let i = 0; i < MAXW; i++) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, .78, 6), bark);
    const a = i / MAXW * Math.PI * 2 + (i % 2) * .3;
    m.position.set(Math.cos(a) * .17, .3, Math.sin(a) * .17); m.rotation.set(0, -a, 0); m.rotateZ(.42); m.castShadow = true; m.visible = false; g.add(m); sticks.push(m);
  }
  // flames: nested open cones with additive glow
  const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [];
  [[.3, .85, 0xff5a10, .8], [.22, .7, 0xff9a2a, .85], [.13, .5, 0xffe07a, .9]].forEach(([r, h, c, o], i) => {
    for (let k = 0; k < 3; k++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(r * (1 - k * .2), h, 7, 1, true), fm(c, o));
      f.userData = { h, ph: i * 3 + k * 1.7, o }; f.position.set(Math.cos(k * 2.1) * .07, h / 2 + .1, Math.sin(k * 2.1) * .07); f.visible = false; g.add(f); flames.push(f);
    }
  });
  // coal bed that glows while burning and after
  const coalM = new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const coal = new THREE.Mesh(new THREE.CircleGeometry(.36, 18), coalM); coal.rotation.x = -Math.PI / 2; coal.position.y = .04; g.add(coal);
  const light = new THREE.PointLight(0xff8a3a, 0, 22, 2); light.position.set(0, .8, 0); g.add(light);
  // embers and smoke
  const EN = 40, ePos = new Float32Array(EN * 3), eVel = new Float32Array(EN * 3), eLife = new Float32Array(EN);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  const eMat = new THREE.PointsMaterial({ map: dotTex, color: 0xffa040, size: .13, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const embers = new THREE.Points(eg, eMat); embers.frustumCulled = false; embers.visible = false; g.add(embers);
  const SN = 20, sPos = new Float32Array(SN * 3), sLife = new Float32Array(SN).map(() => Math.random() * 6);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({ map: dotTex, color: 0x9a9690, size: 2, transparent: true, opacity: 0, depthWrite: false });
  const smoke = new THREE.Points(sg, sMat); smoke.frustumCulled = false; smoke.visible = false; g.add(smoke);

  const showSticks = () => sticks.forEach((m, i) => { m.visible = i < st.wood; });
  return {
    st, group: g, light,
    get room() { return MAXW - st.wood; },
    addWood(n) {
      const add = Math.min(n, MAXW - st.wood); if (add <= 0) return 0;
      st.wood += add; if (st.lit) st.fuel += add * PER; showSticks();
      return add;
    },
    // the night passes: whatever was burning is down to embers by morning
    sleep() { if (st.lit || st.wood) { st.lit = false; st.fuel = 0; st.wood = 0; st.coals = 1; showSticks(); } },
    light() { if (st.lit || st.wood <= 0) return false; st.lit = true; st.fuel = st.wood * PER; st.ignite = 0; return true; },
    // returns how strong the fire is (0..1)
    update(dt, t, night, rain) {
      if (st.lit) {
        st.ignite = Math.min(1, (st.ignite || 0) + dt / 4);                 // catches slowly
        st.fuel -= dt * (1 + rain * .6);
        const left = Math.max(0, Math.ceil(st.fuel / PER)); if (left < st.wood) { st.wood = left; showSticks(); }
        if (st.fuel <= 0) { st.lit = false; st.fuel = 0; st.wood = 0; st.coals = 1; showSticks(); }
      } else st.coals = Math.max(0, st.coals - dt / 40);
      const strength = st.lit ? st.ignite * Math.min(1, .35 + st.fuel / 200) * (1 - rain * .35) : 0;
      st.k += (strength - st.k) * Math.min(1, dt * 1.5);
      const k = st.k, on = k > .02;
      for (const f of flames) {
        f.visible = on; if (!on) continue; const u = f.userData;
        f.scale.set((1 + .15 * Math.sin(t * 11 + u.ph)) * (.5 + k * .5), (1 + .35 * Math.sin(t * 13.7 + u.ph) + .15 * Math.sin(t * 29 + u.ph)) * k, 1 + 0 * k);
        f.position.y = u.h * f.scale.y / 2 + .1; f.rotation.y = t * .8 + u.ph; f.material.opacity = u.o * Math.min(1, k * 1.6);
      }
      // sticks blacken as they burn
      const ch = st.lit ? Math.min(1, st.ignite * .6 + .2) : 0; bark.color.copy(barkC).lerp(burnt, ch);
      const glow = Math.max(k, st.coals * .35);
      coalM.opacity = glow * (.55 + .15 * Math.sin(t * 2.3)); coal.visible = glow > .01;
      light.intensity = (5 + 2 * Math.sin(t * 9.3) + 1.2 * Math.sin(t * 23.1)) * (.35 + night * 1.4) * k + st.coals * .6 * (.3 + night);
      embers.visible = on;
      if (on) {
        for (let i = 0; i < EN; i++) {
          const j = i * 3; eLife[i] -= dt;
          if (eLife[i] <= 0) { ePos[j] = (Math.random() - .5) * .25; ePos[j + 1] = .25; ePos[j + 2] = (Math.random() - .5) * .25; eVel[j] = (Math.random() - .5) * .3; eVel[j + 1] = .7 + Math.random() * 1.1 * k; eVel[j + 2] = (Math.random() - .5) * .3; eLife[i] = .8 + Math.random() * 1.6 * k; }
          ePos[j] += (eVel[j] + Math.sin(t * 3 + i) * .2) * dt; ePos[j + 1] += eVel[j + 1] * dt; ePos[j + 2] += eVel[j + 2] * dt;
        }
        eg.attributes.position.needsUpdate = true;
      }
      const sm = Math.max(k * .9, st.coals * .5);
      smoke.visible = sm > .02; sMat.opacity = .2 * sm;
      if (smoke.visible) {
        for (let i = 0; i < SN; i++) { const j = i * 3; sLife[i] += dt; if (sLife[i] > 6) sLife[i] = 0; const u = sLife[i];
          sPos[j] = Math.sin(i * 7.1 + u * .6) * .3 + u * .25; sPos[j + 1] = 1 + u * .85; sPos[j + 2] = Math.cos(i * 3.3 + u * .5) * .3; }
        sg.attributes.position.needsUpdate = true;
      }
      return k;
    },
  };
}
