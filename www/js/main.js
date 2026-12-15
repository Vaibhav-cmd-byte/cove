// Cove: a chill lake boat game. This file wires the modules together: settings apply, input, the boat sim step and the frame loop.
import * as THREE from 'three';
// Import order is evaluation order. The three.js addons go first because some of them create objects when they load;
// after them the game modules build the scene in the same order as before the split.
import 'three/addons/postprocessing/EffectComposer.js';
import 'three/addons/postprocessing/RenderPass.js';
import 'three/addons/postprocessing/UnrealBloomPass.js';
import 'three/addons/postprocessing/OutputPass.js';
import 'three/addons/postprocessing/ShaderPass.js';
import 'three/addons/utils/BufferGeometryUtils.js';
import 'three/addons/loaders/GLTFLoader.js';
import { $, S, save, touch } from './settings.js';
import { renderer, scene, camera, SUN, timeU, bedTintU, cloudsU, sound } from './core.js';
import { sunL, onMood, moodStep, syncMood, cycleStep } from './sky.js';
import { H, forest } from './terrain.js';
import { motes, birds, worldStep, motesStep, birdsStep } from './world.js';
import { SS, wMat, water, waveH, taps, boatU, resU, reflRT, refrRT, simStep, renderMirrors } from './water.js';
import { boat, helm, wheelG, spray, st, updateAngler, sprayStep } from './boat.js';
import { fishStep } from './fish.js';
import { composer, bloom, ensureComposer } from './post.js';
import { renderUI, initSettingsUI } from './ui.js';

onMood(P => { sound.night = P.night; });

// ================= apply settings =================
let builtRefr = null, builtShadow = -1;
function apply() {
  ensureComposer();
  const dpr = Math.max(.5, Math.min(devicePixelRatio, 2) * S.res);
  renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(dpr); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(resU);
  const rs = S.refl || .25; reflRT.setSize(Math.max(64, resU.x * rs | 0), Math.max(64, resU.y * rs | 0));
  const fs = S.refr || .25; refrRT.setSize(Math.max(64, resU.x * fs | 0), Math.max(64, resU.y * fs | 0));
  wMat.uniforms.uReflOn.value = S.refl ? 1 : 0;
  wMat.uniforms.uDetail.value = S.detail;
  const refr = !!S.refr;
  if (builtRefr !== refr) { if (refr) wMat.defines.REFR = ''; else delete wMat.defines.REFR; wMat.needsUpdate = true; builtRefr = refr; }
  bedTintU.value = refr ? .25 : 1;
  bloom.enabled = !!S.bloom; cloudsU.value = S.clouds ? 1 : 0;
  if (builtShadow !== S.shadow) {
    renderer.shadowMap.enabled = !!S.shadow; sunL.castShadow = !!S.shadow;
    if (sunL.shadow.map) { sunL.shadow.map.dispose(); sunL.shadow.map = null; }
    sunL.shadow.mapSize.set(S.shadow || 512, S.shadow || 512);
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    builtShadow = S.shadow;
  }
  for (const m of forest) m.count = Math.round(m.userData.full * S.trees);
  for (const b of birds) b.g.visible = S.preset !== 'low';
  motes.visible = S.preset !== 'low';
  syncMood();
  $('night').setAttribute('aria-pressed', S.mood === 'night');
  const hv = S.view === 'helm';
  helm.visible = hv; $('view').textContent = hv ? 'chase view' : 'helm view'; $('helmui').hidden = !hv; document.body.classList.toggle('helm', hv);
  for (const b of document.querySelectorAll('#helmui button')) b.setAttribute('aria-pressed', +b.dataset.t === S.helmThr);
  camera.fov = hv ? 62 : 55; camera.near = hv ? .05 : .3; camera.updateProjectionMatrix();
  if (started) $('hint').textContent = hv ? 'drag low to turn the wheel · drag high to look around' : (touch ? 'left side drives · right side looks · or just cruise' : 'wasd to drive · drag to look · or just cruise');
  $('cruise').setAttribute('aria-pressed', !!S.cruise); $('motor').setAttribute('aria-pressed', !!S.motor); $('motor').textContent = S.motor ? 'motor on' : 'motor off';
  $('fps').hidden = !S.fps;
  sound.vol.master = S.master; sound.vol.engine = S.motor ? S.engine : 0; sound.vol.nature = S.nature; sound.vol.music = S.music; sound.setVol();
  save();
}
addEventListener('resize', apply);

