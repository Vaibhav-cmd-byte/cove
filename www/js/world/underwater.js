// Everything you see when you look down through the water: stones, weed, and fish that drift around you and
// slip away from the hull. It all lives on its own layer, drawn only in the "look through the water" pass.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, noise } from './terrain-height.js';
import { splitInstances } from '../core/perf.js';
import { DU, DIVE_GLSL, DIVE_NOISE, MOSSY } from './diving-view.js';

export const UNDER = 2;

export const CAUSTICS = `
float caus(vec2 p,float t){vec2 i=p;float c=1.,inten=.005;for(int n=0;n<4;n++){float tt=t*(1.-(3.5/float(n+1)));i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));c+=1./length(vec2(p.x/(sin(i.x+tt)/inten),p.y/(cos(i.y+tt)/inten)));}c/=4.;c=1.17-pow(c,1.4);return pow(abs(c),8.);}
vec3 bedLight(vec3 w,vec3 alb,float t,float night,float fill){float dep=max(-w.y,0.);
 float cs=clamp(caus(mod((w.xz+w.y*vec2(.7,-.5))*.36,6.28318)-250.,t*.6),0.,1.);
 vec3 c=mix(vec3(.85,1.,.92),vec3(.10,.50,.62),night)*cs*(1.-night*.45)*exp(-dep*.07)*smoothstep(0.,.6,dep);
 return c*(.12+alb*2.2)+alb*mix(vec3(.80,1.,1.),vec3(.05,.34,.42),night)*fill*smoothstep(0.,1.,dep);}
`;

