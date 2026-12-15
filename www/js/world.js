// Living world: motes, birds, the family camp, deer, morning mist and passing showers.
import * as THREE from 'three';
import { S } from './settings.js';
import { scene, camera, HOR, SUNC, timeU, rainU, mistU, fogDU, GLSL_NOISE, sound } from './core.js';
import { sunL, hemi, curP, onMood } from './sky.js';
import { H } from './terrain.js';

// soft round glow sprite for points (motes, fireflies, spray)
export const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
// floating warm motes of light around the camera (pollen / fireflies)
const MN = 160, mPos = new Float32Array(MN * 3), mSeed = new Float32Array(MN);
for (let i = 0; i < MN; i++) { mPos[i * 3] = (Math.random() - .5) * 60; mPos[i * 3 + 1] = .5 + Math.random() * 8; mPos[i * 3 + 2] = (Math.random() - .5) * 60; mSeed[i] = Math.random() * 100; }
const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
export const motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ map: dotTex, color: 0xffd9a0, size: .12, transparent: true, opacity: .6, depthWrite: false, blending: THREE.AdditiveBlending }));
motes.frustumCulled = false; scene.add(motes);
onMood(P => { motes.material.opacity = P.glow; motes.material.color.setRGB(...P.mcol); motes.material.size = P.msz; });
// motes drift and wrap around the camera
export function motesStep(dt, t) {
  const cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < MN; i++) {
    const j = i * 3, sd = mSeed[i];
    mPos[j] += Math.sin(t * .3 + sd) * dt * .4; mPos[j + 1] += Math.sin(t * .5 + sd * 2) * dt * .15; mPos[j + 2] += Math.cos(t * .27 + sd) * dt * .4;
    if (mPos[j] - cx > 30) mPos[j] -= 60; else if (mPos[j] - cx < -30) mPos[j] += 60;
    if (mPos[j + 2] - cz > 30) mPos[j + 2] -= 60; else if (mPos[j + 2] - cz < -30) mPos[j + 2] += 60;
  }
  mGeo.attributes.position.needsUpdate = true;
}

// ---- birds ----
export const birds = [];
{
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .28, 0, 0, -.22, 1.15, 0, -.12], 3)); wg.computeVertexNormals();
  const bm = new THREE.MeshBasicMaterial({ color: 0x1d2125, side: THREE.DoubleSide });
  const flocks = [[30, -120, 55, 30], [-80, 30, 70, 38]];
  for (let i = 0; i < 10; i++) {
    const [cx, cz, r, h] = flocks[i % 2], g = new THREE.Group(), wr = new THREE.Mesh(wg, bm), wl = new THREE.Mesh(wg, bm);
    wl.scale.x = -1; g.add(wr, wl); g.add(new THREE.Mesh(new THREE.BoxGeometry(.14, .12, .6), bm)); g.scale.setScalar(1.3); scene.add(g);
    birds.push({ g, wr, wl, cx, cz, r: r + (i * 7 % 20), h: h + (i * 5 % 9), sp: .12 + (i % 3) * .02, ph: i * .55 });
  }
}
export function birdsStep(t) {
  for (const b of birds) {
    const a = t * b.sp + b.ph, glide = Math.sin(t * .7 + b.ph * 3) > .3;
    b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(a * 2) * 2, b.cz + Math.sin(a) * b.r);
    b.g.rotation.set(0, -a, glide ? .25 : .15);
    const fl = glide ? .08 : Math.sin(t * 9 + b.ph * 4) * .7; b.wr.rotation.z = fl; b.wl.rotation.z = -fl;
  }
}

// ---- living world: family camp, deer, mist, showers ----
const FB_GLSL = `float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.07+vec2(13.1,7.7);a*=.5;}return s;}`;
function mkLimb(parent, a, b, r, m) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(.01, L - 2 * r), 4, 8), m);
  o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); o.castShadow = true; parent.add(o); return o;
}
const stdM = (c, r = .85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// find a gentle shore spot near a preferred angle: the water edge and a flat spot a few metres inland
function findShore(a0, spread, inlandH) {
  let best = null;
  for (let a = a0 - spread; a <= a0 + spread; a += .02) {
    const dx = Math.cos(a), dz = Math.sin(a); let edge = null;
    for (let r = 150; r < 420; r += .5) {
      const h = H(dx * r, dz * r);
      if (!edge && h > -.05) edge = r;
      if (edge && h > inlandH) {
        const x = dx * r, z = dz * r; let v = 0;
        for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) v += Math.abs(H(x + ox, z + oz) - h);
        const score = v + Math.abs(a - a0) * 2 + (r - edge) * .05;
        if (!best || score < best.score) best = { score, a, edge: [dx * edge, dz * edge], spot: [x, z], dir: [dx, dz] };
        break;
      }
    }
  }
  return best;
}
const world = { camp: findShore(Math.atan2(-1, -.55), .7, 1.6), deer: null };
world.deer = findShore(world.camp.a + Math.PI, .8, .9);