// ================= buttons =================
initSettingsUI(apply);

$('cruise').onclick = () => { S.cruise = S.cruise ? 0 : 1; cruiseT = null; apply(); };
$('zen').onclick = () => { document.body.classList.toggle('zen'); };
$('motor').onclick = () => { S.motor = S.motor ? 0 : 1; apply(); };
$('view').onclick = () => { S.view = S.view === 'helm' ? 'chase' : 'helm'; apply(); };
$('helmui').onclick = e => { const b = e.target.closest('button[data-t]'); if (!b) return; S.helmThr = +b.dataset.t; apply(); };
addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat) { S.view = S.view === 'helm' ? 'chase' : 'helm'; apply(); } });
$('night').onclick = () => { if (S.mood === 'night') S.mood = S.dayMood || 'golden'; else { S.dayMood = S.mood; S.mood = 'night'; } apply(); renderUI(); };
const fsBtn = $('full');
if (!document.documentElement.requestFullscreen || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) fsBtn.hidden = true;
fsBtn.onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); };

// ================= input =================
let started = false;
const keys = {}; addEventListener('keydown', e => { keys[e.code] = 1; }); addEventListener('keyup', e => { keys[e.code] = 0; });
const stick = $('stick'), knob = $('knob'); let joy = null, lookP = null, wheelP = null; const tj = { x: 0, y: 0 };
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); tapStart = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  if (S.view === 'helm' && e.clientY > innerHeight * .55 && !wheelP) { wheelP = { id: e.pointerId, x: e.clientX }; return; }
  if (S.view !== 'helm' && e.pointerType === 'touch' && e.clientX < innerWidth * .5 && !joy) {
    joy = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px';
  } else if (!lookP) lookP = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
