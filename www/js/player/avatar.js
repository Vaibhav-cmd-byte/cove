// The player character, built entirely in code: shaped limbs (lathed muscle profiles), a sculpted head with a face,
// hands with fingers and thumb, feet, and a jointed rig (hips, two-part spine, neck, head, shoulders, elbows, wrists,
// fingers, hips, knees, ankles). Two outfits: land (straw hat, linen shirt, trousers, sandals) and swim shorts.
// Animated procedurally: idle, walk, sit, carry, hold, sip, rod, and four swim strokes (breaststroke, crawl, glide, back float)
// plus treading water. Faces +Z. Feet at the group's origin. About 1.76 m tall. Roughly 9k triangles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DU, DIVE_GLSL } from '../world/diving-view.js';

const V2 = THREE.Vector2;
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const seg01 = (p, a, b) => ease((p - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;

// a limb hanging down from its joint, shaped like a muscle: r0 at the top, r1 at the bottom, a bulge around `mid`
function limbGeo(len, r0, r1, bulge = 0, mid = .45, segs = 12) {
  const pts = [new V2(.001, r0 * .55), new V2(r0 * .72, r0 * .38), new V2(r0 * .95, r0 * .14)];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new V2(lerp(r0, r1, t) + bulge * Math.exp(-(((t - mid) / .26) ** 2)), -t * len)); }
  pts.push(new V2(r1 * .95, -len - r1 * .14), new V2(r1 * .72, -len - r1 * .38), new V2(.001, -len - r1 * .55));
  const g = new THREE.LatheGeometry(pts, segs); g.computeVertexNormals(); return g;
}
// a body section from a radius profile [[r, y], ...] (bottom to top), squashed front-to-back
function trunkGeo(prof, sx, sz, segs = 16) {
  const pts = [new V2(.001, prof[0][1] - .005), ...prof.map(([r, y]) => new V2(r, y)), new V2(.001, prof[prof.length - 1][1] + .005)];
  const g = new THREE.LatheGeometry(pts, segs); g.scale(sx, 1, sz); g.computeVertexNormals(); return g;
}

