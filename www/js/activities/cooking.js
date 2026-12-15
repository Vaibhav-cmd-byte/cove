// Cooking: lay a fish you kept on the grate over a lit fire, turn it once, take it off when it's golden,
// and eat it slowly on the log. Leave it too long and it chars; take it off early and it's still raw inside.
import * as THREE from 'three';
import { save } from '../core/save.js';
import { makeFish, CATCH } from './fishing.js';

export function createCooking({ scene, camp, avatar, snd, toast, fireK, handsFree, onMoment }) {
  const [fx, fy, fz] = camp.fire;
  const basket = save.get('basket', []);          // kept fish: [{sp, kg}]
  const keepBasket = () => save.set('basket', basket);
  const st = { fish: null, c: null, kg: 0, prog: 0, turned: false, hinted: false, plate: false, bites: 0, done: 0 };
  const cooked = new THREE.Color(0x9a5a26), charred = new THREE.Color(0x2a1a12);
  // the fish on the grate, on the side away from the kettle
  const a = camp.seat.hd - Math.PI / 2, gx = fx + Math.sin(a) * .2, gz = fz + Math.cos(a) * .2;
  let onGrate = null;
  // a plate (a big leaf on a tin plate) for eating
  const plateG = new THREE.Group();
  const tin = new THREE.Mesh(new THREE.CylinderGeometry(.16, .13, .02, 20), new THREE.MeshStandardMaterial({ color: 0xa9b0b4, roughness: .35, metalness: .7 })); plateG.add(tin);
  const leaf = new THREE.Mesh(new THREE.CircleGeometry(.14, 14), new THREE.MeshStandardMaterial({ color: 0x3f6b2e, roughness: .6, side: THREE.DoubleSide })); leaf.rotation.x = -Math.PI / 2; leaf.position.y = .012; leaf.scale.set(1, 1.4, 1); plateG.add(leaf);
  let onPlate = null;
  const plateHold = new THREE.Group(); plateG.position.set(0, -.02, .12); plateHold.add(plateG);

  const colorize = (g, k, burn) => { const [m] = g.userData.mats; m.color.setHex(g.userData.c.body).lerp(cooked, Math.min(1, k)).lerp(charred, Math.max(0, Math.min(.8, burn))); };
  let sizzleT = 0;
  function doneness() { if (st.done < .85) return 'raw'; if (st.done > 1.55) return 'charred'; return st.turned ? 'perfect' : 'onesided'; }

  const api = {
    st, basket,
    get holding() { return st.plate; },
    addToBasket(c, kg) { basket.push({ sp: c.sp, kg }); keepBasket(); },
    acts() {
      return [
        { id: 'cook', pri: 4.5, x: fx, z: fz, r: 2.2, label: () => 'cook the ' + basket[basket.length - 1].sp,
          on: () => basket.length > 0 && !st.fish && !st.plate && fireK() > .1 && handsFree(),
          run: () => {
            const f = basket.pop(); keepBasket(); st.c = CATCH.find(c => c.sp === f.sp) || CATCH[0]; st.kg = f.kg; st.prog = 0; st.turned = false; st.hinted = false;
            onGrate = makeFish(st.c); onGrate.scale.setScalar(.55 + f.kg * .08); onGrate.position.set(gx, fy + .4, gz); onGrate.rotation.set(0, camp.seat.hd, Math.PI / 2); scene.add(onGrate);
            st.fish = true; snd().sizzle && snd().sizzle(1, 2); toast('on the grate. turn it once, about halfway');
          } },
        { id: 'turn', pri: 6, x: fx, z: fz, r: 2.2, label: 'turn the fish', on: () => st.fish && !st.turned && st.prog > .3,
          run: () => { st.turned = true; st.flip = 1; snd().sizzle && snd().sizzle(1.4, 2); } },
        { id: 'off', pri: 6.5, x: fx, z: fz, r: 2.2, label: 'take it off the fire', on: () => st.fish && st.prog > .55 && handsFree(),
          run: () => {
            st.done = st.prog; scene.remove(onGrate); onPlate = onGrate; onGrate = null; st.fish = false;
            onPlate.position.set(0, .05, 0); onPlate.rotation.set(0, 0, Math.PI / 2); onPlate.scale.multiplyScalar(.5); plateG.add(onPlate);
            st.plate = true; st.bites = 5; avatar.hold(plateHold, 'mug'); snd().pick && snd().pick();
            toast({ raw: 'a little early. it\'s still pink in the middle', charred: 'a bit too long. smoky and crisp', onesided: 'golden on one side, pale on the other', perfect: 'golden and flaky. perfect' }[doneness()]);
          } },
      ];
    },
    eat() {
      if (!st.plate || st.bites <= 0 || avatar.sipping) return;
      avatar.sip(); st.bites--;
      setTimeout(() => {
        snd().sip && snd().sip(); if (onPlate) onPlate.scale.multiplyScalar(.8);
        if (st.bites === 0) {
          plateG.remove(onPlate); onPlate = null; st.plate = false; avatar.hold(null);
          toast({ raw: 'you ate it anyway. tomorrow, a little longer', charred: 'charred, but warm. you ate every bit', onesided: 'warm and filling', perfect: 'that was a good meal' }[doneness()]);
          onMoment && onMoment('meal', 'first meal by the fire: ' + st.c.sp);
        }
      }, 700);
    },
    update(dt, t, camPos) {
      if (st.fish && onGrate) {
        const k = fireK();
        st.prog += dt * (k > .1 ? k / 34 : 0);
        const side = st.turned ? st.prog * .5 : st.prog; colorize(onGrate, Math.min(1, side * 1.1), (st.prog - 1.4) * 1.5);
        if (st.flip > 0) { st.flip = Math.max(0, st.flip - dt * 2); onGrate.position.y = fy + .4 + Math.sin(st.flip * Math.PI) * .18; onGrate.rotation.z = Math.PI / 2 + (1 - st.flip) * Math.PI; }
        if (!st.turned && st.prog > .75 && !st.hinted) { st.hinted = true; toast('it smells like it wants turning'); }
        if (st.prog > 1 && !st.ready) { st.ready = true; toast('golden and ready. take it off'); }
        if (st.prog < 1) st.ready = false;
        sizzleT -= dt; if (sizzleT < 0 && k > .1) { sizzleT = .4 + Math.random() * .5; snd().sizzle && snd().sizzle(k, onGrate.position.distanceTo(camPos)); }
      }
    },
  };
  return api;
}