cv.addEventListener('pointermove', e => {
  if (joy && e.pointerId === joy.id) {
    let dx = e.clientX - joy.x, dy = e.clientY - joy.y; const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; }
    tj.x = dx / 50; tj.y = -dy / 50; knob.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (wheelP && e.pointerId === wheelP.id) { st.wheel = Math.max(-1, Math.min(1, st.wheel + (e.clientX - wheelP.x) * .0045)); wheelP.x = e.clientX; }
  else if (lookP && e.pointerId === lookP.id) {
    if (S.view === 'helm') { st.headYaw = Math.max(-1.3, Math.min(1.3, st.headYaw - (e.clientX - lookP.x) * .004)); st.headPitch = Math.max(-.45, Math.min(.5, st.headPitch - (e.clientY - lookP.y) * .003)); }
    else st.camYaw -= (e.clientX - lookP.x) * .006;
    lookP.x = e.clientX; lookP.y = e.clientY;
  }
});
let tapStart = null; const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), wplane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
function tapWater(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  if (ray.ray.intersectPlane(wplane, hitP) && H(hitP.x, hitP.z) < -.3 && hitP.distanceTo(camera.position) < 160) { taps.push({ x: hitP.x, z: hitP.z, s: .45, r: 3.2 }); sound.plop && sound.plop(); }
}
const up = e => {
  if (tapStart && e.pointerId === tapStart.id && !(joy && e.pointerId === joy.id) && performance.now() - tapStart.t < 350 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 10) tapWater(e.clientX, e.clientY);
  tapStart = null; if (joy && e.pointerId === joy.id) { joy = null; tj.x = tj.y = 0; stick.style.display = 'none'; knob.style.transform = ''; } if (lookP && e.pointerId === lookP.id) lookP = null; if (wheelP && e.pointerId === wheelP.id) wheelP = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
document.addEventListener('visibilitychange', () => { document.hidden ? sound.suspend() : sound.resume(); });

// ================= simulation step =================
const clock = new THREE.Clock();
const camT = new THREE.Vector3(), look3 = new THREE.Vector3();
// gentle autopilot: wanders between deep spots and steers around shallows
let cruiseT = null;
function pickTarget() { for (let i = 0; i < 200; i++) { const a = Math.random() * 6.28, d = 40 + Math.random() * 150, x = Math.cos(a) * d, z = Math.sin(a) * d; if (H(x, z) < -5) return { x, z }; } return { x: 0, z: 0 }; }
function autopilot() {
  if (!cruiseT || Math.hypot(cruiseT.x - st.x, cruiseT.z - st.z) < 30) cruiseT = pickTarget();
  const want = Math.atan2(cruiseT.x - st.x, cruiseT.z - st.z);
  let best = want, bestScore = 1e9;
  for (let k = -5; k <= 5; k++) {
    const a = want + k * .3; let pen = Math.abs(k) * .3;
    for (const d of [14, 28, 45]) if (H(st.x + Math.sin(a) * d, st.z + Math.cos(a) * d) > -2.6) pen += 60 / d;
    if (pen < bestScore) { bestScore = pen; best = a; }
  }
  let diff = best - st.hd; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return { thr: .42, steer: Math.max(-1, Math.min(1, -diff * 1.6)) };
}

const hEu = new THREE.Euler(), hQ = new THREE.Quaternion();
function step(dt, t) {
  moodStep(dt); fishStep(dt, t);
  const kT = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? .5 : 0), kS = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const hv = S.view === 'helm';
  if (hv && !wheelP) st.wheel *= Math.exp(-.7 * dt);                     // wheel drifts back to centre on its own
  const HT = [0, .3, .62];
  let thr = Math.max(-.5, Math.min(1, kT + tj.y + (hv && !kT ? HT[S.helmThr] : 0))), steer = Math.max(-1, Math.min(1, kS + tj.x + (hv ? st.wheel : 0)));
  const manual = kT !== 0 || kS !== 0 || tj.x !== 0 || tj.y !== 0 || !!wheelP || (hv && Math.abs(st.wheel) > .05);
  if (S.cruise && !manual) { const a = autopilot(); thr = a.thr; steer = a.steer; }
  wheelG.rotation.z += (-steer * 2.4 - wheelG.rotation.z) * Math.min(1, dt * 3);
  const boost = keys.ShiftLeft || keys.ShiftRight ? 1.45 : 1;
  st.thr += (thr - st.thr) * Math.min(1, dt * 3); st.steer += (steer - st.steer) * Math.min(1, dt * 5);
  const fx = Math.sin(st.hd), fz = Math.cos(st.hd);
  st.vx += fx * st.thr * 3.2 * boost * dt; st.vz += fz * st.thr * 3.2 * boost * dt;
  let vf = st.vx * fx + st.vz * fz, vs = st.vx * fz - st.vz * fx; vf *= Math.exp(-.35 * dt); vs *= Math.exp(-1.8 * dt);
  st.vx = fx * vf + fz * vs; st.vz = fz * vf - fx * vs;
  st.hd -= st.steer * .6 * Math.min(Math.max(Math.abs(vf) / 4, .3), 1) * Math.sign(vf || 1) * dt;
  st.x += st.vx * dt; st.z += st.vz * dt;
  const nfx = Math.sin(st.hd), nfz = Math.cos(st.hd);
  for (const [a, b] of [[6.3, 0], [-6.2, 0], [2, 1.85], [2, -1.85], [-3, 1.85], [-3, -1.85]]) {
    const px = st.x + nfx * a + nfz * b, pz = st.z + nfz * a - nfx * b, h = H(px, pz), lim = -1.6;
    if (h > lim) {
      let gx = H(px + .6, pz) - H(px - .6, pz), gz = H(px, pz + .6) - H(px, pz - .6); const gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
      const push = Math.min((h - lim) * .6 + .03, .6); st.x -= gx * push; st.z -= gz * push;
      const vn = st.vx * gx + st.vz * gz; if (vn > 0) { st.vx -= gx * vn * 1.4; st.vz -= gz * vn * 1.4; st.vx *= .85; st.vz *= .85; }
    }
  }
  const Rr = Math.hypot(st.x, st.z), RM = SS / 2 - 20; if (Rr > RM) { st.x *= RM / Rr; st.z *= RM / Rr; }
  const hb = waveH(st.x + nfx * 5, st.z + nfz * 5, t), hs = waveH(st.x - nfx * 5, st.z - nfz * 5, t),
    hp = waveH(st.x + nfz * 1.6, st.z - nfx * 1.6, t), hq = waveH(st.x - nfz * 1.6, st.z + nfx * 1.6, t);
  const sp = Math.hypot(st.vx, st.vz), spN = sp * 1.55;
  const ty = (hb + hs + hp + hq) / 4 + Math.min(sp / 9, 1) * .1 + Math.sin(t * .9) * .03,
    tp = -Math.atan((hb - hs) / 10) - Math.min(Math.max(vf, 0) / 9, 1) * .03 + Math.sin(t * .7) * .006,
    tr = -Math.atan((hp - hq) / 3.2) + st.steer * .06 * Math.min(sp / 7, 1) + Math.sin(t * .55) * .01;
  const k = Math.min(1, dt * 2.2); st.y += (ty - st.y) * k; st.pitch += (tp - st.pitch) * k; st.roll += (tr - st.roll) * k;
  boat.position.set(st.x, st.y, st.z); boat.rotation.set(st.pitch, st.hd, st.roll, 'YXZ');
  boatU.set(st.x, st.z, nfx, nfz);
  // angler: calm idle (breathing, looking around, rod bob)
  updateAngler(t);
  // spray
  sprayStep(dt, sp, nfx, nfz);
  // birds
  birdsStep(t);
  // camera
  if (window.__camOverride) { const c = window.__camOverride; camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); }
  else if (hv) {
    // helm view: eyes at the bow, horizon kept steady (only a hint of the boat's rocking)
    if (!lookP) { st.headYaw *= Math.exp(-.45 * dt); st.headPitch *= Math.exp(-.45 * dt); }
    hEu.set(st.pitch * .35, st.hd, st.roll * .3, 'YXZ'); hQ.setFromEuler(hEu);
    camera.position.set(0, 2.95 + Math.sin(t * 1.1) * .012, 3.78).applyQuaternion(hQ).add(boat.position);
    camera.rotation.set(-.04 + st.headPitch + st.pitch * .3, st.hd + Math.PI + st.headYaw, -st.roll * .25, 'YXZ');
  } else {
  if (!lookP) { if (manual && Math.abs(st.thr) > .1) st.camYaw *= Math.exp(-1.2 * dt); else if (S.cruise && !manual) st.camYaw += dt * .03; }
  const cy = st.hd + st.camYaw;
  camT.set(st.x - Math.sin(cy) * 23, st.y + 8.5 + Math.min(sp / 9, 1) * .8, st.z - Math.cos(cy) * 23);
  camT.y = Math.max(camT.y, H(camT.x, camT.z) + 2);
  camera.position.lerp(camT, 1 - Math.exp(-3.2 * dt));
  look3.set(st.x + nfx * 6, st.y + 2.6, st.z + nfz * 6); camera.lookAt(look3);
  }
  // shadow box follows the boat
  sunL.position.set(st.x + SUN.x * 200, SUN.y * 200, st.z + SUN.z * 200); sunL.target.position.set(st.x, 0, st.z);
  $('kn').textContent = Math.round(sp * 1.944);
  sound.update(spN, st.thr, Math.abs(st.pitch) * 20);
  if (motes.visible) motesStep(dt, t);
  return spN;
}

// ================= frame =================
let fpsN = 0, fpsT = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime; timeU.value = t;
  const sp = step(dt, t);
  if (cycleStep()) { apply(); if (!$('panel').hidden) renderUI(); }   // time of day moved on
  worldStep(dt, t, st);
  simStep(dt, sp);
  renderer.shadowMap.needsUpdate = true;
  water.visible = false; spray.visible = false;
  renderMirrors();
  renderer.setRenderTarget(null); water.visible = true; spray.visible = true;
  composer.render();
  fpsN++; fpsT += dt; if (fpsT > .5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' fps'; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}

apply();
camera.position.set(st.x, 12, st.z + 26);
requestAnimationFrame(frame);

// ================= start + install =================
const go = $('go'); go.disabled = false; $('golabel').textContent = 'drift';
go.onclick = () => {
  const sc = $('start'); sc.style.opacity = 0; sc.style.pointerEvents = 'none'; setTimeout(() => sc.remove(), 900); sound.start(); started = true; apply();
  $('hint').textContent = touch ? 'left side drives · right side looks · or just cruise' : 'wasd to drive · drag to look · or just cruise';
};
let deferred = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('inst').hidden = false; });
$('inst').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $('inst').hidden = true; };
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('./sw.js').catch(() => {});