export function createAvatar() {
  // every material knows the waterline: below it the body takes the lake's blue-green and dims a little,
  // and a thin bright line marks where skin meets water (looks right on every quality setting, with or without refraction)
  const waterTint = m => {
    m.customProgramCacheKey = () => 'avatar-water';
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, DU);
      sh.vertexShader = 'varying vec3 vWp;varying float vWy;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;vWy=vWp.y;');
      sh.fragmentShader = 'varying vec3 vWp;varying float vWy;\n' + DIVE_GLSL + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {float uk=smoothstep(0.,1.1,-vWy)*(cameraPosition.y<0.?.3:1.);   // seen from under water, the water itself does the tinting
         diffuseColor.rgb*=mix(vec3(1.),vec3(.40,.76,.88),uk)*(1.-.22*uk);
         totalEmissiveRadiance+=vec3(.9,.97,1.)*exp(-pow(vWy/.03,2.))*.16;}`)
        .replace('#include <opaque_fragment>', `if(uDive>.5&&vWy<.05){vec3 dn=normalize((vec4(normal,0.)*viewMatrix).xyz);if(dot(dn,cameraPosition-vWp)<0.)dn=-dn;   // joint caps face inward\n         dSoft=2.5;outgoingLight=diveLight(vWp,dn,diffuse,.08,1.,.12);}
        #include <opaque_fragment>`);
    };
    return m;
  };
  const M = (c, r = .85, o = {}) => waterTint(new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o }));
  const skin = M(0xb27650, .62), lip = M(0x9a5546, .55), white = M(0xece6dc, .4), iris = M(0x2b1a10, .3);
  const hairM = M(0x1d1410, .8), shirtM = M(0xe9e2d2, .9), pantsM = M(0x46505e, .9), shortsM = M(0x2f6f8f, .7), stripeM = M(0xf2efe6, .7);
  const strawM = M(0xd8b46a, .85), bandM = M(0x9c4a3a, .8), sandalM = M(0x5a3d28, .8);
  const all = [], landParts = [], swimParts = [], covered = [];   // covered: skin hidden under land clothes
  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); all.push(m); return m; };
  const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };

  // ---- rig ----
  const root = new THREE.Group();
  const hips = joint(root, 0, .95, 0);
  const sp1 = joint(hips, 0, .03, 0);          // lower back
  const sp2 = joint(sp1, 0, .22, 0);           // chest
  const neck = joint(sp2, 0, .31, -.01);
  const head = joint(neck, 0, .11, .01);

  // ---- body ----
  covered.push(mesh(trunkGeo([[.12, -.17], [.15, -.12], [.165, -.06], [.158, 0], [.15, .03]], 1.12, .8), skin, hips));            // pelvis
  covered.push(mesh(trunkGeo([[.15, -.01], [.142, .06], [.138, .12], [.148, .2], [.155, .24]], 1.12, .78), skin, sp1));           // waist
  covered.push(mesh(trunkGeo([[.153, -.02], [.165, .06], [.18, .14], [.185, .2], [.17, .26], [.12, .3], [.06, .325]], 1.24, .76), skin, sp2)); // ribs, chest, shoulders
  for (const s of [-1, 1]) { const p = mesh(new THREE.SphereGeometry(.068, 14, 10), skin, sp2, s * .072, .19, .085); p.scale.set(1.05, .72, .42); covered.push(p); }  // pecs
  const blade = new THREE.SphereGeometry(.07, 12, 8); for (const s of [-1, 1]) { const b = mesh(blade, skin, sp2, s * .085, .2, -.075); b.scale.set(1.1, 1.05, .35); covered.push(b); }  // shoulder blades
  mesh(limbGeo(.12, .052, .056, 0, .5, 12).rotateX(Math.PI).translate(0, -.12, 0), skin, neck, 0, .12, 0);                    // neck

  // ---- head: a sphere pulled into a skull, jaw and face ----
  {
    const g = new THREE.SphereGeometry(.104, 26, 20), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (z < 0) z *= 1.12;                                                         // fuller back of the skull
      const jaw = ease((-.015 - y) / .08); x *= 1 - .28 * jaw; z = z > 0 ? z * (1 - .12 * jaw) + .012 * jaw : z * (1 - .35 * jaw);   // narrower jaw, chin forward
      x *= .9; if (z > .062) z = .062 + (z - .062) * .65;                         // flatter face and sides
      if (y > .06) { x *= 1 - (y - .06) * .8; }                                     // rounder crown
      p.setXYZ(i, x, y * 1.13, z);
    }
    g.computeVertexNormals(); mesh(g, skin, head, 0, .01, 0);
    const noseG = new THREE.ConeGeometry(.017, .046, 4); noseG.rotateX(Math.PI / 2 + .35).rotateZ(Math.PI / 4); const nose = mesh(noseG, skin, head, 0, -.005, .094); nose.scale.set(.85, 1, 1);
    for (const s of [-1, 1]) {
      const w = mesh(new THREE.SphereGeometry(.0125, 8, 6), skin, head, s * .011, -.025, .09); w.scale.set(1, .8, .9);       // nostril wings
      const ey = mesh(new THREE.SphereGeometry(.016, 12, 8), white, head, s * .034, .022, .072); ey.scale.set(1, .74, .55);
      const ir = mesh(new THREE.CircleGeometry(.0078, 12), iris, head, s * .034, .021, .0812);
      const lid = mesh(new THREE.SphereGeometry(.016, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.3), skin, head, s * .034, .024, .071); lid.scale.set(1.05, .7, .62); lid.rotation.x = .25;   // upper lids
      const br = mesh(new THREE.BoxGeometry(.036, .007, .012), hairM, head, s * .034, .045, .084); br.rotation.z = -s * .12; br.rotation.x = -.15;  // brows
      const ear = mesh(new THREE.SphereGeometry(.026, 10, 8), skin, head, s * .094, .012, -.006); ear.scale.set(.3, 1, .7); ear.rotation.y = s * .3;
      const ch = mesh(new THREE.SphereGeometry(.03, 10, 8), skin, head, s * .052, -.012, .06); ch.scale.set(1, .8, .6);            // cheekbones
      void ir;
    }
    const lips = mesh(new THREE.CapsuleGeometry(.0062, .028, 3, 8).rotateZ(Math.PI / 2), lip, head, 0, -.052, .077); lips.scale.set(1, .8, .55);
    const chin = mesh(new THREE.SphereGeometry(.024, 10, 8), skin, head, 0, -.082, .062); chin.scale.set(1.2, .8, .8);
  }
  // hair: tousled when dry, slicked back when wet
  const hairG = new THREE.SphereGeometry(.113, 20, 12, 0, Math.PI * 2, 0, Math.PI / 1.9);
  { const p = hairG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = 1 + .06 * Math.sin(x * 90 + z * 70) * Math.cos(y * 60); p.setXYZ(i, x * n, y * (z > .05 ? .85 : 1), z * n * (z < 0 ? 1.12 : 1)); } hairG.computeVertexNormals(); }
  const hair = mesh(hairG, hairM, head, 0, .028, -.006); hair.rotation.x = -.22;
  const fringe = mesh(new THREE.SphereGeometry(.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hairM, head, .02, .085, .06); fringe.scale.set(1.5, .5, .7); fringe.rotation.set(.5, 0, -.2);
  // straw hat (land)
  const hat = new THREE.Group(); hat.position.set(0, .07, -.005); hat.rotation.x = -.06; head.add(hat);
  { const brim = mesh(new THREE.CylinderGeometry(.3, .32, .02, 26), strawM, hat, 0, .03, 0); brim.rotation.x = .06;
    mesh(new THREE.CylinderGeometry(.12, .14, .13, 20), strawM, hat, 0, .1, 0); mesh(new THREE.CylinderGeometry(.142, .142, .035, 20), bandM, hat, 0, .06, 0); }
  landParts.push(hat);

  // ---- arms and hands ----
  const arms = [], legs = [];
  const uaG = limbGeo(.31, .05, .042, .009, .38), faG = limbGeo(.27, .045, .032, .007, .25);
  const sleeveG = limbGeo(.29, .058, .05, .006, .38), cuffG = limbGeo(.13, .052, .046, 0, .5);
  const fingerG = new THREE.CapsuleGeometry(.0088, .045, 3, 6).translate(0, -.03, 0), tipG = new THREE.CapsuleGeometry(.008, .022, 3, 6).translate(0, -.017, 0);
  const thumbG = new THREE.CapsuleGeometry(.0105, .038, 3, 6).translate(0, -.025, 0);
  const palmG = new THREE.BoxGeometry(.074, .085, .03, 2, 2, 1); { const p = palmG.attributes.position; for (let i = 0; i < p.count; i++) { p.setZ(i, p.getZ(i) * (1 - Math.abs(p.getX(i)) * 3)); } palmG.computeVertexNormals(); }
  for (const s of [-1, 1]) {
    const sh = joint(sp2, s * .2, .245, -.005);
    const dl = mesh(new THREE.SphereGeometry(.058, 14, 10), skin, sh, -s * .006, -.03, 0); dl.scale.set(1.04, 1.3, 1); covered.push(dl);   // deltoid
    covered.push(mesh(uaG, skin, sh, 0, -.015, 0));
    { const d2 = mesh(new THREE.SphereGeometry(.064, 14, 10), shirtM, sh, -s * .006, -.03, 0); d2.scale.set(1.04, 1.3, 1); landParts.push(d2); }
    const el = joint(sh, 0, -.3, 0); mesh(faG, skin, el, 0, .015, 0);
    const wr = joint(el, 0, -.255, 0);
    mesh(palmG, skin, wr, 0, -.048, .002);
    const fing = joint(wr, 0, -.088, 0), fingers = [];
    for (let f = 0; f < 4; f++) {
      const fj = joint(fing, -s * (.026 - f * .0175), 0, 0);   // index to little finger, across the palm
      const len = [1, 1.08, 1.02, .82][f]; const a = mesh(fingerG, skin, fj); a.scale.set(1, len, 1);
      const t2 = joint(fj, 0, -.054 * len, 0); mesh(tipG, skin, t2); fingers.push([fj, t2]);
    }
    const th = joint(wr, -s * .03, -.03, .016); mesh(thumbG, skin, th); th.rotation.set(-.4, 0, -s * .5);
    // clothes on the arm (land): sleeve rolled to mid-forearm
    landParts.push(mesh(sleeveG, shirtM, sh, 0, -.015, 0), mesh(cuffG, shirtM, el, 0, .01, 0));
    arms.push({ s, sh, el, wr, fing, fingers, th });
  }

  // ---- legs and feet ----
  const thG = limbGeo(.47, .088, .056, .014, .3), shinG = limbGeo(.45, .056, .036, .01, .22);
  const trouserThG = limbGeo(.44, .098, .066, .01, .3), trouserShG = limbGeo(.4, .068, .056, 0, .3);
  const shortsG = limbGeo(.3, .108, .095, 0, .5);
  const footG = new THREE.CapsuleGeometry(.04, .15, 4, 10).rotateX(Math.PI / 2); { const p = footG.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) * (z > 0 ? .62 - z * 1.2 : .8)); p.setX(i, p.getX(i) * (1.2 + z * .8)); } footG.computeVertexNormals(); }
  for (const s of [-1, 1]) {
    const th = joint(hips, s * .095, -.07, 0); covered.push(mesh(thG, skin, th));
    const kn = joint(th, 0, -.44, 0); covered.push(mesh(shinG, skin, kn, 0, .03, 0));
    { const cf = mesh(new THREE.SphereGeometry(.042, 10, 8), skin, kn, 0, -.13, -.018); cf.scale.set(.95, 1.8, 1); covered.push(cf); }   // calf
    const ft = joint(kn, 0, -.42, 0); mesh(footG, skin, ft, 0, -.035, .055);
    const ank = mesh(new THREE.SphereGeometry(.035, 8, 6), skin, ft, 0, -.012, 0); void ank;
    // land: trousers and a sandal sole with a strap
    landParts.push(mesh(trouserThG, pantsM, th), mesh(trouserShG, pantsM, kn));
    const sole = mesh(new THREE.BoxGeometry(.1, .018, .25), sandalM, ft, 0, -.072, .06); landParts.push(sole);
    const strap = mesh(new THREE.TorusGeometry(.045, .008, 5, 12, Math.PI), sandalM, ft, 0, -.06, .08); strap.rotation.z = 0; landParts.push(strap);
    // swim: short legs of the swim shorts, with a stripe
    swimParts.push(mesh(shortsG, shortsM, th, 0, .1, 0));
    const st = mesh(new THREE.CylinderGeometry(.1, .107, .17, 12, 1, true, s > 0 ? Math.PI / 2 - .25 : -Math.PI / 2 - .25, .5), stripeM, th, 0, -.06, 0); swimParts.push(st);
    legs.push({ s, th, kn, ft });
  }
  // clothes on the body: shirt (land), trousers / shorts waist
  landParts.push(
    mesh(trunkGeo([[.165, -.02], [.172, .06], [.188, .14], [.193, .2], [.18, .26], [.13, .3], [.072, .322]], 1.24, .8), shirtM, sp2),
    mesh(trunkGeo([[.162, -.03], [.153, .06], [.15, .12], [.158, .2], [.166, .25]], 1.12, .82), shirtM, sp1),
    mesh(trunkGeo([[.13, -.18], [.165, -.12], [.176, -.06], [.168, 0], [.16, .035]], 1.12, .84), pantsM, hips),
  );
  { const c = mesh(new THREE.TorusGeometry(.07, .012, 5, 14), shirtM, sp2, 0, .305, .005); c.rotation.x = Math.PI / 2 - .2; landParts.push(c); }   // collar
  swimParts.push(mesh(trunkGeo([[.13, -.18], [.168, -.12], [.178, -.06], [.17, 0], [.162, .035]], 1.12, .84), shortsM, hips));
  { const d = mesh(new THREE.CylinderGeometry(.004, .004, .07, 4), stripeM, hips, .02, -.03, .14); d.rotation.z = .1; swimParts.push(d); }   // drawstring

  // parts on the same joint, of the same material and worn together, become one mesh: same body, far fewer draw calls
  {
    const lists = [landParts, swimParts, covered], joints = []; root.traverse(o => { if (!o.isMesh) joints.push(o); });
    for (const j of joints) {
      const sets = new Map(); for (const o of j.children) if (o.isMesh && o !== hair && o !== fringe && !o.children.length) { const k = o.material.uuid + lists.map(l => +l.includes(o)).join(''); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o); }
      for (const ps of sets.values()) {
        if (ps.length < 2) continue;
        const m = new THREE.Mesh(mergeGeometries(ps.map(o => { o.updateMatrix(); const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); for (const n in g.attributes) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); return g.applyMatrix4(o.matrix); })), ps[0].material);
        m.castShadow = m.receiveShadow = true; for (const l of lists) if (l.includes(ps[0])) l.push(m);
        for (const o of ps) { j.remove(o); for (const l of [...lists, all]) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } } j.add(m); all.push(m);
      }
    }
  }
  // an armful of sticks, held against the chest
  const bundle = new THREE.Group(); bundle.position.set(0, .12, .24); sp2.add(bundle);
  const bm = M(0x6a4b33), bsticks = [];
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, .9, 6), bm); b.rotation.z = Math.PI / 2 + (i - 1) * .12; b.position.set((i - 1) * .03, i * .065, (i % 2) * .04); b.castShadow = true; b.visible = false; bundle.add(b); bsticks.push(b); }
  const grip = new THREE.Group(); grip.position.set(0, -.075, .03); arms[0].wr.add(grip);   // right hand

  // ---- state ----
  let carryN = 0, held = null, holdPose = null, sipT = 0, castK = 0, reelK = 0;
  let ph = 0, sitK = 0, swimK = 0, swimMode = 'tread', swimTarget = 0, swimSpeed = 0, sp = 0, lastMode = 'tread', modeK = 1, prevPose = null;
  let outfit = 'land', wet = 0;
  const setOutfit = o => { outfit = o; for (const m of landParts) m.visible = o === 'land'; for (const m of swimParts) m.visible = o === 'swim'; for (const m of covered) m.visible = o !== 'land'; };
  setOutfit('land');
  function setWet(k) {
    wet = k; skin.roughness = .62 - .34 * k; skin.color.setHex(0xb27650).multiplyScalar(1 - .1 * k);
    hairM.roughness = .8 - .55 * k; hair.scale.set(1 - .04 * k, 1 - .2 * k, 1 - .03 * k); hair.position.y = .028 - .012 * k; fringe.visible = k < .5;
  }

  // joint targets: computed fresh each frame, then eased into
  const P = () => ({ hipsY: .95, hipsX: 0, hipsYr: 0, hipsZ: 0, s1x: 0, s1y: 0, s1z: 0, s2x: 0, s2y: 0, s2z: 0, nx: 0, ny: 0, hx: 0, hy: 0, hz: 0,
    A: [0, 1].map(() => ({ shx: 0, shy: 0, shz: 0, elx: 0, elz: 0, wrx: 0, wrz: 0, fing: .3, thumb: 0 })),
    L: [0, 1].map(() => ({ thx: 0, thy: 0, thz: 0, knx: 0, ftx: 0 })) });
  const mix = (a, b, k) => { for (const key in a) { if (typeof a[key] === 'number') a[key] = lerp(a[key], b[key], k); } a.A.forEach((x, i) => { for (const q in x) x[q] = lerp(x[q], b.A[i][q], k); }); a.L.forEach((x, i) => { for (const q in x) x[q] = lerp(x[q], b.L[i][q], k); }); return a; };

  // ---- land pose: idle, walk, sit, carry, hold, sip, rod ----
  function landPose(t, speed, S) {
    const T = P(), w = Math.min(speed / 1.4, 1) * (1 - S), breathe = Math.sin(t * 1.5), C = carryN > 0 ? 1 : 0;
    const sipK = sipT > 0 ? Math.sin(Math.min(1, (2.4 - sipT) / 2.4) * Math.PI) ** .6 : 0;
    legs.forEach((L, i) => {
      const p = ph + (L.s > 0 ? Math.PI : 0), q = T.L[i];
      q.thx = lerp(Math.sin(p) * .5 * w, -1.45, S); q.thz = L.s * lerp(.02, .08, S);
      q.knx = lerp(Math.max(0, Math.sin(p + 1.3)) * .85 * w + .04, 1.4, S);
      q.ftx = lerp(-Math.max(0, Math.sin(p + .3)) * .3 * w + Math.max(0, Math.sin(p - 1.2)) * .25 * w, .05, S);
    });
    arms.forEach((A, i) => {
      const p = ph + (A.s > 0 ? 0 : Math.PI), q = T.A[i];
      const swing = lerp(Math.sin(p) * .42 * w + Math.sin(t * .9 + A.s) * .03 * (1 - w), -.42 + Math.sin(t * .5 + A.s) * .02, S);   // seated: hands rest on the thighs
      q.shx = lerp(swing, -.55, C); q.shz = A.s * lerp(lerp(.07 + .02 * breathe * (1 - w), .12, S), .3, C);
      q.elx = lerp(lerp(-.18 - .25 * w - .1 * Math.max(0, -Math.sin(p)) * w, -.95, S), -1.15, C); q.elz = -A.s * .9 * C;
      q.wrx = lerp(.08, .35, S); q.wrz = -A.s * .1; q.fing = lerp(.35, .5, S) + C * .6; q.thumb = .2;
      if (i === 0 && held) {
        const mugP = holdPose === 'mug', rodP = holdPose === 'rod';
        q.shx = lerp(mugP ? -.45 - S * .2 : rodP ? -.6 + castK * -1.1 + reelK * Math.sin(t * 14) * .08 : -.05, -1.25, sipK);
        q.shz = lerp(mugP ? -.12 : rodP ? -.05 : -.18, .35, sipK);
        q.elx = lerp(mugP ? -1.15 : rodP ? -.55 : -.1, -1.9, sipK); q.elz = 0; q.wrx = 0; q.wrz = 0; q.fing = 1.25; q.thumb = .8;
      }
    });
    T.hipsY = lerp(.95 - Math.abs(Math.cos(ph)) * .035 * w, .5, S) + breathe * .004;
    T.hipsYr = Math.sin(ph) * .06 * w; T.hipsZ = Math.sin(ph) * .025 * w;
    T.s1y = -Math.sin(ph) * .06 * w; T.s2y = -Math.sin(ph) * .05 * w;
    T.s1x = lerp(.03 * w, .1, S); T.s2x = lerp(.02 * w, .07, S);
    T.hy = (1 - w) * Math.sin(t * .23) * .45 * (1 - S * .6); T.ny = T.hy * .3;
    T.hx = (1 - w) * Math.sin(t * .17) * .08 - S * .1 - sipK * .25;
    return T;
  }

  // ---- swim poses. The swimming mode lays the root flat (prone or on the back); here we only move the joints. ----
  // In the prone frame: +Y is where the head points, +Z (the face side) is down into the water.
  function swimPose(t, mode, spd) {
    const T = P(); T.hipsY = .95;
    const breathe = Math.sin(t * 1.4);
    if (mode === 'breast' || mode === 'glide') {
      const glide = mode === 'glide', p = sp % 1;
      arms.forEach((A, i) => {
        const q = T.A[i], out = seg01(p, 0, .3), ins = seg01(p, .3, .5), rec = seg01(p, .5, .7);
        q.shx = Math.PI + .25 * out + .9 * ins - 1.15 * rec;
        q.shz = -A.s * (.85 * out - .75 * ins - .1 * rec) * (glide ? .8 : 1) + (rec >= 1 ? A.s * .06 : 0);
        q.elx = -.2 * out - 1.5 * ins + 1.7 * rec; q.wrx = -.3 * out + .5 * ins - .2 * rec; q.wrz = A.s * .25 * out;
        q.fing = .15; q.thumb = 0;
      });
      legs.forEach((L, i) => {
        const q = T.L[i], rc = seg01(p, .45, .65), kk = seg01(p, .65, .78);
        q.thx = -.6 * rc + .6 * kk; q.thz = L.s * (.35 * rc - .35 * kk); q.thy = -L.s * .4 * rc * (1 - kk);
        q.knx = .05 + 1.9 * rc - 1.9 * kk; q.ftx = .55 - 1.35 * rc + 1.35 * kk;
      });
      const up = glide ? 0 : Math.sin(Math.min(1, p / .55) * Math.PI);
      T.nx = glide ? .15 : -.35 - .55 * up; T.hx = glide ? 0 : -.25 * up; T.s1x = -.12 * up; T.s2x = -.1 * up;
    } else if (mode === 'crawl') {
      const p = sp % 1, roll = Math.sin(p * Math.PI * 2);
      arms.forEach((A, i) => {
        const q = T.A[i], a = Math.PI + Math.PI * 2 * (p + (A.s > 0 ? .5 : 0)), m = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const recov = m < Math.PI;   // arm swinging over the water
        q.shx = a; q.shz = -A.s * (recov ? .35 * Math.sin(m) : .05);
        q.elx = recov ? -1.35 * Math.sin(m) : -.5 * Math.sin(m - Math.PI); q.wrx = recov ? .4 : -.15; q.fing = .12;
      });
      legs.forEach((L, i) => { const q = T.L[i], k = p * Math.PI * 6 + (L.s > 0 ? Math.PI : 0); q.thx = .28 * Math.sin(k); q.knx = .08 + .3 * Math.max(0, Math.sin(k + 1.1)); q.ftx = .75; q.thz = L.s * .02; });
      T.hipsYr = roll * .32; T.s1y = roll * .14; T.s2y = roll * .12;
      const br = Math.max(0, Math.sin((p - .5) * Math.PI * 2)) ** 1.5;   // turn the face to the right to breathe, once a cycle
      T.ny = -.35 * br; T.hy = -.85 * br; T.nx = .05; T.hx = 0;
    } else if (mode === 'float') {
      arms.forEach((A, i) => { const q = T.A[i], sc = Math.sin(t * 1.7 + A.s); q.shx = .1 * sc; q.shz = A.s * 1.2 + A.s * .08 * sc; q.elx = -.25; q.wrz = A.s * .45 * sc; q.fing = .25; });
      legs.forEach((L, i) => { const q = T.L[i]; q.thz = L.s * .14; q.knx = .18 + .05 * Math.sin(t * .8 + L.s); q.ftx = .55; q.thx = .06 * Math.sin(t * .9 + L.s); });
      T.nx = -.12; T.s2x = -.05 + breathe * .02;
    } else {   // treading water, upright: sculling hands, slow egg-beater legs
      arms.forEach((A, i) => { const q = T.A[i], sc = Math.sin(t * 2.6 + (A.s > 0 ? 0 : Math.PI)); q.shx = -.55; q.shz = A.s * .7; q.shy = A.s * .28 * sc; q.elx = -1; q.wrz = A.s * .55 * sc; q.wrx = .2; q.fing = .2; });
      legs.forEach((L, i) => { const q = T.L[i], k = t * 2.4 + (L.s > 0 ? 0 : Math.PI); q.thx = -.55 + .22 * Math.sin(k); q.thz = L.s * .3; q.knx = 1.15 + .45 * Math.sin(k + 1.2); q.ftx = -.2 + .3 * Math.sin(k + 2); });
      T.hipsY = .95; T.nx = -.05; T.s1x = .08;
    }
    return T;
  }

  function apply(T, k) {
    hips.position.y = lerp(hips.position.y, T.hipsY, k); hips.rotation.x = lerp(hips.rotation.x, T.hipsX, k); hips.rotation.y = lerp(hips.rotation.y, T.hipsYr, k); hips.rotation.z = lerp(hips.rotation.z, T.hipsZ, k);
    sp1.rotation.x = lerp(sp1.rotation.x, T.s1x, k); sp1.rotation.y = lerp(sp1.rotation.y, T.s1y, k); sp1.rotation.z = lerp(sp1.rotation.z, T.s1z, k);
    sp2.rotation.x = lerp(sp2.rotation.x, T.s2x, k); sp2.rotation.y = lerp(sp2.rotation.y, T.s2y, k); sp2.rotation.z = lerp(sp2.rotation.z, T.s2z, k);
    neck.rotation.x = lerp(neck.rotation.x, T.nx, k); neck.rotation.y = lerp(neck.rotation.y, T.ny, k);
    head.rotation.x = lerp(head.rotation.x, T.hx, k); head.rotation.y = lerp(head.rotation.y, T.hy, k); head.rotation.z = lerp(head.rotation.z, T.hz, k);
    arms.forEach((A, i) => { const q = T.A[i];
      A.sh.rotation.x = lerp(A.sh.rotation.x, q.shx, k); A.sh.rotation.y = lerp(A.sh.rotation.y, q.shy, k); A.sh.rotation.z = lerp(A.sh.rotation.z, q.shz, k);
      A.el.rotation.x = lerp(A.el.rotation.x, q.elx, k); A.el.rotation.z = lerp(A.el.rotation.z, q.elz, k);
      A.wr.rotation.x = lerp(A.wr.rotation.x, q.wrx, k); A.wr.rotation.z = lerp(A.wr.rotation.z, q.wrz, k);
      for (const [a, b] of A.fingers) { a.rotation.x = lerp(a.rotation.x, -q.fing, k); b.rotation.x = lerp(b.rotation.x, -q.fing * 1.2, k); }
      A.th.rotation.x = lerp(A.th.rotation.x, -.4 - q.thumb, k);
    });
    legs.forEach((L, i) => { const q = T.L[i];
      L.th.rotation.x = lerp(L.th.rotation.x, q.thx, k); L.th.rotation.y = lerp(L.th.rotation.y, q.thy, k); L.th.rotation.z = lerp(L.th.rotation.z, q.thz, k);
      L.kn.rotation.x = lerp(L.kn.rotation.x, q.knx, k); L.ft.rotation.x = lerp(L.ft.rotation.x, q.ftx, k);
    });
    if (held) grip.rotation.x = -arms[0].sh.rotation.x - arms[0].el.rotation.x - arms[0].wr.rotation.x;   // keep a cup upright
  }

  // speed in m/s; t = time in s; sit = 0 standing / 1 seated on something knee-high
  function update(dt, t, speed, sit = 0) {
    sitK += (sit - sitK) * Math.min(1, dt * 2.2);
    swimK += (swimTarget - swimK) * Math.min(1, dt * 3);
    sipT = Math.max(0, sipT - dt);
    const w = Math.min(speed / 1.4, 1) * (1 - sitK);
    ph += dt * (1.2 + speed * 3.2) * (w > .02 ? 1 : 0);
    // stroke rate follows how fast you swim; the glide and float are slow and long
    const rate = swimMode === 'crawl' ? .5 + swimSpeed * .35 : swimMode === 'breast' ? .32 + swimSpeed * .35 : swimMode === 'glide' ? .36 : 0;
    if (swimSpeed > .05 || swimMode === 'glide') sp += dt * rate;
    let T;
    if (swimK < .01) T = landPose(t, speed, sitK);
    else {
      let S2 = swimPose(t, swimMode, swimSpeed);
      if (modeK < 1 && prevPose) { modeK = Math.min(1, modeK + dt * 2.5); S2 = mix(swimPose(t, prevPose, swimSpeed), S2, ease(modeK)); }
      T = swimK > .99 ? S2 : mix(landPose(t, 0, 0), S2, swimK);
    }
    apply(T, Math.min(1, dt * (swimK > .5 ? 14 : 10)));
    const breathe = Math.sin(t * 1.5); sp2.scale.set(1 + breathe * .01, 1, 1 + breathe * .016);
    return Math.sin(ph);   // footstep phase
  }
  function setSwim(mode, speed = 0) {
    if (!mode) { swimTarget = 0; return; }
    swimTarget = 1; swimSpeed = speed;
    if (mode !== swimMode) { prevPose = swimMode; swimMode = mode; modeK = 0; if (mode !== lastMode) { lastMode = mode; } }
  }
  function hold(obj, pose = 'mug') { if (held) grip.remove(held); held = obj; holdPose = pose; if (obj) { obj.position.set(0, 0, 0); grip.add(obj); } }   // keeps the object's own tilt (the rod leans forward)
  function sip() { sipT = 2.4; }
  function rodPose(cast, reel) { castK = cast; reelK = reel; }
  function setCarry(n) { carryN = n; bsticks.forEach((b, i) => { b.visible = i < n; }); }
  const tris = () => { let n = 0; root.traverse(o => { if (o.isMesh && o.visible) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n; };
  return {
    setCarry, hold, sip, rodPose, setSwim, setOutfit, setWet, tris,
    get sipping() { return sipT > 0; }, get swimPhase() { return sp; }, get swimMode() { return swimMode; }, get swimming() { return swimK > .5; }, get outfit() { return outfit; }, get wet() { return wet; },
    grip, root, hips, spine: sp1, chest: sp2, neck, head, arms, legs, update,
  };
}