// ---- family camp ----
const camp = new THREE.Group(); scene.add(camp);
const fire = { flames: [], people: [] };
{
  const C = world.camp, [fx, fz] = C.spot, [ox, oz] = C.dir, fy = H(fx, fz);
  camp.position.set(fx, fy, fz); camp.rotation.y = Math.atan2(-ox, -oz);   // local +Z faces the lake
  const stone = stdM(0x6f6a63, .95);
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, m = new THREE.Mesh(new THREE.DodecahedronGeometry(.16, 0), stone); m.position.set(Math.cos(a) * .55, .06, Math.sin(a) * .55); m.rotation.set(i, i * 2, 0); m.castShadow = true; camp.add(m); }
  const bark = stdM(0x4a3222, .9), ash = stdM(0x2a2522, 1);
  for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .8, 6), bark); l.rotation.z = Math.PI / 2 - .5; l.rotation.y = i * Math.PI / 2; l.position.y = .18; camp.add(l); }
  const bed = new THREE.Mesh(new THREE.CircleGeometry(.45, 16), ash); bed.rotation.x = -Math.PI / 2; bed.position.y = .02; camp.add(bed);
  const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  [[.32, .9, 0xff5a10, .8], [.24, .75, 0xff9a2a, .85], [.14, .55, 0xffe07a, .9]].forEach(([r, h, c, o], i) => {
    for (let k = 0; k < 3; k++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(r * (1 - k * .2), h, 7, 1, true), fm(c, o));
      f.position.set(Math.cos(k * 2.1) * .08, h / 2 + .1, Math.sin(k * 2.1) * .08); f.userData = { h, ph: i * 3 + k * 1.7 }; camp.add(f); fire.flames.push(f);
    }
  });
  fire.light = new THREE.PointLight(0xff8a3a, 0, 24, 2); fire.light.position.set(0, .9, 0); camp.add(fire.light);
  const EN = 50; fire.ePos = new Float32Array(EN * 3); fire.eVel = new Float32Array(EN * 3); fire.eLife = new Float32Array(EN);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(fire.ePos, 3)); fire.eGeo = eg;
  fire.embers = new THREE.Points(eg, new THREE.PointsMaterial({ map: dotTex, color: 0xffa040, size: .14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); fire.embers.frustumCulled = false; camp.add(fire.embers);
  const SN2 = 24; fire.sPos = new Float32Array(SN2 * 3); fire.sLife = new Float32Array(SN2).map(() => Math.random() * 6);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(fire.sPos, 3)); fire.sGeo = sg;
  fire.smoke = new THREE.Points(sg, new THREE.PointsMaterial({ map: dotTex, color: 0x9a9690, size: 2.2, transparent: true, opacity: .22, depthWrite: false })); fire.smoke.frustumCulled = false; camp.add(fire.smoke);
  // logs to sit on and the family (two adults, two kids), all facing the fire
  const seats = [[-1.7, .3, 1, 0x5d7f68], [-.6, -1.6, 1, 0xb8533c], [1.1, -1.3, .72, 0x4f6d8f], [1.75, .4, .7, 0xd9a441]];
  const skin = [stdM(0xc68b66), stdM(0x9c6a4a), stdM(0xb47a58), stdM(0xd39b76)], pants = stdM(0x2f3d52), hair = stdM(0x221a15);
  seats.forEach(([x, z, sc, shirtC], i) => {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(.16, .17, 1.1, 8), bark); log.rotation.order = 'YXZ'; log.rotation.set(0, Math.atan2(x, z) + Math.PI / 2, Math.PI / 2); log.position.set(x * 1.12, .16, z * 1.12); log.castShadow = true; camp.add(log);
    const p = new THREE.Group(); p.position.set(x, .3, z); p.rotation.y = Math.atan2(-x, -z); p.scale.setScalar(sc); camp.add(p);
    const shirt = stdM(shirtC), body = new THREE.Group(); body.rotation.x = .1; p.add(body);
    mkLimb(body, [0, .1, 0], [0, .5, 0], .17, shirt);
    for (const sd of [-1, 1]) {
      mkLimb(p, [sd * .1, .05, .02], [sd * .11, .06, .38], .08, pants); mkLimb(p, [sd * .11, .05, .4], [sd * .12, -.28, .45], .065, pants);
      mkLimb(body, [sd * .19, .52, 0], [sd * .13, .36, .22], .055, shirt); mkLimb(body, [sd * .13, .36, .22], [sd * .08, .42, .48], .048, skin[i]);
    }
    const head = new THREE.Group(); head.position.set(0, .78, 0); body.add(head);
    const hm = new THREE.Mesh(new THREE.SphereGeometry(.13, 14, 10), skin[i]); hm.castShadow = true; head.add(hm);
    const hr = new THREE.Mesh(new THREE.SphereGeometry(.135, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair); hr.position.y = .015; hr.rotation.x = -.25; head.add(hr);
    fire.people.push({ body, head, ph: i * 1.9 });
  });
  // tent behind the family
  const tri = new THREE.Shape(); tri.moveTo(-1.25, 0); tri.lineTo(1.25, 0); tri.lineTo(0, 1.7); tri.lineTo(-1.25, 0);
  const tg2 = new THREE.ExtrudeGeometry(tri, { depth: 2.6, bevelEnabled: false }); tg2.translate(0, 0, -1.3);
  const tent = new THREE.Mesh(tg2, new THREE.MeshStandardMaterial({ color: 0xc8662e, roughness: .9, side: THREE.DoubleSide })); tent.position.set(0, 0, -4.2); tent.castShadow = tent.receiveShadow = true; camp.add(tent);
  const dsh = new THREE.Shape(); dsh.moveTo(-.5, 0); dsh.lineTo(.5, 0); dsh.lineTo(0, 1.1); dsh.lineTo(-.5, 0);
  const door = new THREE.Mesh(new THREE.ShapeGeometry(dsh), stdM(0x2a1d16)); door.position.set(0, .01, -2.89); camp.add(door);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, .18, 8), new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffa24a, emissiveIntensity: 1.5 })); lamp.position.set(1.4, .1, -2.7); camp.add(lamp); fire.lamp = lamp;
  camp.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) o.receiveShadow = true; });
}

