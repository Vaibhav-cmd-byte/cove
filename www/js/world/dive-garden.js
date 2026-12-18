// What grows and lies on the lake bed around you while you dive: pondweed, eelgrass, mossy boulders and loose stones.
// Only a circle around the diver exists. Each patch of bed always grows the same things (they come from its position),
// so you can swim away and come back to the same garden. Nothing here is drawn from above the surface.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, noise, hash } from './terrain-height.js';
import { DU, DIVE_GLSL, DIVE_NOISE, MOSSY } from './diving-view.js';

const R = 30, CELL = 3;   // how far the garden reaches, and the size of one patch

// a plain material whose light comes from the water: `alb` code can change colour `a`, normal `n`, and set tr, ao, gl
export function diveMaterial(key, opts, { vert = '', head = '', frag = '' } = {}) {
  const m = new THREE.MeshLambertMaterial(opts);
  m.customProgramCacheKey = () => 'dive-' + key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, DU, { uTime: m.userData.timeU });
    s.vertexShader = 'uniform float uTime;varying vec3 vW,vL;\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;\n' + vert)
      .replace('#include <project_vertex>', `#include <project_vertex>
      {vec4 q=vec4(transformed,1.);
      #ifdef USE_INSTANCING
       q=instanceMatrix*q;
      #endif
       vW=(modelMatrix*q).xyz;}`);
    s.fragmentShader = 'varying vec3 vW,vL;\n' + DIVE_GLSL + DIVE_NOISE + MOSSY + head + s.fragmentShader
      .replace('#include <opaque_fragment>', `{vec3 n=normalize((vec4(normal,0.)*viewMatrix).xyz),a=diffuseColor.rgb;float tr=0.,ao=1.,gl=.04;${frag}
       outgoingLight=diveLight(vW,n,a,tr,ao,gl);}
       #include <opaque_fragment>`);
  };
  return m;
}

