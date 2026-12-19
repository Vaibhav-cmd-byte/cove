// A small waterfall in a rock gorge above the lake road. The stream slips under the road and runs down to the lake.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadAt, roadNear, FALLS, H, hash } from './terrain-height.js';
import { aboveWater } from '../core/perf.js';

export function createWaterfall({ scene, bedAt, road, obst, noise, dotTex, timeU }) {
  const S0 = road.alongOf(FALLS.a), base = roadAt(FALLS.a), Y = base.y, TOP = Y + FALLS.h;
  const at = (u, v) => roadAt(road.angleAt(S0 + u), v);                    // u: metres along the road, v: metres up the hill
  const G = new THREE.Group(); scene.add(G);
  const solid = (u, v, r) => { const p = at(u, v); obst.push({ x: p.x, z: p.z, r, m: { count: 1, userData: {} }, i: 0, fixed: true }); };

  // ---- rocks: a stepped wall behind the water, shoulders on both sides, boulders round the pool ----
  const rocks = [], c = new THREE.Color(), o = new THREE.Object3D(); let n = 0;
  const rock = (u, v, y, s, sy = 1) => {
    const k = n++, g = new THREE.DodecahedronGeometry(1, 1), p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const q = .78 + .42 * hash(Math.round(p.getX(i) * 90) * 13 + k * 7, Math.round(p.getY(i) * 90) * 31 + Math.round(p.getZ(i) * 90)); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q); }
    const w = at(u, v); o.position.set(w.x, y, w.z); o.rotation.set(hash(k, 1) * .7, hash(k, 2) * 6.28, hash(k, 3) * .7); o.scale.set(s, s * sy, s); o.updateMatrix(); g.applyMatrix4(o.matrix); g.computeVertexNormals();
    const t = .13 + hash(k, 4) * .09, N = g.attributes.normal;
    for (let i = 0; i < p.count; i += 3) { const moss = N.getY(i) > .62 && hash(k + i, 5) > .3, f = .85 + .3 * hash(i, k); for (let j = 0; j < 3; j++) { moss ? c.setRGB(.085 * f, .135 * f, .045 * f) : c.setRGB(t * f, t * .96 * f, t * .88 * f); c.toArray(col, (i + j) * 3); } }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); rocks.push(g);
  };
  for (let y = 0; y < FALLS.h + .5; y += 2.1) for (let u = -13; u <= 13; u += 2.6) {
    const e = Math.abs(u), j = hash(u * 10 + 200, y * 10), back = 26.4 + y * .2 + (e < 2.5 ? .9 : 0) - Math.max(0, e - 5) * .55;
    if (y > FALLS.h - 1.2 && e < 2.4) continue;
    let v = back + j * .7; for (let k = 0; k < 24 && !(e < 3.5 && v < 23.6); k++) { const p = at(u, v); if (bedAt(p.x, p.z) < Y + y + .5) break; v -= .45; }   // always in front of the bank, so no grass shows through
    rock(u + (j - .5) * 1.1, v, Y + y + (j - .5) * .7, 1.75 + j * .8, .85);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) rock(s * (2.9 + hash(i, 8) * .5), 27.4 + i * 1.5, TOP + .15 - i * .1, 1 + hash(i, 9) * .5);
  for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283, u = Math.cos(a) * 7.2, v = 17.6 + Math.sin(a) * 6.2; if (v < 13.2 && Math.abs(u) < 2.1) continue; const s = .45 + hash(i, 21) * .75; rock(u, v, Y + .02, s, .8); if (v < 23) solid(u, v, s * .8); }
  for (const s of [-1, 1]) for (let v = 11; v > -27; v -= 1.15) { if (Math.abs(v) < 5.9) continue; const u = s * (1.25 + hash(v * 9 + 300, s + 4) * .5), p = at(u, v), q = .2 + hash(v * 7 + 300, s + 6) * .3; if (bedAt(p.x, p.z) > -.4) rock(u, v, bedAt(p.x, p.z) + q * .2, q, .7); }
  // the little stone bridge: a low wall on each side of the road, over a dark arch
  for (const v of [5.25, -5.25]) for (let u = -2.3; u <= 2.31; u += .62) { rock(u, v, Y + .34, .42, 1.05); solid(u, v, .42); }
  for (const u of [-8, -4, 0, 4, 8]) solid(u, 25.4 - Math.max(0, Math.abs(u) - 5) * .5, 2.1);
  solid(0, 17.8, 5.2);
  const wall = new THREE.Mesh(mergeGeometries(rocks), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, flatShading: true })); wall.castShadow = wall.receiveShadow = true; G.add(wall);

  // ---- moving water: one material for the stream, the fall and the pool ----
  const wet = kind => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: kind ? .42 : .95, envMapIntensity: .55, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.customProgramCacheKey = () => 'falls' + kind;
    m.onBeforeCompile = s => {
      s.uniforms.uT = timeU; s.vertexShader = 'attribute vec2 aR;varying vec2 vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR;');
      s.fragmentShader = `uniform float uT;varying vec2 vR;${noise}\n` + s.fragmentShader.replace('#include <color_fragment>', [
        `#include <color_fragment>
        float e=1.-abs(vR.x),n1=vn(vec2(vR.x*7.,vR.y*.55-uT*3.4)),n2=vn(vec2(vR.x*19.+4.,vR.y*1.3-uT*5.2)),st=n1*.62+n2*.38;   // long falling strands
        float a=smoothstep(.0,.34,e+(n2-.5)*.4)*(.5+.5*smoothstep(.22,.55,st));
        diffuseColor=vec4(mix(vec3(.08,.21,.25),vec3(.62,.68,.70),smoothstep(.30,.68,st)),a*.95);`,
        `#include <color_fragment>
        float e=1.-abs(vR.x),r=vn(vec2(vR.x*3.,vR.y*1.1-uT*1.5)),q=vn(vec2(vR.x*8.+3.,vR.y*2.6-uT*2.3));
        diffuseColor=vec4(mix(vec3(.10,.24,.24),vec3(.46,.53,.53),smoothstep(.62,.86,r*.55+q*.45)),smoothstep(0.,.3,e+(q-.5)*.35)*.86);`,
        `#include <color_fragment>
        float d=length(vR),n3=vn(vR*9.+vec2(uT*.5,-uT*.7)),n4=vn(vR*21.-vec2(uT*.9,uT*.4)),f=length((vR-vec2(0.,.56))*vec2(.8,1.));   // foam where the fall lands, rings moving out
        float foam=smoothstep(.62,.08,f+(n4-.5)*.28)+.4*smoothstep(.86,1.,sin((f-uT*.22)*34.)*.5+.5)*smoothstep(1.1,.35,f)*n3;
        diffuseColor=vec4(mix(mix(vec3(.02,.12,.13),vec3(.05,.19,.19),n3),vec3(.50,.56,.57),clamp(foam,0.,1.)),smoothstep(1.,.86,d+(n3-.5)*.1)*.93);`][kind]);
    };
    return m;
  };
  const sheet = (path, cols, w, mat) => {   // path: [u, v, y]...; w(t): half width
    const P = [], U = [], I = []; let run = 0;
    path.forEach(([u, v, y], i) => { if (i) run += Math.hypot(v - path[i - 1][1], y - path[i - 1][2]); for (let j = 0; j <= cols; j++) { const k = j / cols * 2 - 1, q = at(u + k * w(i / (path.length - 1)), v); P.push(q.x, y - (mat === fallM ? k * k * .12 : 0), q.z); U.push(k, run); if (i && j) { const a = (i - 1) * (cols + 1) + j - 1, b = a + cols + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = 3; G.add(m); return m;
  };
  const fallM = wet(0), streamM = wet(1), poolM = wet(2), path = [];
  for (let i = 0; i <= 5; i++) path.push([0, 31.5 - i * .9, TOP + .25 - i * .02]);
  for (let i = 1; i <= 26; i++) { const k = i / 26; path.push([0, 27 - 3.6 * Math.sqrt(k) - 2.5 * k, TOP + .13 - (FALLS.h + .1) * k ** 1.25]); }
  sheet(path, 8, t => 1.35 + t * .75, fallM);
  const down = (a, b, y) => { const L = []; for (let v = a; v >= b; v -= .5) { const p = at(0, v), h = y == null ? bedAt(p.x, p.z) + .07 : Math.max(y, bedAt(p.x, p.z) + .05); L.push([Math.sin(v * .35) * .12, v, h]); if (h < -.05) break; } sheet(L, 5, () => 1.15, streamM); };
  down(13.4, 5.2, Y - .06); down(-5.2, -34);
  { const g = new THREE.CircleGeometry(1, 40), p = g.attributes.position, U = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = at(x * 7, 17.6 + y * 6); U.push(x, y); p.setXYZ(i, q.x, Y - .03, q.z); } g.setAttribute('aR', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); for (let i = 0; i < p.count; i++) g.attributes.normal.setXYZ(i, 0, 1, 0); const m = new THREE.Mesh(g, poolM); m.renderOrder = 2; m.receiveShadow = true; G.add(m); }
  // spray drifting off the foot of the fall
  const mist = []; for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: 0xe6f1f2, transparent: true, opacity: 0, depthWrite: false })); s.renderOrder = 4; G.add(s); mist.push(s); }
  aboveWater(G);

  const foot = at(0, 20.6), mid = at(0, 12); let gain = null, next = 0;
  return {
    group: G, x: foot.x, z: foot.z, y: Y, view: at(-3, 7.2), clear: { x: mid.x, z: mid.z },
    update(t, eye, sound, lit) {
      const d = Math.hypot(eye.x - foot.x, eye.z - foot.z), near = d < 170;
      for (let i = 0; i < mist.length; i++) { const s = mist[i]; s.visible = near; if (!near) continue; const k = (t * .16 + i / mist.length) % 1, q = i * 2.4; s.position.set(foot.x + Math.cos(q) * (1 + k * 2.4), Y + .5 + k * 2.8, foot.z + Math.sin(q) * (1 + k * 2.4)); s.scale.setScalar(2.4 + k * 3.6); s.material.opacity = Math.sin(k * 3.1416) * .10 * lit; }
      if (t > next && sound.ctx && sound.nat && sound.white) {   // a soft rush that grows as you come closer
        next = t + .2; const C = sound.ctx;
        if (!gain) { const s = C.createBufferSource(), lp = C.createBiquadFilter(), hp = C.createBiquadFilter(); s.buffer = sound.white; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 1500; hp.type = 'highpass'; hp.frequency.value = 180; gain = C.createGain(); gain.gain.value = 0; s.connect(hp).connect(lp).connect(gain).connect(sound.nat); s.start(); }
        gain.gain.setTargetAtTime(d > 130 ? 0 : .13 / (1 + (d / 13) ** 2) * (1 - d / 130), C.currentTime, .4);
      }
    },
  };
}