// ---- deer on the opposite shore ----
const deers = [];
{
  const D = world.deer, [ex, ez] = D.edge, [dx, dz] = D.dir, px = -dz, pz = dx;
  const fur = stdM(0x8b5a33, .9), dark = stdM(0x4e3220, .9), lightF = stdM(0xd9c3a3, .9), antM = stdM(0x7a6650, .8);
  for (let i = 0; i < 3; i++) {
    const lat = (i - 1) * 3.2;
    const water = [ex - dx * 1.2 + px * lat, ez - dz * 1.2 + pz * lat], forest = [ex + dx * 20 + px * (lat * 1.6), ez + dz * 20 + pz * (lat * 1.6)];
    const g = new THREE.Group(); scene.add(g); const body = new THREE.Group(); g.add(body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.25, .7, 4, 10), fur); torso.rotation.x = Math.PI / 2; torso.position.y = .95; body.add(torso);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(.06, .16, 6), lightF); tail.position.set(0, 1.05, -.6); tail.rotation.x = -2.4; body.add(tail);
    const neck = new THREE.Group(); neck.position.set(0, 1.05, .42); body.add(neck);
    mkLimb(neck, [0, 0, 0], [0, .55, .2], .09, fur);
    const head = new THREE.Group(); head.position.set(0, .6, .24); neck.add(head);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(.16, .17, .3), fur); hd.position.z = .06; head.add(hd);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .12), dark); snout.position.set(0, -.03, .24); head.add(snout);
    for (const sd of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.05, .16, 5), fur); ear.position.set(sd * .1, .12, -.04); ear.rotation.z = -sd * .7; head.add(ear);
      if (i === 0) { mkLimb(head, [sd * .05, .08, -.02], [sd * .16, .42, -.1], .015, antM); mkLimb(head, [sd * .12, .3, -.08], [sd * .2, .4, .08], .012, antM); }
    }
    const legs = [];
    for (const [lx, lz] of [[-.13, .38], [.13, .38], [-.13, -.4], [.13, -.4]]) { const lg = new THREE.Group(); lg.position.set(lx, .9, lz); body.add(lg); mkLimb(lg, [0, 0, 0], [0, -.88, 0], .045, dark); legs.push(lg); }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.scale.setScalar(.95 + i * .08);
    const start = i === 1 ? water : forest;
    deers.push({ g, body, neck, head, legs, x: start[0], z: start[1], hd: Math.atan2(-dx, -dz), water, forest, state: i === 1 ? 'drink' : 'graze', timer: 4 + i * 5, ph: i, spd: 0, alert: 0 });
  }
}

