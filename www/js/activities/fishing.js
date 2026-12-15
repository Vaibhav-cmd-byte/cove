// Fishing: cast a float, wait, watch it nibble, then reel when it goes under. Works on foot (rod in your hand,
// from the jetty or any shore) and from the stopped boat (the angler's rod). Keep the fish for the fire, or let it go.
import * as THREE from 'three';

// what bites when: [species, weight range kg, colours, how likely by time of day]
export const CATCH = [
  { sp: 'rohu', kg: [.6, 2.8], body: 0xb9c3c6, fin: 0xc0504a, when: { sunrise: 3, day: 4, golden: 3, dusk: 2, night: 1 } },
  { sp: 'catla', kg: [1, 4.5], body: 0x8e9a8a, fin: 0x6a7462, when: { sunrise: 2, day: 3, golden: 3, dusk: 2, night: 1 } },
  { sp: 'golden mahseer', kg: [1.5, 6], body: 0xd8a640, fin: 0xb0602e, when: { sunrise: 2, day: .3, golden: 1.4, dusk: 2, night: .2 } },
  { sp: 'glowing mahseer', kg: [1, 3.5], body: 0x9fe8ff, fin: 0x5fc8ff, glow: true, when: { sunrise: 0, day: 0, golden: 0, dusk: .2, night: 1.2 } },
];
export function makeFish(c) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: c.body, roughness: .35, metalness: .25, emissive: c.glow ? c.body : 0, emissiveIntensity: c.glow ? .8 : 0 });
  const fm = new THREE.MeshStandardMaterial({ color: c.fin, roughness: .5, side: THREE.DoubleSide, emissive: c.glow ? c.fin : 0, emissiveIntensity: c.glow ? .6 : 0 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(.5, 16, 10), m); body.scale.set(.18, .26, .7); g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(.12, .2, 4), fm); tail.rotation.x = -Math.PI / 2; tail.scale.set(.25, 1, 1); tail.position.z = -.42; g.add(tail);
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(.05, .14, 3), fm); dorsal.position.set(0, .13, .02); dorsal.scale.z = 2; g.add(dorsal);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.018, 6, 4), new THREE.MeshBasicMaterial({ color: 0x111111 })); e.position.set(s * .07, .04, .26); g.add(e); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.userData = { mats: [m, fm], c };
  return g;
}

