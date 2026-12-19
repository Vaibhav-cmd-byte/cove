// Driving mode: four cars wait in the car park behind home camp. Walk up and drive; the road loops the whole lake.
// Same feel as the boat: joystick or WASD, drag to look, "cruise" drives the loop by itself, and no damage, score or rush.
import * as THREE from 'three';
import { roadAt, roadNear, H } from '../world/terrain-height.js';
import { LIFT } from '../world/road.js';
import { buildCar, buildTractor, buildLogger } from '../world/vehicles.js';

// half: half width and half length; lamp: headlight x, y and tail-light x, y; eye: height of the driver's view
export const CARS = [
  { id: 'pickup', name: 'pickup', max: 15, acc: 4.4, half: [.97, 2.42], lamp: [.72, .74, .8, .76], eye: [1.5, .62] },
  { id: 'wagon', name: 'old wagon', max: 14, acc: 3.9, half: [.95, 2.4], lamp: [.7, .68, .77, .68], eye: [1.42, .62] },
  { id: 'jeep', name: 'jeep', max: 13.5, acc: 4.8, half: [1.0, 2.2], lamp: [.48, .84, .7, .88], eye: [1.62, .4], off: 1 },
  { id: 'classic', name: 'classic', max: 18, acc: 5.4, half: [.9, 2.2], lamp: [.53, .54, .62, .6], eye: [1.22, .45] },
];

