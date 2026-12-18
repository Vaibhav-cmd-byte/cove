// What the lake looks like with your eyes under the surface: everything you can tune in one place (CFG),
// the colour of the water by time of day, sunbeams slanting down, drifting silt, and bubbles you breathe out.
// The render loop asks `apply(on)` each frame; when the camera is under water it swaps the air haze for water,
// turns off the passes that only matter above the surface, and shows the beams and particles.
import * as THREE from 'three';

export const CFG = {
  // water colour by time of day (what far things fade into)
  col: { sunrise: [.10, .30, .34], day: [.05, .34, .40], golden: [.12, .30, .28], dusk: [.05, .16, .22], night: [.006, .03, .05] },
  fade: .052,              // how quickly things disappear into the blue (per metre)
  fadeDeep: .018,          // a little more haze for every metre you go down
  beams: { low: 0, medium: 3, high: 6, ultra: 8 },
  silt: { low: 120, medium: 220, high: 320, ultra: 420 },
  beamLen: 22, beamGlow: .55,
  breathSecs: 38,          // how long a breath lasts
  muffle: 520,             // Hz: how muffled sound gets under water
};

export function createDivingView({ scene, camera, dotTex, timeU, sunDir, sunCol }) {
  const col = new THREE.Color(...CFG.col.day), target = new THREE.Color();
  let on = false, keep = null;

  // ---- sunbeams: tall soft sheets hanging from the surface, leaning with the sun, always turned to face you ----
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: timeU, uCol: { value: new THREE.Color() }, uAmt: { value: 0 } },
    vertexShader: `attribute float aSeed;varying vec2 vUv;varying float vS,vY;uniform float uTime;
      void main(){vUv=uv;vS=aSeed;vec4 w=modelMatrix*vec4(position,1.);vY=w.y;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime,uAmt;uniform vec3 uCol;varying vec2 vUv;varying float vS,vY;
      void main(){float x=clamp(abs(vUv.x-.5)*2.,0.,1.);float core=pow(max(1.-x,0.),2.2);
       float flick=.55+.45*sin(uTime*(.6+vS*.5)+vS*20.+vUv.y*3.)*sin(uTime*.37+vS*7.);
       float yy=clamp(vUv.y,0.,1.);float fall=smoothstep(0.,.7,yy)*(1.-smoothstep(.9,1.,yy));   // soft at both ends: born just under the surface, gone by the bottom   // brightest just under the surface, fading down
       gl_FragColor=vec4(max(uCol*core*fall*max(flick,0.)*uAmt,0.),1.);}`,
  });
  const beams = new THREE.Group(); scene.add(beams); beams.visible = false;
  const beamList = [];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, -.5, 0);   // hangs down from its top edge
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute([i * .37 + .1, i * .37 + .1, i * .37 + .1, i * .37 + .1], 1));
    const m = new THREE.Mesh(g, beamMat); m.frustumCulled = false; beams.add(m);
    beamList.push({ m, ox: 0, oz: 0, w: 1 + Math.random() * 2.4, t: Math.random() * 20 });
  }

  // ---- silt: specks that drift in a box around the camera and wrap around, so there are always some near you ----
  const SN = 420, sP = new Float32Array(SN * 3);
  for (let i = 0; i < SN * 3; i++) sP[i] = (Math.random() - .5) * 18;
  const siltGeo = new THREE.BufferGeometry(); siltGeo.setAttribute('position', new THREE.BufferAttribute(sP, 3));
  const siltMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: timeU, uMap: { value: dotTex }, uCol: { value: new THREE.Color() }, uSize: { value: 1 } },
    vertexShader: `uniform vec3 uCam;uniform float uTime,uSize;varying float vA;
      void main(){vec3 p=position+vec3(sin(uTime*.11+position.y)*.6,uTime*.05,cos(uTime*.09+position.x)*.6);
       p=mod(p-uCam+9.,18.)-9.+uCam;vec4 mv=viewMatrix*vec4(p,1.);float d=-mv.z;
       vA=(1.-smoothstep(2.,9.,d))*smoothstep(.15,.6,d);gl_PointSize=min(uSize*(26./max(d,.3)),12.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform sampler2D uMap;uniform vec3 uCol;varying float vA;
      void main(){float a=texture2D(uMap,gl_PointCoord).a*vA*.55;if(a<.01)discard;gl_FragColor=vec4(uCol,a);}`,
  });
  const silt = new THREE.Points(siltGeo, siltMat); silt.frustumCulled = false; silt.visible = false; scene.add(silt);

  // ---- bubbles you breathe out: a few at a time, wobbling up and popping at the surface ----
  const BN = 48, bP = new Float32Array(BN * 3).fill(-999), bV = new Float32Array(BN), bS = new Float32Array(BN);
  const bubGeo = new THREE.BufferGeometry(); bubGeo.setAttribute('position', new THREE.BufferAttribute(bP, 3));
  const bubMat = new THREE.PointsMaterial({ map: dotTex, color: 0xdff6ff, size: .07, transparent: true, opacity: .85, depthWrite: false });
  const bubbles = new THREE.Points(bubGeo, bubMat); bubbles.frustumCulled = false; scene.add(bubbles);
  let bi = 0;
  function breatheOut(at, n = 6) { for (let k = 0; k < n; k++) { const i = bi++ % BN; bP[i * 3] = at.x + (Math.random() - .5) * .08; bP[i * 3 + 1] = at.y - Math.random() * .1; bP[i * 3 + 2] = at.z + (Math.random() - .5) * .08; bV[i] = .6 + Math.random() * .5; bS[i] = Math.random() * 6; } }

  return {
    CFG, color: col, breatheOut, beams, silt, bubbles,
    get on() { return on; },
    // call every frame before rendering. mood: the time of day, depth: metres below the surface, tier: quality preset
    update(dt, t, { under, mood, night, depth, tier, fog }) {
      const c = CFG.col[mood] || CFG.col.day; target.setRGB(c[0], c[1], c[2]).lerp(new THREE.Color(...CFG.col.night), night * .6);
      col.lerp(target, Math.min(1, dt * 1.5));
      // swap the air haze for water (and back)
      if (under && !on) { keep = { color: fog.color.clone(), density: fog.density }; on = true; }
      if (!under && on) { fog.color.copy(keep.color); fog.density = keep.density; on = false; }
      if (on) { const dk = Math.max(0, Math.min(1, depth / 12)); fog.color.copy(col).multiplyScalar(1 - dk * .45); fog.density = CFG.fade + depth * CFG.fadeDeep * .1; }
      // beams: how many depends on quality; placed in a ring ahead of you, re-seeded as you move
      const nb = on ? CFG.beams[tier] ?? 3 : 0;
      beams.visible = nb > 0;
      if (beams.visible) {
        const sx = sunDir.x, sz = sunDir.z, sy = Math.max(.25, sunDir.y), lean = Math.atan2(Math.hypot(sx, sz) * .75, sy);   // bent toward vertical by the water
        beamMat.uniforms.uCol.value.copy(sunCol).lerp(col, .35).multiplyScalar(CFG.beamGlow);
        beamMat.uniforms.uAmt.value += ((night > .7 ? .15 : 1) * (1 - Math.min(1, depth / 18) * .6) - beamMat.uniforms.uAmt.value) * Math.min(1, dt * 2);
        const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
        beamList.forEach((b, i) => {
          b.m.visible = i < nb; if (!b.m.visible) return;
          b.t -= dt; const bx = camera.position.x + b.ox, bz = camera.position.z + b.oz;
          if (b.t < 0 || Math.hypot(b.ox, b.oz) > 20 || (b.ox * fwd.x + b.oz * fwd.z) < -6) {   // re-seed somewhere ahead of you
            const a = (Math.random() - .5) * 2.2, d = 4 + Math.random() * 14; b.ox = (fwd.x * Math.cos(a) - fwd.z * Math.sin(a)) * d; b.oz = (fwd.z * Math.cos(a) + fwd.x * Math.sin(a)) * d; b.t = 6 + Math.random() * 10;
          }
          b.m.position.set(bx, -.05, bz);
          b.m.rotation.set(0, 0, 0); b.m.lookAt(camera.position.x, -.05, camera.position.z);      // face you around the vertical
          b.m.rotateOnWorldAxis(new THREE.Vector3(-sz, 0, sx).normalize(), lean);                // lean with the sun
          b.m.scale.set(b.w, CFG.beamLen, 1);
          b.ox -= sx * dt * .05; b.oz -= sz * dt * .05;
        });
      }
      // silt and bubbles
      silt.visible = on; if (on) { siltGeo.setDrawRange(0, CFG.silt[tier] ?? 220); siltMat.uniforms.uCam.value.copy(camera.position); siltMat.uniforms.uCol.value.copy(col).lerp(new THREE.Color(1, 1, 1), .55); }
      for (let i = 0; i < BN; i++) { if (bP[i * 3 + 1] < -900) continue; bS[i] += dt; bP[i * 3] += Math.sin(bS[i] * 9) * dt * .15; bP[i * 3 + 1] += bV[i] * dt; bP[i * 3 + 2] += Math.cos(bS[i] * 7) * dt * .15; if (bP[i * 3 + 1] > -.05) bP[i * 3 + 1] = -999; }
      bubGeo.attributes.position.needsUpdate = true;
    },
  };
}
