// Swimming at the surface. Jump in from the jetty (or wade in from a shore), then swim: a slow breaststroke with the
// joystick part-way, freestyle crawl with it pushed all the way (or Shift), tread water when still, float on your back
// from the round button. Climb out at the jetty ladder or swim back to a beach.
// Cameras: behind you, at the waterline, first person, and slow cinematic shots when you leave the controls alone.
import * as THREE from 'three';

const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const lerp = (a, b, k) => a + (b - a) * k;
// where each pose holds the body: a point on the body (height above the feet when standing) kept at a depth below the surface
const POSE = {
  tread: { pitch: 0, anchor: 1.42, depth: .02 },
  breast: { pitch: Math.PI / 2 - .32, anchor: 1.22, depth: -.1 },
  crawl: { pitch: Math.PI / 2 - .06, anchor: 1.2, depth: -.16 },
  float: { pitch: -Math.PI / 2 + .12, anchor: 1.05, depth: -.07 },
};
const VIEWS = ['behind', 'waterline', 'first person'];

export function createSwimming(ctx) {
  const { camera, avatar, docks, keys, tj, sound, contextButton, H, ripple, toast, getBoat, onExit } = ctx;
  const pos = new THREE.Vector3(), vel = new THREE.Vector2();
  let spot = null, hd = 0, camYaw = 0, camPitch = .12, mode = 'tread', pitch = 0, anchor = 1.42, depth = .02, floatOn = false;
  let view = 0, idle = 0, jump = null, lastSp = 0, wakeT = 0, cine = { t: 0, shot: 0 }, warned = false;
  try { view = Math.max(0, VIEWS.indexOf(localStorage.getItem('cove.swimView'))); } catch (e) {}
  const qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  const _a = new THREE.Vector3(), _c = new THREE.Vector3(), _l = new THREE.Vector3(), camT = new THREE.Vector3(), camL = new THREE.Vector3(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const btn = () => { const b = document.getElementById('view'); if (b) b.textContent = 'view: ' + VIEWS[view]; };
  const deepEnough = (x, z) => H(x, z) < -.45;

  function placeBody(t) {
    const bob = Math.sin(t * 1.3) * .025 + (mode === 'breast' ? Math.sin(avatar.swimPhase * Math.PI * 2 - .8) * .04 : 0);
    qy.setFromAxisAngle(Y, hd); qx.setFromAxisAngle(X, pitch);
    avatar.root.quaternion.copy(qy).multiply(qx);
    _a.set(0, anchor, 0).applyQuaternion(avatar.root.quaternion);
    avatar.root.position.set(pos.x - _a.x, depth + bob - _a.y, pos.z - _a.z);
  }

  return {
    get pos() { return pos; }, get spot() { return spot; }, get hd() { return hd; },
    enter(from, o) {
      spot = o.spot; hd = o.hd ?? 0; camYaw = hd; vel.set(0, 0); floatOn = false; mode = 'tread'; idle = 0; warned = false;
      avatar.root.visible = true; avatar.setOutfit('swim'); avatar.head.visible = true;
      document.body.classList.add('walk', 'swim'); btn();
      camera.fov = 62; camera.near = .1; camera.updateProjectionMatrix();
      if (o.jump) {   // a running dive off the jetty: arc out, head first, in with a splash
        jump = { t: 0, from: new THREE.Vector3(o.x, o.y, o.z), to: new THREE.Vector3(o.x + Math.sin(hd) * (o.dist || 4.5), 0, o.z + Math.cos(hd) * (o.dist || 4.5)), splashed: false };
        pos.copy(jump.to); avatar.setSwim('crawl', 0);
      } else { jump = null; pos.set(o.x, 0, o.z); avatar.setSwim('tread', 0); avatar.setWet(1); ripple(pos.x, pos.z, .4, 2.2); sound.splash && sound.splash(.4); }
      camT.set(pos.x - Math.sin(camYaw) * 5, 1.6, pos.z - Math.cos(camYaw) * 5); camera.position.copy(camT); camL.copy(pos);
    },
    exit() {
      avatar.setSwim(null); avatar.root.quaternion.identity(); for (const id of ['float', 'climb']) contextButton.withdraw(id);
      document.body.classList.remove('swim'); camera.near = .3; camera.updateProjectionMatrix();
    },
    toggleView() { view = (view + 1) % VIEWS.length; try { localStorage.setItem('cove.swimView', VIEWS[view]); } catch (e) {} btn(); idle = 0; },
    lookBy(dx, dy) { camYaw -= dx * .006; camPitch = Math.max(-.05, Math.min(.9, camPitch + dy * .004)); idle = 0; },
    update(dt, t) {
      // ---- the dive in ----
      if (jump) {
        const j = jump; j.t += dt; const u = Math.min(1, j.t / 1.05);
        const x = lerp(j.from.x, j.to.x, u), z = lerp(j.from.z, j.to.z, u), y = lerp(j.from.y + 1, -.6, u) + Math.sin(u * Math.PI) * 1.1;
        pitch = lerp(.15, Math.PI / 2 + .55, Math.min(1, u * 1.3)); qy.setFromAxisAngle(Y, hd); qx.setFromAxisAngle(X, pitch); avatar.root.quaternion.copy(qy).multiply(qx);
        _a.set(0, 1, 0).applyQuaternion(avatar.root.quaternion); avatar.root.position.set(x - _a.x, y - _a.y, z - _a.z);
        avatar.update(dt, t, 0);
        if (u > .82 && !j.splashed) { j.splashed = true; ripple(j.to.x, j.to.z, .9, 3.2); ripple(j.to.x + .6, j.to.z + .4, .5, 2); sound.splash && sound.splash(1); avatar.setWet(1); }
        if (j.t > 1.7) { jump = null; mode = 'tread'; camYaw = hd + Math.PI * .8; idle = 0; }   // turn the camera to look back at you, the jetty and camp
        else { camT.set(x - Math.sin(camYaw) * 5.5, 1.8, z - Math.cos(camYaw) * 5.5); camera.position.lerp(camT, 1 - Math.exp(-dt * 3)); camL.lerp(_l.set(x, Math.max(.2, y), z), 1 - Math.exp(-dt * 6)); camera.lookAt(camL); return; }
      }
      // ---- input, relative to the camera ----
      const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), kz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      const ix = Math.max(-1, Math.min(1, kx + tj.x)), iz = Math.max(-1, Math.min(1, kz + tj.y)), mag = Math.min(1, Math.hypot(ix, iz));
      if (mag > .08) { idle = 0; if (floatOn) floatOn = false; } else idle += dt;
      const fast = Math.hypot(tj.x, tj.y) > .92 || keys.ShiftLeft || keys.ShiftRight;   // joystick pushed to the edge, or Shift
      const want = floatOn ? 'float' : mag > .08 ? (fast ? 'crawl' : 'breast') : 'tread';
      if (want !== mode) { mode = want; }
      const P = POSE[mode], kk = 1 - Math.exp(-dt * 2.2);
      pitch = lerp(pitch, P.pitch, kk); anchor = lerp(anchor, P.anchor, kk); depth = lerp(depth, P.depth, kk);
      // speed comes in surges with the strokes
      const ph = avatar.swimPhase % 1;
      const surge = mode === 'breast' ? .45 + .9 * Math.max(0, Math.sin((ph - .62) * Math.PI * 2.2)) + .35 * Math.max(0, Math.sin(ph * Math.PI / .5)) : mode === 'crawl' ? .9 + .15 * Math.sin(ph * Math.PI * 4) : 0;
      const vmax = mode === 'crawl' ? 1.5 : mode === 'breast' ? .78 : 0;
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
      let wx = fx * iz + rx * ix, wz = fz * iz + rz * ix; const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
      const tv = vmax * surge * Math.min(1, mag * 1.2);
      const acc = 1 - Math.exp(-dt * (mag > .08 ? 2.5 : 1.2));
      vel.x += ((mag > .08 ? wx * tv : 0) - vel.x) * acc; vel.y += ((mag > .08 ? wz * tv : 0) - vel.y) * acc;
      if (mode !== 'float' && mag > .08) hd += angTo(hd, Math.atan2(wx, wz)) * Math.min(1, dt * 2.6);
      // ---- move: water only; a beach lets you walk out ----
      let nx = pos.x + vel.x * dt, nz = pos.z + vel.y * dt;
      const b = getBoat(); if (b) { const ca = Math.cos(b.hd), sa = Math.sin(b.hd), lx = (nx - b.x) * ca - (nz - b.z) * sa, lz = (nx - b.x) * sa + (nz - b.z) * ca;
        if (Math.abs(lx) < 2.4 && Math.abs(lz) < 6.6) { nx = pos.x; nz = pos.z; vel.multiplyScalar(.3); } }
      if (deepEnough(nx, nz)) { pos.x = nx; pos.z = nz; }
      else {
        const shore = docks.spots.find(s => docks.groundAt(s, nx + Math.sin(hd) * 1.2, nz + Math.cos(hd) * 1.2));
        if (shore && mag > .08) { onExit(shore, nx + Math.sin(hd) * 1.4, nz + Math.cos(hd) * 1.4, hd, false); return; }
        if (deepEnough(nx, pos.z)) pos.x = nx; else if (deepEnough(pos.x, nz)) pos.z = nz; else vel.multiplyScalar(.4);
      }
      const A = spot.area, far = Math.hypot(pos.x - A.x, pos.z - A.z) - (A.r + 70);
      if (far > 0) { pos.x -= (pos.x - A.x) / (A.r + 70 + far) * far * dt; pos.z -= (pos.z - A.z) / (A.r + 70 + far) * far * dt; if (!warned) { warned = true; toast('that\'s far enough from shore. the water gets cold out here'); } }
      // ---- body and strokes ----
      const spd = vel.length();
      avatar.setSwim(mode, spd / Math.max(.4, vmax || 1));
      placeBody(t); avatar.update(dt, t, 0);
      // a hand entering the water, a kick: small rings and soft splashes
      const sp = avatar.swimPhase;
      if (mode === 'crawl' && Math.floor(sp * 2) !== Math.floor(lastSp * 2)) { const w = avatar.arms[Math.floor(sp * 2) % 2].wr.getWorldPosition(_c); ripple(w.x, w.z, .22, 1.2); sound.splash && sound.splash(.18); }
      if (mode === 'breast' && Math.floor(sp + .25) !== Math.floor(lastSp + .25)) { ripple(pos.x, pos.z, .28, 1.8); sound.splash && sound.splash(.12); }
      lastSp = sp;
      wakeT -= dt; if (spd > .2 && wakeT < 0) { wakeT = .35; ripple(pos.x - Math.sin(hd) * .8, pos.z - Math.cos(hd) * .8, .12 * spd, 1); }
      if (mode === 'tread' || mode === 'float') { wakeT -= dt; if (wakeT < -2.2) { wakeT = 0; ripple(pos.x, pos.z, .08, 1.4); } }
      // ---- buttons: float, and the ladder at the end of the jetty ----
      const j = spot.jetty; let ladder = false;
      if (j) { const ex = j.cx - Math.sin(j.ang) * j.half, ez = j.cz - Math.cos(j.ang) * j.half; ladder = Math.hypot(pos.x - ex, pos.z - ez) < 2.6; }
      if (ladder) contextButton.offer('climb', 'climb out', () => onExit(spot, spot.land[0], spot.land[1], spot.hd, true), 4); else contextButton.withdraw('climb');
      if (spd < .15 && !ladder) contextButton.offer('float', floatOn ? 'turn over' : 'float on your back', () => { floatOn = !floatOn; idle = 0; }, 2); else if (!floatOn) contextButton.withdraw('float');
      // ---- camera ----
      const head = avatar.head.getWorldPosition(_l);
      if (idle > 9) {   // cinematic: slow shots that change every few seconds
        cine.t += dt; if (cine.t > 8) { cine.t = 0; cine.shot = (cine.shot + 1) % 4; }
        const a = t * .05 + cine.shot * 1.7, s = cine.shot;
        if (s === 0) camT.set(pos.x + Math.sin(a) * 6, 1.1, pos.z + Math.cos(a) * 6);                       // slow orbit
        else if (s === 1) camT.set(pos.x + Math.sin(hd) * 3.2, .3, pos.z + Math.cos(hd) * 3.2);             // low, in front, at the waterline
        else if (s === 2) camT.set(pos.x + .4, 7.5, pos.z + .3);                                            // straight down: you, the clear water, the bed
        else camT.set(pos.x + Math.sin(hd + 1.9) * 9, 2.6, pos.z + Math.cos(hd + 1.9) * 9);                 // wide, from the side
        camera.position.lerp(camT, 1 - Math.exp(-dt * .9)); camL.lerp(_c.set(pos.x, s === 2 ? -1 : .1, pos.z), 1 - Math.exp(-dt * 1.5)); camera.lookAt(camL);
        avatar.head.visible = true;
      } else if (view === 2) {   // first person: eyes just above the water, steady, swaying with the swell
        avatar.head.visible = false;
        camYaw += angTo(camYaw, hd) * Math.min(1, dt * (mag > .08 ? 2 : 0));
        camera.position.set(pos.x + Math.sin(hd) * .25, .22 + Math.sin(t * 1.3) * .03, pos.z + Math.cos(hd) * .25);
        eu.set(-camPitch * .6 + .04, camYaw + Math.PI, Math.sin(t * .9) * .015); camera.quaternion.setFromEuler(eu);
      } else {
        avatar.head.visible = true;
        if (mag > .08 && idle < .5) camYaw += angTo(camYaw, hd) * Math.min(1, dt * .9);
        const low = view === 1, dist = low ? 3.4 : 4.6, hgt = low ? .32 : 1.2 + camPitch * 3;
        camT.set(pos.x - Math.sin(camYaw) * dist, Math.max(.22, hgt), pos.z - Math.cos(camYaw) * dist);
        camera.position.lerp(camT, 1 - Math.exp(-dt * 3.5)); camL.lerp(_c.set(head.x, low ? .25 : .15, head.z), 1 - Math.exp(-dt * 6)); camera.lookAt(camL);
      }
    },
  };
}
