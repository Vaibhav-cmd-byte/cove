// Sitting mode: you sit down (on the log at home camp), the world slows down. First person by default,
// drag to look around, "let time pass" eases the sky to the next part of the day, "stand up" gets you back on your feet.
import * as THREE from 'three';

export function createSitting(ctx) {
  const { camera, avatar, contextButton, onStand, onPassTime, isFp, H } = ctx;
  let seat = null, yaw = 0, pitch = 0, look = 0, fpView = true, tIn = 0;
  const eu = new THREE.Euler(0, 0, 0, 'YXZ'), from = new THREE.Vector3(), to = new THREE.Vector3(), target = new THREE.Vector3(), camL = new THREE.Vector3();
  const btn = () => { const b = document.getElementById('view'); if (b) b.textContent = fpView ? 'see yourself' : 'first person'; };
  return {
    enter(_, o) {
      seat = o.seat; yaw = 0; pitch = -.16; tIn = 0; fpView = isFp();
      avatar.root.visible = true; avatar.root.position.set(seat.x, seat.y - .43, seat.z); avatar.root.rotation.y = seat.hd;
      avatar.head.visible = !fpView; from.copy(camera.position);
      camera.fov = fpView ? 66 : 50; camera.near = fpView ? .08 : .3; camera.updateProjectionMatrix();
      document.body.classList.add('walk', 'sit'); btn();
      contextButton.offer('stand', 'stand up', () => onStand(), 2);
    },
    exit() { contextButton.withdraw('stand'); document.body.classList.remove('sit'); avatar.head.visible = true; },
    get fp() { return fpView; }, get seat() { return seat; }, syncBtn: () => btn(), passTime: () => onPassTime(),
    toggleView() { fpView = !fpView; avatar.head.visible = !fpView; camera.fov = fpView ? 66 : 50; camera.near = fpView ? .08 : .3; camera.updateProjectionMatrix(); btn(); },
    lookBy(dx, dy) { yaw = Math.max(-1.7, Math.min(1.7, yaw - dx * .004)); pitch = Math.max(-.7, Math.min(.9, pitch - dy * .0035)); look = 0; },
    update(dt, t) {
      avatar.update(dt, t, 0, 1);
      look += dt; tIn += dt;
      if (look > 6) { yaw *= Math.exp(-dt * .25); pitch += (-.16 - pitch) * (1 - Math.exp(-dt * .25)); }   // drift back to the view
      const hd = seat.hd, breathe = Math.sin(t * 1.5) * .006;
      if (fpView) {
        to.set(seat.x + Math.sin(hd) * .1, seat.y + 1.06 + breathe, seat.z + Math.cos(hd) * .1);
        const k = Math.min(1, tIn / 1.2); camera.position.lerpVectors(from, to, k * k * (3 - 2 * k));
        eu.set(pitch + Math.sin(t * .4) * .004, hd + yaw + Math.PI, 0); camera.quaternion.setFromEuler(eu);
      } else {
        // a slow, low shot from behind and to the side: you, the fire, the water
        const a = hd + Math.PI + .95 + yaw * .5;
        target.set(seat.x + Math.sin(a) * 3.4, seat.y + 1.9 + pitch * 1.2, seat.z + Math.cos(a) * 3.4);
        target.y = Math.max(target.y, H(target.x, target.z) + .4);
        camera.position.lerp(target, 1 - Math.exp(-dt * 2));
        camL.set(seat.x + Math.sin(hd) * 2.4, seat.y + .3, seat.z + Math.cos(hd) * 2.4); camera.lookAt(camL);
      }
    },
  };
}