// ---- morning mist: soft noisy sheets at a few heights, following the camera ----
const mistLayers = [];
{
  const geo = new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2);
  [.4, 1, 1.8, 2.8, 4, 5.6, 7.5].forEach((h, i) => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: timeU, uMist: mistU, uFog: { value: HOR }, uSunCol: { value: SUNC }, uLayer: { value: i } },
      vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uTime,uMist,uLayer;uniform vec3 uFog,uSunCol;varying vec3 vW;${GLSL_NOISE}${FB_GLSL}
      void main(){float d=length(vW.xz-cameraPosition.xz);vec2 p=vW.xz*.011+vec2(uTime*.010,uTime*.006)+uLayer*3.7;float n=fb(p);
      float a=uMist*smoothstep(.36,.72,n)*smoothstep(5.,40.,d)*(1.-smoothstep(380.,500.,d))*(.15-uLayer*.015);
      gl_FragColor=vec4(uFog*1.08+uSunCol*.06,a);}`
    }));
    m.position.y = h; m.frustumCulled = false; m.renderOrder = 2; scene.add(m); mistLayers.push(m);
  });
}

// ---- passing showers ----
const RN = 1400, rPos = new Float32Array(RN * 6);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xc8d3da, transparent: true, opacity: 0, depthWrite: false }));
rainLines.frustumCulled = false; rainLines.visible = false; scene.add(rainLines);
for (let i = 0; i < RN; i++) { rPos[i * 6] = (Math.random() - .5) * 80; rPos[i * 6 + 1] = Math.random() * 30; rPos[i * 6 + 2] = (Math.random() - .5) * 80; }
const shower = { amt: 0, target: 0, end: 0, next: performance.now() / 1000 + 120 + Math.random() * 120 };

// st is the boat state (the deer bolt when it comes near)
export function worldStep(dt, t, st) {
  const now = performance.now() / 1000;
  if (!S.rain) shower.target = 0;
  else if (!shower.target && now > shower.next) { shower.target = 1; shower.end = now + 40 + Math.random() * 45; }
  else if (shower.target && now > shower.end) { shower.target = 0; shower.next = now + 240 + Math.random() * 300; }
  shower.amt += Math.max(-dt / 8, Math.min(dt / 8, shower.target - shower.amt));
  const ra = shower.amt; rainU.value = ra;
  const mt = S.mist && curP ? curP.mist : 0; mistU.value += (mt - mistU.value) * Math.min(1, dt * .3);
  for (const m of mistLayers) { m.visible = mistU.value > .01; m.position.x = camera.position.x; m.position.z = camera.position.z; }
  if (curP) {
    sunL.intensity = curP.li * (1 - .55 * ra); hemi.intensity = curP.hemi * (1 - .2 * ra);
    const dens = curP.fog + mistU.value * .0022 + ra * .0024; scene.fog.density = dens; fogDU.value = dens;
    motes.material.opacity = curP.glow * (1 - ra);
  }
  rainLines.visible = ra > .01;
  if (rainLines.visible) {
    rainLines.material.opacity = .5 * ra; const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < RN; i++) {
      const j = i * 6; rPos[j + 1] -= 24 * dt;
      if (rPos[j + 1] < -.2 || Math.abs(rPos[j] - cx) > 40 || Math.abs(rPos[j + 2] - cz) > 40) { rPos[j] = cx + (Math.random() - .5) * 80; rPos[j + 2] = cz + (Math.random() - .5) * 80; rPos[j + 1] = cy + 4 + Math.random() * 24; }
      rPos[j + 3] = rPos[j] + .1; rPos[j + 4] = rPos[j + 1] + 1.0; rPos[j + 5] = rPos[j + 2];
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  camp.visible = !!S.camp;
  let fireVol = 0;
  if (camp.visible) {
    const nightK = curP ? curP.night : 0, glowK = .35 + nightK * 1.4;
    fire.light.intensity = (6 + 2.5 * Math.sin(t * 9.3) + 1.5 * Math.sin(t * 23.1)) * glowK * (1 - .4 * ra);
    for (const f of fire.flames) { const u = f.userData; f.scale.set(1 + .15 * Math.sin(t * 11 + u.ph), 1 + .35 * Math.sin(t * 13.7 + u.ph) + .15 * Math.sin(t * 29 + u.ph), 1); f.position.y = u.h * f.scale.y / 2 + .1; f.rotation.y = t * .8 + u.ph; }
    fire.lamp.material.emissiveIntensity = .4 + nightK * 2.5;
    for (let i = 0; i < 50; i++) {
      const j = i * 3; fire.eLife[i] -= dt;
      if (fire.eLife[i] <= 0) { fire.ePos[j] = (Math.random() - .5) * .3; fire.ePos[j + 1] = .3; fire.ePos[j + 2] = (Math.random() - .5) * .3; fire.eVel[j] = (Math.random() - .5) * .3; fire.eVel[j + 1] = .8 + Math.random() * 1.2; fire.eVel[j + 2] = (Math.random() - .5) * .3; fire.eLife[i] = .8 + Math.random() * 1.6; }
      fire.ePos[j] += (fire.eVel[j] + Math.sin(t * 3 + i) * .2) * dt; fire.ePos[j + 1] += fire.eVel[j + 1] * dt; fire.ePos[j + 2] += fire.eVel[j + 2] * dt;
    }
    fire.eGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < 24; i++) {
      const j = i * 3; fire.sLife[i] += dt; if (fire.sLife[i] > 6) fire.sLife[i] = 0; const u = fire.sLife[i];
      fire.sPos[j] = Math.sin(i * 7.1 + u * .6) * .3 + u * .25; fire.sPos[j + 1] = 1.2 + u * .9; fire.sPos[j + 2] = Math.cos(i * 3.3 + u * .5) * .3;
    }
    fire.sGeo.attributes.position.needsUpdate = true;
    for (const p of fire.people) { p.body.scale.y = 1 + Math.sin(t * 1.4 + p.ph) * .012; p.head.rotation.y = Math.sin(t * .25 + p.ph) * .45; p.head.rotation.x = Math.sin(t * .4 + p.ph * 2) * .08; p.body.rotation.x = .1 + Math.sin(t * .3 + p.ph) * .04; }
    fireVol = Math.max(0, 1 - camp.position.distanceTo(camera.position) / 140) ** 2;
  }
  for (const d of deers) {
    d.g.visible = !!S.deer; if (!S.deer) continue;
    const bd = Math.hypot(st.x - d.x, st.z - d.z);
    if (bd < 45 && d.state !== 'flee' && d.state !== 'toForest') { d.state = 'flee'; d.alert = 1.2; }
    let tgt = null, sp = 0, neckT = .15, pitchT = 0;
    if (d.state === 'toWater') { tgt = d.water; sp = .8; }
    else if (d.state === 'toForest') { tgt = d.forest; sp = .8; }
    else if (d.state === 'flee') { if (d.alert > 0) { d.alert -= dt; neckT = -.2; } else { tgt = d.forest; sp = 2.6; } }
    else if (d.state === 'drink') { neckT = 2.05 - (Math.sin(t * .7 + d.ph * 3) > .85 ? 1.6 : 0); pitchT = .2; d.timer -= dt; if (d.timer < 0) d.state = 'toForest'; }
    else if (d.state === 'graze') { neckT = 1.7 + Math.sin(t * .9 + d.ph) * .2; pitchT = .1; d.timer -= dt; if (d.timer < 0 && bd > 70) d.state = 'toWater'; }
    if (tgt) {
      const dx = tgt[0] - d.x, dz = tgt[1] - d.z, l = Math.hypot(dx, dz);
      if (l < .5) { const fled = d.state === 'flee'; if (d.state === 'toWater') { d.state = 'drink'; d.timer = 9 + Math.random() * 8; } else { d.state = 'graze'; d.timer = (fled ? 25 : 10) + Math.random() * 12; } }
      else { let da = Math.atan2(dx, dz) - d.hd; da = Math.atan2(Math.sin(da), Math.cos(da)); d.hd += da * Math.min(1, dt * 2.5); d.spd += (sp - d.spd) * Math.min(1, dt * 2); d.x += Math.sin(d.hd) * d.spd * dt; d.z += Math.cos(d.hd) * d.spd * dt; }
    } else d.spd *= Math.exp(-dt * 4);
    d.ph += dt * d.spd * 3.6;
    d.legs.forEach((lg, k) => { lg.rotation.x = Math.sin(d.ph + (k === 0 || k === 3 ? 0 : Math.PI)) * Math.min(.55, d.spd * .5); });
    d.neck.rotation.x += (neckT - d.neck.rotation.x) * Math.min(1, dt * 2); d.body.rotation.x += (pitchT - d.body.rotation.x) * Math.min(1, dt * 2);
    d.g.position.set(d.x, Math.max(H(d.x, d.z), -.1), d.z); d.g.rotation.y = d.hd;
  }
  sound.world(ra, fireVol);
}
window.__world = { camp: () => camp.position.toArray(), deer: () => deers.map(d => [d.x, d.g.position.y, d.z, d.state]), rain: v => { shower.target = v; shower.amt = v; shower.end = performance.now() / 1000 + 60; } };