export function createUnderwater({ scene, bedAt, timeU, nightU, fillU, tintU }) {
  let sd = 4242; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const all = [], statics = [], o = new THREE.Object3D(), c = new THREE.Color();
  const add = m => { m.layers.set(UNDER); scene.add(m); all.push(m); return m; };

  // a light material that catches the same dancing light as the lake bed
  // dive: extra code for when your eyes are under water too (change colour `a`, normal `n`, light-through `tr`, shine `gl`)
  function lit(key, opts, vert = '', glow = '0.', dive = '') {
    const m = new THREE.MeshLambertMaterial(opts);
    m.customProgramCacheKey = () => 'uw-' + key;
    m.onBeforeCompile = s => {
      s.uniforms.uTime = timeU; s.uniforms.uNight = nightU; s.uniforms.uFill = fillU; s.uniforms.uTint = tintU; Object.assign(s.uniforms, DU);
      s.vertexShader = 'uniform float uTime;varying vec3 vW,vL;\n' + (key === 'fish' ? 'attribute float aPh;\n' : '') + s.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;\n' + vert)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = 'uniform float uTime,uNight,uFill,uTint;varying vec3 vW,vL;\n' + CAUSTICS + DIVE_GLSL + DIVE_NOISE + MOSSY + s.fragmentShader
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(uDive<.5)totalEmissiveRadiance+=bedLight(vW,diffuseColor.rgb,uTime,uNight,uFill)+diffuseColor.rgb*vec3(.35,.9,1.)*uNight*${glow};
        {vec3 tn=mix(vec3(1.),vec3(.30,.74,.90),smoothstep(0.,6.,-vW.y)*uTint);diffuseColor.rgb*=tn;totalEmissiveRadiance*=tn;}`)
        .replace('#include <opaque_fragment>', `if(uDive>.5){vec3 n=normalize((vec4(normal,0.)*viewMatrix).xyz),a=vColor.rgb;float tr=0.,ao=1.,gl=.04;${dive}
          outgoingLight=diveLight(vW,n,a,tr,ao,gl)+a*vec3(.35,.9,1.)*uNight*${glow}*.5;}
          #include <opaque_fragment>`);
    };
    return m;
  }

  // ---- stones: loose ones gathered in fields, with a few big boulders ----
  {
    const geo = (k, det) => {
      const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = noise(v.x * 1.3 + k * 9, v.y * 1.3 + v.z * 1.7 + k) * .26 + noise(v.x * 3 + v.y * 2.1, v.z * 3 + k * 5) * .08;
        v.multiplyScalar(1 + n); p.setXYZ(i, v.x, v.y * .62, v.z);
      }
      // smooth shading: this shape has split vertices, so use directions from the centre, bent by the squash
      const nn = g.attributes.normal; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.y *= 2.1; v.normalize(); nn.setXYZ(i, v.x, v.y, v.z); }
      return g;
    };
    const mat = lit('stone', {}, '', '0.', 'a*=vec3(1.05,.95,.78);mossy(vW,n,a,.95);ao=mix(.3,1.,smoothstep(-.2,.35,vL.y));');
    // pebbles and stones use a lighter shape (80 triangles); only the big boulders get the rounder one (320)
    const bould = new THREE.InstancedMesh(geo(7, 2), mat, 260); let nb = 0;
    for (let k = 0; k < 3; k++) {
      const N = 900, m = new THREE.InstancedMesh(geo(k + 1, 1), mat, N); let n = 0;
      for (let i = 0; i < 40000 && n < N; i++) {
        const x = (r() - .5) * 560, z = (r() - .5) * 560; if (bedAt(x, z) > -1.4) continue;
        if (fbm(x * .022 + 40, z * .022, 2) < .06 && r() > .035) continue;
        const heap = 1 + (r() * 4 | 0), big = r() < .06;
        for (let j = 0; j < heap && n < N; j++) {
          const s = big && !j ? 1.5 + r() * 1.9 : .22 + r() * r() * 1.1, px = x + (j ? (r() - .5) * (big ? 8 : 4) : 0), pz = z + (j ? (r() - .5) * (big ? 8 : 4) : 0), h = bedAt(px, pz);
          if (h + s > -.9) continue;
          o.position.set(px, h + s * .12, pz); o.rotation.set((r() - .5) * .6, r() * 6.28, (r() - .5) * .6); o.scale.set(s * (.8 + r() * .5), s * (.8 + r() * .4), s); o.updateMatrix();
          const g = .16 + r() * .26, w = r() * .05; c.setRGB(g + w, g, g - w * .6);
          if (s > 1.2 && nb < 260) { bould.setMatrixAt(nb, o.matrix); bould.setColorAt(nb++, c); } else { m.setMatrixAt(n, o.matrix); m.setColorAt(n++, c); }
        }
      }
      m.userData.full = n; for (const part of splitInstances(m, 110)) { add(part); statics.push(part); }
    }
    bould.userData.full = nb; for (const part of splitInstances(bould, 110)) { add(part); statics.push(part); }
  }

  // ---- sunken logs: old trunks lying on the bed, greened with moss, a branch or two still reaching up ----
  {
    const parts = [];
    const trunk = new THREE.CylinderGeometry(.22, .3, 1, 9, 4, true).rotateZ(Math.PI / 2);
    { const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + Math.sin(x * 2.3) * .03); } }
    parts.push(trunk);
    for (const [x, a, l] of [[.18, .9, .7], [-.25, -1.1, .55], [.05, 2.4, .45]]) {
      const b = new THREE.CylinderGeometry(.04, .08, l, 6, 1, true).translate(0, l / 2, 0).rotateZ(-.5).rotateY(a).translate(x, .12, 0); parts.push(b);
    }
    const g = mergeGeometries(parts), N = 70, m = new THREE.InstancedMesh(g, lit('log', {}, '', '0.', 'mossy(vec3(vW.x*.9,vW.y*1.6,vW.z*.9),n,a,.9);ao=mix(.35,1.,smoothstep(-.25,.2,vL.y));'), N); let n = 0;
    for (let i = 0; i < 20000 && n < N; i++) {
      const x = (r() - .5) * 540, z = (r() - .5) * 540, h = bedAt(x, z); if (h > -2.4 || h < -14) continue;
      if (fbm(x * .015 + 11, z * .015 - 7, 2) < .12) continue;
      const L = 3 + r() * 6, a = r() * 6.28, hx = Math.cos(a) * L * .5, hz = -Math.sin(a) * L * .5, h1 = bedAt(x + hx, z + hz), h2 = bedAt(x - hx, z - hz);
      if (Math.abs(h1 - h2) > 2.2 || Math.max(h1, h2) > -1.6) continue;
      o.position.set(x, (h1 + h2) / 2 + .16, z); o.rotation.set(0, a, Math.atan2(h1 - h2, L) * .9); o.scale.set(L, .8 + r() * .6, .8 + r() * .6); o.updateMatrix();
      m.setMatrixAt(n, o.matrix); const k = r(); c.setRGB(.20 + k * .08, .19 + k * .1, .11); m.setColorAt(n++, c);
    }
    m.userData.full = n; for (const part of splitInstances(m, 110)) { add(part); statics.push(part); }
  }

  // ---- weed: soft ribbons leaning with the water ----
  {
    const blades = [];
    for (let b = 0; b < 6; b++) {
      const g = new THREE.PlaneGeometry(.09, 1, 1, 4).translate(0, .5, 0), p = g.attributes.position, lean = .15 + r() * .25;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * .85)); p.setZ(i, y * y * lean); p.setY(i, y * (.6 + b * .08)); }
      const a = b * 2.4; g.rotateY(a).translate(Math.cos(a) * .16, 0, Math.sin(a) * .16); blades.push(g);
    }
    const g = mergeGeometries(blades), nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
    const N = 1500, m = new THREE.InstancedMesh(g, lit('weed', { side: THREE.DoubleSide }, `
      {vec3 ip=instanceMatrix[3].xyz;float k=position.y*position.y;transformed.x+=sin(uTime*.9+ip.x*.4+position.y*1.6)*.22*k;transformed.z+=cos(uTime*.7+ip.z*.35+position.y*1.3)*.18*k;}`, '0.', 'tr=.9;ao=mix(.4,1.,smoothstep(0.,.4,vL.y));a*=.6+.8*vL.y;gl=.08;'), N);
    let n = 0;
    for (let i = 0; i < 30000 && n < N; i++) {
      const x = (r() - .5) * 560, z = (r() - .5) * 560, h = bedAt(x, z); if (h > -2 || h < -10 || fbm(x * .03 - 20, z * .03 + 9, 2) < .17) continue;
      for (let j = 0; j < 5 && n < N; j++) {
        const px = x + (r() - .5) * 3.4, pz = z + (r() - .5) * 3.4, y = bedAt(px, pz), s = Math.min(.8 + r() * 1.3, (-y - .7) * .8); if (s < .4) continue;
        o.position.set(px, y - .03, pz); o.rotation.set(0, r() * 6.28, 0); o.scale.set(1.2, s, 1.2); o.updateMatrix(); m.setMatrixAt(n, o.matrix);
        c.setRGB(.05 + r() * .08, .16 + r() * .12, .05 + r() * .03); m.setColorAt(n++, c);
      }
    }
    m.userData.full = n; for (const part of splitInstances(m, 110)) { add(part); statics.push(part); }
  }

  // ---- fish ----
  const fishG = (() => {
    const R = 12, K = 8, pos = [], col = [], idx = [];
    for (let i = 0; i <= R; i++) {
      const u = i / R, z = .5 - u * .84, bulge = Math.pow(Math.sin(Math.PI * Math.pow(u * .93 + .03, .62)), .8), hh = .145 * bulge + .012, ww = .075 * bulge + .006;
      for (let k = 0; k < K; k++) {
        const a = k / K * Math.PI * 2, y = Math.cos(a); pos.push(Math.sin(a) * ww, y * hh, z);
        const t = y * .5 + .5, sh = .34 + .95 * Math.pow(1 - t, .8); col.push(sh, sh, sh * 1.02);
      }
    }
    for (let i = 0; i < R; i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K; idx.push(a, b, a + K, b, b + K, a + K); }
    const fin = (pts, s) => { const b = pos.length / 3; for (const p of pts) { pos.push(...p); col.push(s, s * .8, s * .72); } for (let i = 1; i < pts.length - 1; i++) idx.push(b, b + i, b + i + 1, b, b + i + 1, b + i); };
    fin([[0, 0, -.30], [0, .15, -.52], [0, .03, -.42]], .8); fin([[0, 0, -.30], [0, .03, -.42], [0, -.15, -.52]], .8);          // forked tail
    fin([[0, .12, .1], [0, .22, -.02], [0, .1, -.16]], .6); fin([[0, -.1, -.08], [0, -.17, -.17], [0, -.06, -.2]], .7);             // back and belly fins
    for (const s of [-1, 1]) fin([[s * .06, -.03, .2], [s * .19, -.07, .07], [s * .06, -.05, .1]], .75);                              // side fins, what you notice from above
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  })();
  // [how many, length in m, colour, how spread out, cruising speed]
  const KINDS = [
    [26, .72, [.62, .70, .74], 2.6, 1.5], [9, 1.15, [.72, .52, .40], 3.4, 1.0], [22, .75, [.80, .74, .50], 2.8, 1.4],
    [4, 1.7, [.95, .62, .18], 4.5, .85], [8, 1.25, [.50, .58, .52], 4, .9], [24, .7, [.62, .70, .74], 3, 1.6], [3, 1.9, [.95, .62, .18], 6, .8],
  ];
  const NF = KINDS.reduce((a, k) => a + k[0], 0), aPh = new THREE.InstancedBufferAttribute(new Float32Array(NF), 1).setUsage(THREE.DynamicDrawUsage); fishG.setAttribute('aPh', aPh);
  const FM = new THREE.InstancedMesh(fishG, lit('fish', { vertexColors: true, side: THREE.DoubleSide }, `
    {float tl=smoothstep(.35,-.5,position.z);transformed.x+=sin(aPh+position.z*5.)*.11*tl*tl+sin(aPh+1.)*.012;}`, '.22', `
    float warm=vColor.b/max(vColor.r,.01),sd=smoothstep(.02,.11,vL.y),bd=smoothstep(-.02,-.10,vL.y);
    a=mix(a*1.25,a*vec3(.28,.36,.22),sd);a=mix(a,vec3(.80,.80,.70),bd*.75);   // dark back, pale belly
    if(warm>.5&&warm<.8&&vL.z>-.3&&vL.z<.3)a*=1.-.6*smoothstep(.15,.8,sin(vL.z*44.+sin(vL.y*30.)))*(1.-bd);   // perch bars
    if(vL.z<-.33||abs(vL.y)>.155)a=mix(a,vec3(.60,.22,.06),warm<.8?.8:.15);   // fins
    float eye=length(vec2(vL.z-.385,vL.y-.022));if(abs(vL.x)>.012){a=mix(a,vec3(.62,.52,.22),smoothstep(.026,.022,eye));a=mix(a,vec3(.01),smoothstep(.016,.012,eye));}
    a*=.85+.3*d3(vL*vec3(60.,90.,90.));tr=.12;gl=.45;`), NF);
  FM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FM.frustumCulled = false; add(FM);
  // each fish drops a soft shadow on the bed: the thing that makes the water look like glass
  const shG = new THREE.CircleGeometry(.5, 12).rotateX(-Math.PI / 2).scale(.34, 1, 1);
  const shTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
  const SM = new THREE.InstancedMesh(shG, new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: shTex, transparent: true, opacity: .26, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), NF);
  SM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); SM.frustumCulled = false; add(SM);
  for (let i = 0; i < NF; i++) SM.setColorAt(i, c.setRGB(.012, .08, .1)); SM.instanceColor.setUsage(THREE.DynamicDrawUsage);

  const schools = []; let id = 0;
  for (const [n, len, col, spread, spd] of KINDS) {
    const s = { n, len, spread, spd, x: 1e6, z: 0, y: -3, hd: r() * 6.28, seed: r() * 100, fish: [], show: 0 };
    for (let i = 0; i < n; i++) {
      const k = .85 + r() * .3; c.setRGB(col[0] * k, col[1] * k, col[2] * k); FM.setColorAt(id, c);
      s.fish.push({ id: id++, ox: (r() - .5) * 2 * spread, oy: (r() - .5) * .9, oz: (r() - .5) * 2.6 * spread, x: 0, y: -3, z: 0, vx: 0, vz: 0, hd: 0, ph: r() * 6.28, l: len * 1.2 * (.8 + r() * .4), bed: -9, w: r() * 6.28 });
    }
    schools.push(s);
  }
  function place(s, fx, fz, first) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * 6.28, d = first ? 8 + Math.random() * 26 : 34 + Math.random() * 26, x = fx + Math.cos(a) * d, z = fz + Math.sin(a) * d;
      if (bedAt(x, z) > -3) continue;
      s.x = x; s.z = z; s.show = 0; s.hd = Math.atan2(fx - x, fz - z) + (Math.random() - .5);
      for (const f of s.fish) { f.x = x + f.ox; f.z = z + f.oz; f.bed = bedAt(f.x, f.z); f.y = f.bed * .5; f.vx = f.vz = 0; }
      return true;
    }
    s.x = 1e6; return false;
  }

  let tick = 0, first = true; const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return {
    meshes: all,
    stats: () => ({ stones: statics.length, tris: statics.filter(m => m.visible).length, schools: schools.map(s => { const f = s.fish[0]; return [+f.x.toFixed(1), +f.y.toFixed(1), +f.z.toFixed(1)]; }) }),
    // me: where you are; boat: {x, z, speed}; amount 0..1 thins things out on lighter graphics; sun: direction, so shadows fall the right way
    update(dt, t, me, boat, amount, sun, reach = 130) {
      tick++;
      if (tick % 20 === 1) for (const m of statics) {
        const b = m.boundingSphere; m.visible = Math.hypot(b.center.x - me.x, b.center.z - me.z) < reach + b.radius;
        m.count = Math.round(m.userData.full * (.35 + .65 * amount));
      }
      const lx = -sun.x / Math.max(sun.y, .45) * .75, lz = -sun.z / Math.max(sun.y, .45) * .75;
      for (const s of schools) {
        const away = Math.hypot(s.x - me.x, s.z - me.z);
        if (away > 75 && !place(s, me.x, me.z, first)) { for (const f of s.fish) { o.scale.setScalar(0); o.position.set(0, -50, 0); o.updateMatrix(); FM.setMatrixAt(f.id, o.matrix); SM.setMatrixAt(f.id, o.matrix); } continue; }
        s.show = Math.min(1, s.show + dt * .7);
        // the school wanders, stays in deep water, and doesn't stray too far from you
        let want = s.hd + noise(t * .11 + s.seed, s.seed) * 1.6 * dt * 3;
        if (away > 24) want = s.hd + turn(s.hd, Math.atan2(me.x - s.x, me.z - s.z)) * Math.min(1, dt * .5);
        if (bedAt(s.x + Math.sin(s.hd) * 9, s.z + Math.cos(s.hd) * 9) > -3) want = s.hd + (bedAt(s.x + Math.sin(s.hd + .8) * 9, s.z + Math.cos(s.hd + .8) * 9) < bedAt(s.x + Math.sin(s.hd - .8) * 9, s.z + Math.cos(s.hd - .8) * 9) ? 1 : -1) * 1.4 * dt;
        s.hd = want; s.x += Math.sin(s.hd) * s.spd * .7 * dt; s.z += Math.cos(s.hd) * s.spd * .7 * dt;
        const sn = Math.sin(s.hd), cs = Math.cos(s.hd);
        const shown = Math.max(2, Math.round(s.n * (.45 + .55 * amount)));
        s.fish.forEach((f, i) => {
          const sw = Math.sin(t * .35 + f.w) * .8, ox = f.ox + sw, oz = f.oz + Math.cos(t * .28 + f.w) * .9;
          let ax = (s.x + ox * cs + oz * sn - f.x) * .9 - f.vx * 1.3, az = (s.z - ox * sn + oz * cs - f.z) * .9 - f.vz * 1.3;
          const bx = f.x - boat.x, bz = f.z - boat.z, bd = Math.hypot(bx, bz) + .01, reach = 6 + Math.min(5, boat.speed);
          if (bd < reach) { const k = (1 - bd / reach) * (4 + boat.speed * 2.2); ax += bx / bd * k; az += bz / bd * k; }   // slip away from the hull
          f.vx += ax * dt; f.vz += az * dt; const sp = Math.hypot(f.vx, f.vz), lim = 4.5; if (sp > lim) { f.vx *= lim / sp; f.vz *= lim / sp; }
          f.x += f.vx * dt; f.z += f.vz * dt;
          if ((tick + f.id) % 4 === 0) f.bed = bedAt(f.x, f.z);
          const ty = Math.min(-.75, Math.max(f.bed + .45, Math.max(f.bed, -11) * .48 + f.oy)); f.y += (ty - f.y) * Math.min(1, dt * 1.6);
          if (sp > .12) f.hd += turn(f.hd, Math.atan2(f.vx, f.vz)) * Math.min(1, dt * 4);
          f.ph += dt * (3.5 + sp * 5.5); aPh.array[f.id] = f.ph;
          const k = i < shown && f.bed < -1.3 ? f.l * s.show : 0;
          o.position.set(f.x, f.y, f.z); o.rotation.set(0, f.hd, 0); o.scale.setScalar(k); o.updateMatrix(); FM.setMatrixAt(f.id, o.matrix);
          const up = f.y - f.bed, sx = f.x + lx * up, sz = f.z + lz * up; o.position.set(sx, bedAt(sx, sz) + .05, sz); o.scale.setScalar(k * (.9 + up * .1) / (1 + up * .05)); o.updateMatrix(); SM.setMatrixAt(f.id, o.matrix);
          { const q = Math.min(1, up / 7); c.setRGB(.012 + .13 * q, .08 + .22 * q, .10 + .23 * q); SM.setColorAt(f.id, c); }   // higher fish: fainter, softer shadow
        });
      }
      first = false; FM.instanceMatrix.needsUpdate = SM.instanceMatrix.needsUpdate = aPh.needsUpdate = true; if (SM.instanceColor) SM.instanceColor.needsUpdate = true;
    },
  };
}