export function createDriving(ctx) {
  const { scene, camera, road, bedAt, keys, tj, sound, contextButton, obstAt, keepOut, dotTex, S } = ctx;
  const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), cl = (x, a, b) => Math.max(a, Math.min(b, x));
  // what the wheels stand on: the drawn ground, plus the thin layer of asphalt or gravel
  const ground = (x, z) => { const d = roadNear(x, z).d, e = Math.abs(d); return bedAt(x, z) + (e < 4.4 ? LIFT : 0); };
  const cars = [], props = [];
  let car = null, camYaw = 0, camPitch = 0, look = false, hood = false, idle = 0, shot = 0, shotT = 0, thr = 0, steer = 0, wobble = 0, loopA = 0, loopS = 0, toldCruise = false;
  try { hood = localStorage.getItem('cove.carView') === 'hood'; } catch (e) {}
  const camT = new THREE.Vector3(), camL = new THREE.Vector3(), v = new THREE.Vector3(), eu = new THREE.Euler(0, 0, 0, 'YXZ');

  // one pair of headlights, shared by whichever car you drive. It is always in the scene (dark when off), so materials never rebuild
  const beam = new THREE.SpotLight(0xffe2b0, 0, 62, .52, .75, 1.35); beam.layers.enableAll(); scene.add(beam, beam.target);

  const glow = (color, size) => new THREE.SpriteMaterial({ map: dotTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  function pose(c, snap, dt = 0) {   // settle on the four wheels, with soft springs
    const [w, l] = c.spec.half, sx = Math.sin(c.hd), sz = Math.cos(c.hd), W = w * .86, L = l * .62, h = (f, s) => ground(c.x + sx * f + sz * s, c.z + sz * f - sx * s);
    const fl = h(L, W), fr = h(L, -W), rl = h(-L, W), rr = h(-L, -W), y = (fl + fr + rl + rr) / 4, p = -Math.atan(((fl + fr) - (rl + rr)) / (4 * L)), r = Math.atan(((fl + rl) - (fr + rr)) / (4 * W));
    if (snap) { c.y = y; c.pitch = p; c.roll = r; c.vy = 0; }
    else { c.vy += ((y - c.y) * 120 - c.vy * 17) * dt; c.y += c.vy * dt; if (c.y < y - .05) { c.y = y - .05; c.vy = Math.max(0, c.vy); } const k = 1 - Math.exp(-dt * 10); c.pitch += (p - c.pitch) * k; c.roll += (r - c.roll) * k; }
    c.g.position.set(c.x, c.y, c.z); c.g.rotation.set(c.pitch, c.hd, c.roll, 'YXZ');
  }
  {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .05, flatShading: true }), P = road.park;
    const mesh = g => { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; };
    CARS.forEach((spec, i) => {
      const kit = buildCar(spec.id), G = new THREE.Group(), body = new THREE.Group(); G.add(body); body.add(mesh(kit.body));
      const c = { spec, g: G, body, wheels: [], v: 0, vy: 0, lean: 0, dive: 0, hd: 0, x: 0, z: 0, spin: 0 };
      for (const w of kit.wheels) { const m = mesh(kit.wheel); m.position.set(w.x, w.y, w.z); m.rotation.order = 'YXZ'; m.userData.front = w.front; m.userData.r = kit.r; G.add(m); c.wheels.push(m); }
      const [hx, hy, tx, ty] = spec.lamp, hm = glow(0xffe0ac), tm = glow(0xff2a12); c.hm = hm; c.tm = tm;
      for (const s of [-1, 1]) { const a = new THREE.Sprite(hm); a.position.set(s * hx, hy, spec.half[1] + .06); a.scale.setScalar(.95); body.add(a); const b = new THREE.Sprite(tm); b.position.set(s * tx, ty, -spec.half[1] - .04); b.scale.setScalar(.6); body.add(b); }
      const a = road.angleAt(P - 5.4 + i * 3.6), p = roadAt(a, -10.4); c.x = p.x; c.z = p.z; c.hd = Math.atan2(p.tz, -p.tx) + (i % 2 ? .07 : -.05);   // noses toward the road
      scene.add(G); cars.push(c); pose(c, true); ctx.above(G);
    });
    // a tractor resting by the meadow, and a timber truck in the trees
    for (const [build, s, off, yaw, half] of [[buildTractor, road.sMeadow + 34, 8.6, .12, [1.1, 5.1]], [buildLogger, road.sCamp + 58, 8.4, Math.PI - .06, [1.25, 5.0]]]) {
      const p = roadAt(road.angleAt(s), off), G = new THREE.Group(); G.add(mesh(build())); G.position.set(p.x, bedAt(p.x, p.z), p.z); G.rotation.y = Math.atan2(p.tx, p.tz) + yaw; scene.add(G); ctx.above(G); props.push({ g: G, x: p.x, z: p.z, hd: G.rotation.y, half });
    }
  }
  const ready = Promise.resolve();

  // is (x, z), with a margin, inside a car or a parked machine?
  const boxHit = (b, x, z, m) => { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.hd), c = Math.cos(b.hd), f = dx * s + dz * c, l = dx * c - dz * s, [w, h] = b.half || b.spec.half; return Math.abs(f) < h + m && Math.abs(l) < w + m ? { f, l, w: w + m, h: h + m, s, c } : null; };
  const blocked = (x, z) => { for (const b of cars) if (boxHit(b, x, z, .28)) return true; for (const b of props) if (boxHit(b, x, z, .28)) return true; return false; };

  // push out of trees, posts, other cars, camps, steep banks and the lake. Soft: you lose speed, nothing breaks
  function collide(c) {
    const sx = Math.sin(c.hd), sz = Math.cos(c.hd), [w, l] = c.spec.half; let hit = 0;
    const push = (nx, nz, d) => { c.x += nx * d; c.z += nz * d; const into = (sx * nx + sz * nz) * Math.sign(c.v || 1); if (into < -.1) hit = Math.max(hit, -into); };
    for (const f of [l - w, 0, w - l]) {
      const px = c.x + sx * f, pz = c.z + sz * f;
      obstAt(px, pz, w + 2.6, o => { const dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz) || .01, R = w + o.r; if (d < R) push(dx / d, dz / d, R - d); });
      for (const k of keepOut) { const dx = px - k.x, dz = pz - k.z, d = Math.hypot(dx, dz) || .01; if (d < k.r + w) push(dx / d, dz / d, k.r + w - d); }
      for (const b of [...cars, ...props]) { if (b === c) continue; const q = boxHit(b, px, pz, w); if (q) { const ox = q.w - Math.abs(q.l), oz = q.h - Math.abs(q.f); if (ox < oz) { const s = Math.sign(q.l) || 1; push(q.c * s, -q.s * s, ox); } else { const s = Math.sign(q.f) || 1; push(q.s * s, q.c * s, oz); } } }
      const h = H(px, pz); let gx = H(px + .8, pz) - H(px - .8, pz), gz = H(px, pz + .8) - H(px, pz - .8); const gl = Math.hypot(gx, gz) || 1, slope = gl / 1.6;
      if (h < .75) push(gx / gl, gz / gl, Math.min(.4, (.75 - h) * .5 + .02));                         // the lake's edge
      else if (slope > .62) push(-gx / gl, -gz / gl, Math.min(.25, (slope - .62) * .3));                // too steep to climb
    }
    if (hit) { if (Math.abs(c.v) > 2.5 && performance.now() > (c.bump || 0)) { c.bump = performance.now() + 600; sound.thump && sound.thump(); } c.v *= 1 - Math.min(.9, hit * .5); }
  }

  const btn = () => { const b = document.getElementById('view'); if (b) b.textContent = hood ? 'chase view' : 'driver view'; };
  const lens = () => { camera.near = hood ? .12 : .3; camera.fov = hood ? 66 : 56; camera.updateProjectionMatrix(); };
  function chase(snap, dt, f) {
    const c = car, a = c.hd + camYaw, sp = Math.abs(c.v) / 15, D = 8.2 + sp * 1.2;
    camT.set(c.x - Math.sin(a) * D * Math.cos(camPitch), c.y + 3.0 + Math.sin(camPitch) * D, c.z - Math.cos(a) * D * Math.cos(camPitch)); camT.y = Math.max(camT.y, H(camT.x, camT.z) + .9, .7);
    v.set(c.x + Math.sin(c.hd) * 2.6 * Math.cos(camYaw), c.y + 1.45, c.z + Math.cos(c.hd) * 2.6 * Math.cos(camYaw));
    if (snap) { camera.position.copy(camT); camL.copy(v); } else { camera.position.lerp(camT, 1 - Math.exp(-dt * f)); camL.lerp(v, 1 - Math.exp(-dt * f * 2.2)); }
    camera.lookAt(camL);
  }

  // cruise: look a little ahead along the left lane and steer gently towards it, easing off before bends
  function cruise(c) {
    const n = roadNear(c.x, c.z), d = n.d, a = n.a; if (Math.abs(d) > 60) return { thr: .4, steer: 0 };
    const p = roadAt(a), dir = Math.sin(c.hd) * p.tx + Math.cos(c.hd) * p.tz >= 0 ? 1 : -1, ahead = 6.5 + Math.abs(c.v) * .75, s = road.alongOf(a), q = roadAt(road.angleAt(s + dir * ahead), dir * 1.62), f = roadAt(road.angleAt(s + dir * 26));
    const want = angTo(c.hd, Math.atan2(q.x - c.x, q.z - c.z)), bend = Math.abs(angTo(Math.atan2(p.tx, p.tz), Math.atan2(f.tx, f.tz))), vt = cl(9.6 - bend * 5, 5.5, 9.6) * (Math.abs(want) > .7 ? .45 : 1);
    return { thr: cl((vt - c.v) * .5, -.5, .7), steer: cl(-want * 2.1, -1, 1) };
  }

  return {
    cars, props, ready, blocked,
    get car() { return car; }, get v() { return car ? car.v : 0; }, get hd() { return car ? car.hd : 0; },
    nearest(x, z) { let b = null, bd = 1e9; for (const c of cars) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; b = c; } } return b; },
    toRoad(c, s, dir) { const p = roadAt(road.angleAt(s), dir * 1.62); c.x = p.x; c.z = p.z; c.hd = Math.atan2(p.tx * dir, p.tz * dir); c.v = 0; pose(c, true); },
    enter(from, o) { car = o.car; car.v = 0; camYaw = 0; camPitch = 0; thr = steer = 0; idle = 0; loopS = 0; loopA = roadNear(car.x, car.z).a; document.body.classList.add('drive'); lens(); btn(); chase(true); },
    exit() { document.body.classList.remove('drive'); contextButton.withdraw('getout'); if (car) { car.v = 0; car.hm.opacity = car.tm.opacity = 0; for (const w of car.wheels) w.rotation.y = 0; } beam.intensity = 0; sound.car = null; car = null; camera.near = .3; camera.updateProjectionMatrix(); },
    toggleView() { hood = !hood; try { localStorage.setItem('cove.carView', hood ? 'hood' : 'chase'); } catch (e) {} lens(); btn(); camYaw = 0; if (!hood) chase(true); },
    syncBtn: btn,
    lookBy(dx, dy) { camYaw -= dx * .006; camPitch = cl(camPitch + dy * .004, hood ? -.5 : -.22, .55); if (hood) camYaw = cl(camYaw, -1.9, 1.9); look = true; },
    update(dt, t, env) {
      const c = car; if (!c) return;
      const kT = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), kS = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), soft = x => Math.abs(x) < .12 ? 0 : x;
      let T = cl(kT + soft(tj.y), -1, 1), R = cl(kS + soft(tj.x), -1, 1); const manual = T !== 0 || R !== 0;
      if (S.cruise && !manual) { const a = cruise(c); T = a.thr; R = a.steer; }
      thr += (T - thr) * Math.min(1, dt * 4); steer += (R - steer) * Math.min(1, dt * (Math.abs(R) < Math.abs(steer) ? 7 : 4.2));
      const n = roadNear(c.x, c.z), ed = Math.abs(n.d), onTar = ed < 3.9, onGravel = !onTar && (ed < 4.8 || (n.d < 0 && n.d > -15 && road.sd(road.alongOf(n.a), road.park) < 13)), rough = onTar ? 0 : onGravel ? .35 : 1;
      const max = c.spec.max * (1 - rough * (c.spec.off ? .4 : .55)) * (keys.ShiftLeft || keys.ShiftRight ? 1.2 : 1);
      if (thr > 0) c.v += (c.v < 0 ? 9 : c.spec.acc * Math.max(0, 1 - c.v / max)) * thr * dt; else if (thr < 0) c.v += (c.v > .3 ? 9.5 : c.spec.acc * .6 * Math.max(0, 1 + c.v / 4)) * thr * dt;
      c.v *= Math.exp(-dt * ((Math.abs(thr) < .05 ? .42 : .04) + rough * .25)); if (c.v > max) c.v += (max - c.v) * Math.min(1, dt * 1.2); if (Math.abs(thr) < .05 && Math.abs(c.v) < .25) c.v *= Math.exp(-dt * 6);
      c.v -= Math.sin(c.pitch) * -2.2 * dt * (Math.abs(c.v) > .4 ? 1 : 0);
      const lim = .56 / (1 + Math.abs(c.v) * .085), ang = steer * lim, yaw = c.v / (c.spec.half[1] * 1.25) * Math.tan(ang); c.hd -= yaw * dt;
      const px = c.x, pz = c.z; c.x += Math.sin(c.hd) * c.v * dt; c.z += Math.cos(c.hd) * c.v * dt; collide(c);
      const rr = Math.hypot(c.x, c.z); if (rr > 360) { c.x *= 360 / rr; c.z *= 360 / rr; }
      if (!Number.isFinite(c.x + c.z + c.v + c.hd)) { const q = roadAt(loopA || 0, 1.6); Object.assign(c, { x: q.x, z: q.z, hd: Math.atan2(q.tx, q.tz), v: 0 }); pose(c, true); }   // should never happen; if it does, back onto the road
      pose(c, false, dt);
      // the body leans out of bends, dips when braking, and shivers on rough ground
      wobble += dt * Math.abs(c.v) * 2.3; const shake = rough * Math.min(1, Math.abs(c.v) / 6) * .011;
      c.lean += (cl(yaw * c.v * .009, -.07, .07) - c.lean) * Math.min(1, dt * 5); c.dive += (cl(thr * -.018 + (thr < 0 && c.v > 1 ? .022 : 0), -.03, .04) - c.dive) * Math.min(1, dt * 4);
      c.body.rotation.set(c.dive + Math.sin(wobble * 1.3) * shake, 0, c.lean + Math.sin(wobble) * shake); c.body.position.y = Math.sin(wobble * 1.7) * shake * .8 + Math.sin(t * 34) * .0012;
      c.spin += c.v * dt; for (const w of c.wheels) w.rotation.set(c.spin / w.userData.r % 6.283185, w.userData.front ? -ang : 0, 0);
      // lights come on by themselves as it gets dark, misty or wet
      const tun = road.tunnelAt(c.x, c.z), dark = cl(env.night * 1.3 + env.dusk * .55 + env.rain * .5 + tun * 1.2, 0, 1), sn = Math.sin(c.hd), cs = Math.cos(c.hd); beam.intensity = dark * 300;
      beam.position.set(c.x + sn * (c.spec.half[1] + .2), c.y + c.spec.lamp[1] + .25, c.z + cs * (c.spec.half[1] + .2)); beam.target.position.set(c.x + sn * 22, c.y - .7 - Math.sin(c.pitch) * 20, c.z + cs * 22);
      c.hm.opacity = dark * .9; c.tm.opacity = Math.max(dark * .5, thr < -.05 && c.v > .3 ? .95 : 0);
      sound.car = { v: Math.abs(c.v), thr: Math.abs(thr), rough, max: c.spec.max };
      // once all the way round the lake
      { const da = angTo(loopA, n.a); if (Math.abs(da) < .5) loopS += da; loopA = n.a; if (Math.abs(loopS) > 6.283) { loopS = 0; ctx.onLoop && ctx.onLoop(c); } }
      if (Math.abs(c.v) < 1.1 && !(S.cruise && !manual && Math.abs(thr) > .1)) contextButton.offer('getout', 'get out', () => ctx.onLeave(c), 3); else contextButton.withdraw('getout');
      // ---- camera ----
      const dragging = ctx.dragging(); if (!dragging && (Math.abs(c.v) > 1.5 || hood)) { camYaw *= Math.exp(-dt * 1.1); camPitch *= Math.exp(-dt * .9); }
      idle = manual || dragging ? 0 : idle + dt;
      if (S.cine && S.cruise && idle > 16 && !road.tunnelAt(c.x, c.z, 34)) {   // cruising with your hands off: slow changing shots, like the boat's
        shotT += dt; if (shotT > 11) { shotT = 0; shot = (shot + 1) % 4; v.copy(camera.position); }
        const k = shotT / 11, at = (f, s, y) => camT.set(c.x + sn * f + cs * s, c.y + y, c.z + cs * f - sn * s);
        const lake = Math.sign((-c.x) * cs - (-c.z) * sn) || 1;   // which side the water is on
        if (shot === 0) at(-11 + k * 3, -lake * 3.2, 3.4); else if (shot === 1) at(7.5 - k * 2, lake * 2.1, .95); else if (shot === 2) at(-3 + k * 5, -lake * 2.6, 1.9); else at(-24, -lake * 5, 12);
        camT.y = Math.max(camT.y, H(camT.x, camT.z) + .7); if (shotT < dt * 1.5) camera.position.copy(camT); else camera.position.lerp(camT, 1 - Math.exp(-dt * 6)); v.set(c.x + (shot === 2 ? cs * lake * 14 : sn * 1.5), c.y + 1.1, c.z + (shot === 2 ? -sn * lake * 14 : cs * 1.5)); if (shotT < dt * 1.5) camL.copy(v); else camL.lerp(v, 1 - Math.exp(-dt * 6)); camera.lookAt(camL);
      } else if (hood) {
        const [h, f] = c.spec.eye; v.set(0, h, f + .35).applyEuler(c.g.rotation); camera.position.set(c.x + v.x, c.y + v.y + c.body.position.y, c.z + v.z);
        eu.set(-.035 - c.pitch * .85 - camPitch, c.hd + Math.PI + camYaw - steer * .07, -(c.roll * .6 + c.lean * .5)); camera.quaternion.setFromEuler(eu);
      } else { if (idle < dt * 2 && shotT) { shotT = 0; chase(true); } chase(false, dt, 5.2); }
      const fw = (hood ? 66 : 56) + Math.min(1, Math.abs(c.v) / 16) * 7; if (Math.abs(camera.fov - fw) > .05) { camera.fov += (fw - camera.fov) * Math.min(1, dt * 2.5); camera.updateProjectionMatrix(); }
    },
  };
}