export function createDiveGarden({ scene, bedAt, timeU }) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  let sd = 77; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const mat = (...a) => { const m = diveMaterial(...a); m.userData.timeU = timeU; return m; };
  // things shrink away near the edge of the garden instead of popping
  const EDGE = `vec3 ip=instanceMatrix[3].xyz;float ek=1.-smoothstep(${(R - 7).toFixed(1)},${(R - 1.5).toFixed(1)},distance(ip.xz,cameraPosition.xz));transformed*=ek;`;
  const pool = (geo, m, n) => { const i = new THREE.InstancedMesh(geo, m, n); i.frustumCulled = false; i.count = 0; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.setColorAt(0, new THREE.Color()); i.instanceColor.setUsage(THREE.DynamicDrawUsage); group.add(i); return i; };

  // ---- pondweed: a thin stem with long leaves winding up it ----
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function pondweed(leaves, seg) {
    const pos = [], nor = [], col = [], idx = [], TALL = 2;
    const put = (p, n, c) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c, c, c); return pos.length / 3 - 1; };
    const at = t => V(.06 * Math.sin(t * 4), t * TALL, .06 * Math.sin(t * 5 + 1));
    for (const a of [0, Math.PI / 2]) { let pa, pb; for (let i = 0; i <= 10; i++) { const p = at(i / 10), o = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(.008), n = V(Math.sin(a), .4, Math.cos(a)).normalize(); const x = put(p.clone().sub(o), n, .5), y = put(p.clone().add(o), n, .5); if (i) idx.push(pa, pb, y, pa, y, x); pa = x; pb = y; } }
    for (let k = 0; k < leaves; k++) {
      const t = .10 + .9 * (k + .5) / leaves, an = k * 2.4, b = at(t), dir = V(Math.cos(an), .45 + .6 * t, Math.sin(an)).normalize(), up = V(-dir.x * .6 + r() * .4 - .2, 1, -dir.z * .6 + r() * .4 - .2).normalize(), s = dir.clone().cross(up).normalize();
      const L = (.20 + r() * .16) * (1.15 - .5 * t), w = .026 + r() * .016, c = (.6 + .6 * t) * (.75 + r() * .5); let q = null;
      for (let i = 0; i <= seg; i++) {
        const u = i / seg, ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, u * .93 + .05)), .8);
        const p = b.clone().addScaledVector(dir, L * u).addScaledVector(up, .07 * L * Math.sin(u * 7)); p.y -= .4 * L * u * u;
        const l = put(p.clone().addScaledVector(s, ww).addScaledVector(up, ww * .3), up.clone().addScaledVector(s, -.5).normalize(), c), m = put(p, up, c * 1.5), e = put(p.clone().addScaledVector(s, -ww).addScaledVector(up, ww * .3), up.clone().addScaledVector(s, .5).normalize(), c);
        if (q) idx.push(q[0], l, m, q[0], m, q[1], q[1], m, e, q[1], e, q[2]); q = [l, m, e];
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
  }
  const SWAY = EDGE + `{float y=position.y,k=y*y*.07;transformed.x+=(sin(uTime*.8+ip.x*.5+y*1.3)+.45*sin(uTime*1.7+ip.z+y*2.6))*k;transformed.z+=cos(uTime*.65+ip.z*.4+y*1.1)*k*.8;}`;
  const plants = pool(pondweed(22, 3), mat('pondweed', { vertexColors: true, side: THREE.DoubleSide }, { vert: SWAY, frag: 'dSoft=3.;tr=1.;ao=mix(.45,1.,smoothstep(0.,.9,vL.y));gl=.10;' }), 340);

  // ---- eelgrass: tufts of long ribbons ----
  const tuft = (() => {
    const g = []; for (let b = 0; b < 9; b++) {
      const h = .55 + r() * .45, p = new THREE.PlaneGeometry(.028, 1, 1, 6).translate(0, .5, 0), q = p.attributes.position, lean = .1 + r() * .4, a = b * 2.4, tw = r() * 2;
      for (let i = 0; i < q.count; i++) { const y = q.getY(i), x = q.getX(i) * (1 - Math.pow(y, 4)), c = Math.cos(y * tw), s = Math.sin(y * tw); q.setXYZ(i, x * c, y * h, x * s + y * y * lean * h); }
      const n = p.attributes.normal, co = new Float32Array(q.count * 3); for (let i = 0; i < q.count; i++) { n.setXYZ(i, n.getX(i), .7, n.getZ(i) * .7); co.fill(.4 + .95 * q.getY(i) / h, i * 3, i * 3 + 3); } p.setAttribute('color', new THREE.BufferAttribute(co, 3));
      g.push(p.rotateY(a).translate(Math.cos(a) * .09 * (1 + b * .12), 0, Math.sin(a) * .09 * (1 + b * .12)));
    } return mergeGeometries(g);
  })();
  const grass = pool(tuft, mat('eelgrass', { vertexColors: true, side: THREE.DoubleSide }, { vert: EDGE + '{float y=position.y,k=y*y*.16;transformed.x+=sin(uTime*1.1+ip.x*.6+y*2.2)*k;transformed.z+=cos(uTime*.9+ip.z*.5+y*1.8)*k*.8;}', frag: 'dSoft=2.6;tr=.9;ao=mix(.35,1.,smoothstep(0.,.45,vL.y));gl=.08;' }), 900);

  // ---- boulders and loose stones ----
  const rock = (det, k) => {
    let g = new THREE.IcosahedronGeometry(1, det); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = noise(v.x * 1.2 + k * 9, v.y * 1.2 + v.z * 1.5 + k) * .24 + noise(v.x * 2.7 + v.y * 2.1 + k, v.z * 2.7 + k * 5) * .11 + noise(v.x * 6 + v.y * 4, v.z * 6 - v.y * 3 + k) * .035; v.multiplyScalar(1 + n); p.setXYZ(i, v.x, v.y * .74, v.z); }
    g.computeVertexNormals(); return g;
  };
  const big = [pool(rock(5, 2), mat('boulder', {}, { vert: EDGE, frag: 'mossy(vW,n,a,1.);ao=mix(.28,1.,smoothstep(-.25,.45,vL.y));gl=.05;' }), 40), null]; big[1] = pool(rock(5, 5), big[0].material, 40);
  const small = pool(rock(1, 3), mat('pebble', {}, { vert: EDGE, frag: 'a*=.7+.6*d3(vW*21.);n=normalize(n+(vec3(d3(vW*30.),d3(vW*30.+31.),d3(vW*30.+67.))-.5)*.5);a=mix(a,vec3(.09,.15,.035),smoothstep(.55,.8,d3(vW*2.3))*max(n.y,0.)*.8);ao=mix(.35,1.,smoothstep(-.3,.4,vL.y));' }), 520);
  // the soft dark patch that makes a boulder sit on the sand
  const shade = pool(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x030806, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 80);
  shade.material.onBeforeCompile = s => { s.vertexShader = 'varying vec2 vQ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position.xz;'); s.fragmentShader = 'varying vec2 vQ;\n' + s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=.72*smoothstep(1.,.45,length(vQ));'); };
  shade.material.customProgramCacheKey = () => 'dive-shade'; shade.renderOrder = -1;

  const o = new THREE.Object3D(), c = new THREE.Color(), nrm = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), rocks = [];
  const all = [plants, grass, big[0], big[1], small, shade];
  let cx = 1e9, cz = 1e9, wasAmt = -1, amt = 1;
  function grow(gx, gz) {
    for (const m of all) m.count = 0; rocks.length = 0;
    const put = (m, color) => { if (m.count >= m.instanceMatrix.count) return false; o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); if (color) m.setColorAt(m.count, color); m.count++; return true; };
    const n = Math.ceil(R / CELL), order = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j); if (d <= n) order.push([d, gx + i, gz + j]); }
    order.sort((a, b) => a[0] - b[0]);   // nearest first, so a full pool only ever thins the far edge
    for (const [, i, j] of order) {
      let k = 0; const h = () => hash(i * 31 + k * 7919, j * 17 - k++ * 104729), x0 = i * CELL, z0 = j * CELL, bed = bedAt(x0, z0); if (bed > -1.5) continue;
      const lush = fbm(x0 * .045 + 13, z0 * .045 - 5, 3), stony = fbm(x0 * .05 - 31, z0 * .05 + 8, 3), light = Math.min(1, Math.max(0, (14 + bed) / 5));   // plants need light: none in the trenches
      // boulders, a few together
      if (stony > .02 && h() < .16 + stony * .6) {
        const s = .45 + h() * h() * 1.15, x = x0 + h() * CELL, z = z0 + h() * CELL, y = bedAt(x, z);
        if (y + s * 1.2 < -.9) {
          o.position.set(x, y + s * .28, z); o.rotation.set((h() - .5) * .5, h() * 6.28, (h() - .5) * .5); o.scale.set(s * (.9 + h() * .45), s * (.8 + h() * .35), s); const g = .17 + h() * .13; c.setRGB(g * 1.06, g, g * .84);
          if (put(big[h() < .5 ? 0 : 1], c)) { rocks.push([x, z, s * 1.15, y + s * 1.05]); nrm.set(bedAt(x - 1, z) - bedAt(x + 1, z), 2, bedAt(x, z - 1) - bedAt(x, z + 1)).normalize(); o.position.set(x, y + .05, z); o.quaternion.setFromUnitVectors(UP, nrm); o.scale.setScalar(s * 1.75); put(shade); }
        }
      }
      // loose stones
      const ns = Math.round((stony > 0 ? 3.2 : .5) * (.4 + .6 * amt) * h() * 1.4);
      for (let q = 0; q < ns; q++) { const x = x0 + h() * CELL, z = z0 + h() * CELL, y = bedAt(x, z), s = .05 + h() * h() * .26; o.position.set(x, y + s * .2, z); o.rotation.set(h(), h() * 6.28, h()); o.scale.set(s * (.8 + h() * .7), s * .8, s); const g = .18 + h() * .28; c.setRGB(g * 1.05, g, g * .8); if (y < -1.2) put(small, c); }
      // pondweed in stands
      if (lush > .03 && light > 0 && h() < (.42 + lush * 1.7) * light) {
        const np = 1 + Math.round(h() * 5 * (.35 + .65 * amt));
        for (let q = 0; q < np; q++) { const x = x0 + h() * CELL * .8, z = z0 + h() * CELL * .8, y = bedAt(x, z), s = Math.min(.7 + h() * 1.2, (-y - .35) / 2.1); if (s < .3) continue; o.position.set(x, y - .04, z); o.rotation.set((h() - .5) * .16, h() * 6.28, (h() - .5) * .16); o.scale.setScalar(s); const w = h(); c.setRGB(.15 + w * .16, .25 + w * .03, .042 + w * .018); put(plants, c); }
      }
      // eelgrass fills the edges of the stands
      if (lush > -.10 && light > 0) { const ng = Math.round(h() * 10 * Math.min(1, lush * 3 + .35) * light * (.35 + .65 * amt)); for (let q = 0; q < ng; q++) { const x = x0 + h() * CELL, z = z0 + h() * CELL, y = bedAt(x, z), s = Math.min(.35 + h() * .95, -y - .5); if (s < .2) continue; o.position.set(x, y - .03, z); o.rotation.set(0, h() * 6.28, 0); o.scale.set(.9 + h() * .5, s, .9 + h() * .5); const w = h(); c.setRGB(.10 + w * .14, .205 + w * .06, .036 + w * .020); put(grass, c); } }
    }
    for (const m of all) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  return {
    group,
    // the bed with boulders on it, so you glide over them instead of through them
    floorAt(x, z, h) { if (group.visible) for (const [rx, rz, rr, top] of rocks) { const d = Math.hypot(x - rx, z - rz) / rr; if (d < 1.25) h = Math.max(h, top - (top - h) * Math.max(0, d - .35) / .9); } return h; },
    update(on, x, z, amount) {
      group.visible = on; if (!on) return; amt = amount;
      const gx = Math.round(x / CELL), gz = Math.round(z / CELL);
      if (gx !== cx || gz !== cz || amount !== wasAmt) { cx = gx; cz = gz; wasAmt = amount; grow(gx, gz); }
    },
  };
}