export function createFishing({ scene, H, snd, toast, ripple, getMood, onLanded }) {
  const LN = 18;
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: LN }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xf4efe6, transparent: true, opacity: .6 }));
  line.frustumCulled = false; line.visible = false; scene.add(line);
  const bob = new THREE.Group(); scene.add(bob); bob.visible = false;
  const bt = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe4572e, roughness: .4 })); bt.scale.y = .8; bob.add(bt);
  const bw = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: .4 })); bob.add(bw);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .12, 5), new THREE.MeshStandardMaterial({ color: 0x222222 })); stem.position.y = .09; bob.add(stem);

  const st = { state: 'idle', t: 0, wait: 0, nibbles: 0, nextNib: 0, dip: 0, onBoat: false, fish: null, catchC: null, kg: 0, tension: 0 };
  let tipFn = null, target = new THREE.Vector3(), from = new THREE.Vector3(), landed = null;
  const tip = new THREE.Vector3(), end = new THREE.Vector3(), _v = new THREE.Vector3();

  function pick() {
    const m = getMood(); let tot = 0; for (const c of CATCH) tot += c.when[m] || 0;
    let r = Math.random() * tot; for (const c of CATCH) { r -= c.when[m] || 0; if (r <= 0) return c; } return CATCH[0];
  }
  const goldenHour = () => ['sunrise', 'golden', 'dusk'].includes(getMood());
  function newWait() { st.wait = (5 + Math.random() * 14) * (goldenHour() ? .6 : 1); st.nibbles = Math.floor(Math.random() * 3); st.nextNib = st.wait * (.3 + Math.random() * .4); st.t = 0; }
  function clearFish() { if (landed) { scene.remove(landed); landed = null; } }

  const api = {
    st,
    get active() { return st.state !== 'idle'; },
    // label for the round button, or null
    get label() {
      return { cast: 'casting…', wait: 'reel in', bite: 'reel!', reel: 'reeling…', caught: null }[st.state] ?? null;
    },
    start(opts) {
      if (st.state !== 'idle') return;
      tipFn = opts.tip; st.onBoat = !!opts.onBoat; target.copy(opts.target); target.y = 0;
      tipFn(from); st.state = 'cast'; st.t = 0; line.visible = bob.visible = true; clearFish();
      snd().cast && snd().cast();
    },
    stop(quiet) {
      if (st.state === 'idle') return; st.state = 'idle'; line.visible = bob.visible = false; clearFish();
      if (!quiet) snd().pick && snd().pick();
    },
    tap() {
      if (st.state === 'bite') { st.state = 'reel'; st.t = 0; st.catchC = pick(); st.kg = +(st.catchC.kg[0] + Math.random() ** 1.6 * (st.catchC.kg[1] - st.catchC.kg[0])).toFixed(1); snd().reel && snd().reel(); return; }
      if (st.state === 'wait') api.stop();
    },
    // after the catch: keep it or let it go
    keep(yes) {
      if (st.state !== 'caught') return;
      const c = st.catchC, kg = st.kg; api.stop(true);
      if (!yes) { snd().splash && snd().splash(.5); ripple(end.x, end.z, .5, 2.5); toast('back it goes. it flicks away into the green'); }
      onLanded(c, kg, yes);
    },
    update(dt, t) {
      if (st.state === 'idle') return 0;
      tipFn(tip); st.t += dt;
      let sag = .5, dip = 0;
      if (st.state === 'cast') {
        const u = Math.min(1, st.t / 1.1); end.lerpVectors(from, target, u); end.y = from.y * (1 - u) + Math.sin(u * Math.PI) * 2.2 * (1 - u * .3);
        sag = .1;
        if (u >= 1) { st.state = 'wait'; newWait(); ripple(target.x, target.z, .35, 2.2); snd().plop && snd().plop(); }
      } else if (st.state === 'wait') {
        end.copy(target);
        if (st.nibbles > 0 && st.t > st.nextNib) { st.nibbles--; st.nib = .35; st.nextNib = st.t + 1 + Math.random() * 2.5; ripple(target.x, target.z, .12, 1.2); }
        if (st.nib > 0) { st.nib -= dt; dip = Math.sin((.35 - st.nib) / .35 * Math.PI) * .035; }
        if (st.t > st.wait) { st.state = 'bite'; st.t = 0; ripple(target.x, target.z, .5, 2.6); snd().plop && snd().plop(); snd().bite && snd().bite(); }
      } else if (st.state === 'bite') {
        end.copy(target); dip = .12 + Math.sin(t * 22) * .02; sag = .15;
        target.x += Math.sin(t * 3) * dt * .3;
        if (st.t > 1.9) { st.state = 'wait'; newWait(); toast('it slipped off the hook. it\'ll come back'); }
      } else if (st.state === 'reel') {
        const u = Math.min(1, st.t / 3.2);
        end.lerpVectors(target, _v.set(tip.x, 0, tip.z), u * .82); end.x += Math.sin(t * 9) * .25 * (1 - u); end.z += Math.cos(t * 7) * .2 * (1 - u);
        dip = .1 * (1 - u); sag = .02;
        if (Math.random() < dt * 3) ripple(end.x, end.z, .35, 1.6);
        if (u >= 1) {
          st.state = 'caught'; st.t = 0; snd().splash && snd().splash(.6); ripple(end.x, end.z, .6, 2.4);
          landed = makeFish(st.catchC); landed.scale.setScalar(.6 + st.kg * .12); scene.add(landed);
          onLanded(st.catchC, st.kg, null);   // ask: keep or let go
        }
      } else if (st.state === 'caught') {
        // the fish dangles below the rod tip, wriggling
        end.set(tip.x, tip.y - 1.1, tip.z); sag = 0;
        landed.position.set(end.x, end.y - .25, end.z); landed.rotation.set(Math.PI / 2 + Math.sin(t * 9) * .3, t * .8, Math.sin(t * 13) * .25);
      }
      st.dip = dip;
      if (st.state !== 'caught' && st.state !== 'cast') end.y = Math.sin(t * 1.4) * .02 - dip;
      bob.position.copy(end); bob.visible = st.state !== 'caught';
      bob.rotation.z = dip * 2;
      const p = line.geometry.attributes.position, L = Math.hypot(end.x - tip.x, end.z - tip.z);
      for (let i = 0; i < LN; i++) { const u = i / (LN - 1); p.setXYZ(i, tip.x + (end.x - tip.x) * u, tip.y + (end.y - tip.y) * u - Math.sin(u * Math.PI) * sag * Math.min(1, L / 8), tip.z + (end.z - tip.z) * u); }
      p.needsUpdate = true;
      return dip;
    },
  };
  return api;
}
