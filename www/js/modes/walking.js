// Walking mode: on foot around a dock spot. Joystick (or WASD) walks, the right side looks around,
// an over-the-shoulder camera follows softly, and the context button offers "back to the boat".
import * as THREE from 'three';

export function createWalking(ctx) {
  const { scene, camera, avatar, docks, keys, tj, sound, contextButton, onBoard } = ctx;
  const pos = new THREE.Vector3(), vel = new THREE.Vector2(), look = new THREE.Vector3(), camT = new THREE.Vector3(), camL = new THREE.Vector3();
  let faceTo = null, faceT = 0, spot = null, hd = 0, camYaw = 0, camPitch = .18, fpPitch = -.05, lastStep = 0, surf = 'sand', lookIdle = 0, bob = 0, still = 0, cineT = 0, cineShot = 0;
  let run = 0, told = false; try { told = !!localStorage.getItem('cove.runHint'); } catch (e) {}
  let fp = false; try { fp = localStorage.getItem('cove.walkView') === 'fp'; } catch (e) {}
  let leapT = 0;
  const eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const btn = () => { const b = document.getElementById('view'); if (b) b.textContent = fp ? 'shoulder view' : 'first person'; };
  const setFp = on => {
    fp = on; try { localStorage.setItem('cove.walkView', fp ? 'fp' : 'tp'); } catch (e) {}
    avatar.head.visible = !fp; camera.fov = fp ? 70 : 58; camera.near = fp ? .08 : .3; camera.updateProjectionMatrix();
    if (fp) camYaw = hd; else { camT.set(pos.x - Math.sin(camYaw) * 4.3, pos.y + 2.1, pos.z - Math.cos(camYaw) * 4.3); camera.position.copy(camT); camL.set(pos.x, pos.y + 1.45, pos.z); }
    btn();
  };
  const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  return {
    setSpot(s) { for (const a of spot?.acts || []) contextButton.withdraw(a.id); contextButton.withdraw('board'); spot = s; },
    face(a) { faceTo = a; faceT = 1.5; },
    get pos() { return pos; }, get spot() { return spot; }, get hd() { return hd; }, get yaw() { return camYaw; }, get camYaw() { return camYaw; },
    enter(from, opts) {
      spot = opts.spot;
      const at = opts.at || spot.land, g = docks.groundAt(spot, at[0], at[1]);
      pos.set(at[0], g ? g.y : .6, at[1]);
      hd = opts.hd ?? spot.hd; camYaw = hd; camPitch = .18; vel.set(0, 0); faceTo = null;
      avatar.root.visible = true; avatar.root.position.copy(pos); avatar.root.rotation.y = hd;
      fpPitch = -.05; setFp(fp); camera.lookAt(camL);
      document.body.classList.add('walk');
    },
    get fp() { return fp; }, toggleView() { setFp(!fp); }, syncBtn: btn,
    exit(to) { run = 0; leapT = 0; contextButton.withdraw('leap'); if (to !== 'sitting') avatar.root.visible = false; avatar.head.visible = true; for (const a of spot?.acts || []) contextButton.withdraw(a.id); camera.near = .3; camera.updateProjectionMatrix(); contextButton.withdraw('board'); document.body.classList.remove('walk'); },
    // drag on the right side of the screen
    lookBy(dx, dy) { if (fp) { camYaw -= dx * .0045; fpPitch = Math.max(-1.1, Math.min(1, fpPitch - dy * .0035)); } else { camYaw -= dx * .006; camPitch = Math.max(-.25, Math.min(.7, camPitch + dy * .004)); } lookIdle = 0; },
    update(dt, t) {
      // input relative to the camera
      const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), kz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      let ix = Math.max(-1, Math.min(1, kx + tj.x)), iz = Math.max(-1, Math.min(1, kz + tj.y));
      if (ctx.locked && ctx.locked()) { if (Math.hypot(ix, iz) > .5) ctx.onMoveWhileLocked && ctx.onMoveWhileLocked(); ix = iz = 0; }
      if (faceTo != null) { hd += angTo(hd, faceTo) * Math.min(1, dt * 5); if (fp && faceT > 0) camYaw += angTo(camYaw, faceTo) * Math.min(1, dt * 3); faceT -= dt; }
      const mag = Math.min(1, Math.hypot(ix, iz));
      still = mag > .08 || lookIdle < .1 ? 0 : still + dt;   // how long you've left the controls alone
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
      const wx = fx * iz + rx * ix, wz = fz * iz + rz * ix, wl = Math.hypot(wx, wz) || 1;
      // the jetty is for running: push the joystick to its edge (or hold Shift) and you pick up speed over the planks
      const push = Math.hypot(tj.x, tj.y) > .92 || keys.ShiftLeft || keys.ShiftRight, wood = surf === 'wood', track = wood || !!spot.canRun;
      run += ((push && track && mag > .08 ? 1 : 0) - run) * Math.min(1, dt * (push && track ? 1.8 : 4));
      const max = (keys.ShiftLeft || keys.ShiftRight ? 2.4 : 1.4) * (1 - run) + (wood ? 4.2 : 3.6) * run;
      if (wood && !told && ctx.toast) { told = true; try { localStorage.setItem('cove.runHint', 1); } catch (e) {} ctx.toast('push the joystick all the way to run on the jetty'); }
      const tvx = mag > .08 ? wx / wl * max * mag : 0, tvz = mag > .08 ? wz / wl * max * mag : 0;
      const acc = 1 - Math.exp(-dt * 6); vel.x += (tvx - vel.x) * acc; vel.y += (tvz - vel.y) * acc;
      // move, sliding along the edge of where you can stand
      const nx = pos.x + vel.x * dt, nz = pos.z + vel.y * dt;
      let g = docks.groundAt(spot, nx, nz);
      const stuck = !docks.groundAt(spot, pos.x, pos.z);   // started inside a rock or tree: let you walk out
      if (g || (stuck && ctx.H(nx, nz) > .12)) { pos.x = nx; pos.z = nz; if (!g) g = { y: ctx.H(nx, nz), surf: 'grass' }; }
      else if ((g = docks.groundAt(spot, nx, pos.z))) { pos.x = nx; vel.y *= .5; }
      else if ((g = docks.groundAt(spot, pos.x, nz))) { pos.z = nz; vel.x *= .5; }
      else { vel.multiplyScalar(.3); g = docks.groundAt(spot, pos.x, pos.z); }
      if (g) { pos.y += (g.y - pos.y) * Math.min(1, dt * 12); surf = g.surf; }
      const speed = vel.length();
      if (fp) hd += angTo(hd, camYaw) * Math.min(1, dt * 10);
      else if (speed > .15) hd += angTo(hd, Math.atan2(vel.x, vel.y)) * Math.min(1, dt * 7);
      avatar.root.position.copy(pos); avatar.root.rotation.y = hd;
      const stepPh = avatar.update(dt, t, speed);
      if (speed > .3 && Math.sign(stepPh) !== Math.sign(lastStep)) sound.step && sound.step(surf, speed);
      lastStep = stepPh;
      { const f = (fp ? 70 : 58) + run * 7; if (Math.abs(camera.fov - f) > .05) { camera.fov += (f - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); } }   // a little wider as you speed up
      // running out of jetty with deep water ahead: leap
      { let leap = false; if (surf === 'wood' && speed > 1.8 && ctx.canLeap && ctx.canLeap()) { const sx = Math.sin(hd), sz = Math.cos(hd); leap = !docks.groundAt(spot, pos.x + sx * 5, pos.z + sz * 5) && !docks.groundAt(spot, pos.x + sx * 5.6, pos.z + sz * 5.6) && ctx.H(pos.x + sx * 5.6, pos.z + sz * 5.6) < -1.9; }
        if (leap) leapT = .9; else leapT -= dt;
        if (leapT > 0 && ctx.onLeap && leap) contextButton.offer('leap', 'dive in', () => ctx.onLeap(), 5); else if (leapT <= 0) contextButton.withdraw('leap'); }
      // camera: over the shoulder, eases behind you as you walk
      lookIdle += dt;
      if (still > 14 && !(ctx.locked && ctx.locked())) {
        // cinematic: slow shots around you, changing every ten seconds or so; touch anything to come back
        cineT += dt; if (cineT > 10) { cineT = 0; cineShot = (cineShot + 1) % 3; }
        const a = t * .04 + cineShot * 2.1;
        if (cineShot === 0) camT.set(pos.x + Math.sin(a) * 6.5, pos.y + 2.2, pos.z + Math.cos(a) * 6.5);                      // slow orbit
        else if (cineShot === 1) camT.set(pos.x + Math.sin(hd) * 2.6, pos.y + .45, pos.z + Math.cos(hd) * 2.6);              // low, in front of you
        else camT.set(pos.x + Math.sin(hd + 2.4) * 11, pos.y + 4.5, pos.z + Math.cos(hd + 2.4) * 11);                         // wide and high
        const floor = ctx.H(camT.x, camT.z) + .4; if (camT.y < floor) camT.y = floor; if (spot.fit) spot.fit(camT, pos);
        avatar.head.visible = true;
        camera.position.lerp(camT, 1 - Math.exp(-dt * .8)); look.set(pos.x, pos.y + (cineShot === 1 ? 1.5 : 1.1), pos.z); camL.lerp(look, 1 - Math.exp(-dt * 2)); camera.lookAt(camL);
      } else if (fp) {
        avatar.head.visible = false;
        // eyes at head height, a soft bob in step with your feet, a little sway when standing
        const w = Math.min(speed / 1.4, 1); bob += ((Math.abs(stepPh) * .045 - .02) * w - bob) * Math.min(1, dt * 12);
        const sway = Math.sin(t * 1.5) * .004 * (1 - w);
        camera.position.set(pos.x + Math.sin(hd) * .14, pos.y + 1.63 + bob + sway, pos.z + Math.cos(hd) * .14);
        eu.set(fpPitch + Math.sin(t * .7) * .003, camYaw + Math.PI, Math.sin(stepPh * .5) * .006 * w); camera.quaternion.setFromEuler(eu);
      } else {
      avatar.head.visible = true;
      if (speed > .3 && lookIdle > 1.2) camYaw += angTo(camYaw, hd) * Math.min(1, dt * 1.2);
      const dist = 4.3, cy = pos.y + 1.35 + Math.sin(camPitch) * dist;
      camT.set(pos.x - Math.sin(camYaw) * Math.cos(camPitch) * dist + Math.cos(camYaw) * .45, cy, pos.z - Math.cos(camYaw) * Math.cos(camPitch) * dist - Math.sin(camYaw) * .45);
      const floor = ctx.H(camT.x, camT.z) + .5; if (camT.y < floor) camT.y = floor; if (camT.y < .6) camT.y = .6; if (spot.fit) spot.fit(camT, pos);
      camera.position.lerp(camT, 1 - Math.exp(-dt * 5)); if (spot.fit) spot.fit(camera.position, pos);
      look.set(pos.x, pos.y + 1.45, pos.z); camL.lerp(look, 1 - Math.exp(-dt * 8)); camera.lookAt(camL);
      }
      // back to the boat when you're near where you came ashore
      const db = Math.hypot(pos.x - spot.land[0], pos.z - spot.land[1]);
      if (db < 3.2 && ctx.boatHere(spot)) contextButton.offer('board', 'sail', () => onBoard(spot), 2); else contextButton.withdraw('board');
      // things to do here (sit on the log, ...): offered when you're close
      let best = null, bd = 1e9;
      for (const a of spot.acts || []) { const d = Math.hypot(pos.x - a.x, pos.z - a.z); if (d < a.r && (!a.on || a.on()) && d - (a.pri || 3) * 2 < bd) { bd = d - (a.pri || 3) * 2; best = a; } }
      for (const a of spot.acts || []) if (a !== best) contextButton.withdraw(a.id);
      if (best) contextButton.offer(best.id, typeof best.label === 'function' ? best.label() : best.label, best.run, 3);
    },
  };
}
