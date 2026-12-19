// A vintage valve radio. It lives on the boat; carry it ashore, set it down by the fire, paste a YouTube link and play.
// The video plays in a small visible player (as YouTube requires); its volume falls off with your distance from the radio.
import * as THREE from 'three';
import { save } from '../core/save.js';

function weaveTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#b89a6a'; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 64; i += 2) { x.fillStyle = i % 4 ? 'rgba(60,40,20,.22)' : 'rgba(255,240,210,.12)'; x.fillRect(i, 0, 1, 64); x.fillRect(0, i, 64, 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeRadio() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b3f22, roughness: .42 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: .6 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc59a52, roughness: .3, metalness: .85 });
  const W = .42, Hh = .22, D = .2;
  const box = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), wood); box.position.y = Hh / 2 + .02; g.add(box);
  const AH = .13, ash = new THREE.Shape(); ash.moveTo(-W / 2, 0); ash.lineTo(W / 2, 0); ash.absellipse(0, 0, W / 2, AH, 0, Math.PI, false); 
  const ag = new THREE.ExtrudeGeometry(ash, { depth: D, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 2, curveSegments: 20 }); ag.translate(0, 0, -D / 2);
  const arch = new THREE.Mesh(ag, wood); arch.position.y = Hh + .02; g.add(arch);
  // cloth grille in an arched frame on the front
  const gr = new THREE.Shape(); gr.moveTo(-.13, 0); gr.lineTo(.13, 0); gr.lineTo(.13, .12); gr.absarc(0, .12, .13, 0, Math.PI, false); gr.lineTo(-.13, 0);
  const cloth = new THREE.Mesh(new THREE.ShapeGeometry(gr, 16), new THREE.MeshStandardMaterial({ map: weaveTex(), roughness: .95 })); cloth.position.set(0, .1, D / 2 + .009); g.add(cloth);
  const ringPts = gr.getPoints(24).map(p => new THREE.Vector3(p.x, p.y, 0));
  const ring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts, true), 48, .008, 5, true), brass); ring.position.copy(cloth.position); ring.position.z += .003; g.add(ring);
  // dial window below the grille, glows when on
  const dialM = new THREE.MeshStandardMaterial({ color: 0xf3d79a, emissive: 0xffa53a, emissiveIntensity: .05, roughness: .3 });
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(.2, .045), dialM); dial.position.set(0, .055, D / 2 + .003); g.add(dial);
  const needle = new THREE.Mesh(new THREE.PlaneGeometry(.004, .04), new THREE.MeshBasicMaterial({ color: 0x8a1c10 })); needle.position.set(-.04, .055, D / 2 + .005); g.add(needle);
  for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(.025, .028, .03, 14), dark); k.rotation.x = Math.PI / 2; k.position.set(s * .16, .055, D / 2 + .012); g.add(k);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(.012, 10), brass); cap.position.set(s * .16, .055, D / 2 + .028); g.add(cap); }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.07, .01, 6, 16, Math.PI), dark); handle.position.y = Hh + .02 + AH - .01; g.add(handle);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.03, .02, .03), dark); f.position.set(sx * (W / 2 - .03), .01, sz * (D / 2 - .03)); g.add(f); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { dialM, needle, cloth };
  return g;
}

// pull a video or playlist id out of anything people paste
export function parseYT(s) {
  s = (s || '').trim(); if (!s) return null;
  try {
    const u = new URL(s.includes('://') ? s : 'https://' + s), h = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    const list = u.searchParams.get('list');
    let id = null;
    if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (h.endsWith('youtube.com') || h.endsWith('youtube-nocookie.com')) {
      id = u.searchParams.get('v');
      const m = u.pathname.match(/\/(embed|shorts|live|v)\/([\w-]{11})/); if (!id && m) id = m[2];
    }
    if (id && !/^[\w-]{11}$/.test(id)) id = null;
    if (id || list) return { id, list };
  } catch (e) {}
  if (/^[\w-]{11}$/.test(s)) return { id: s, list: null };
  return null;
}

// free internet radio stations that play straight from the radio, with no player on screen
export const STATIONS = [
  { id: 'groove', name: 'groove salad', url: 'https://ice2.somafm.com/groovesalad-128-mp3', by: 'SomaFM' },
  { id: 'drone', name: 'drone zone', url: 'https://ice2.somafm.com/dronezone-128-mp3', by: 'SomaFM' },
  { id: 'lush', name: 'lush', url: 'https://ice2.somafm.com/lush-128-mp3', by: 'SomaFM' },
  { id: 'mellow', name: 'mellow mix', url: 'https://stream.radioparadise.com/mellow-128', by: 'Radio Paradise' },
];
const isAudioLink = s => /^https?:\/\//i.test(s || '') && !parseYT(s);

export function createRadio({ scene, H, boat, avatar, docks, toast, snd, getMe, busyHands, getMode, getSpot }) {
  const onBoat = makeRadio(); onBoat.position.set(.75, 1.43, -2.3); onBoat.rotation.y = Math.PI * .5; boat.add(onBoat);
  const ground = makeRadio(); ground.visible = false; scene.add(ground);
  const inHand = makeRadio(); inHand.scale.setScalar(.95); inHand.position.set(0, -.36, 0); inHand.rotation.y = Math.PI / 2;
  const handG = new THREE.Group(); handG.add(inHand);
  const all = [onBoat, ground, inHand];
  const saved = save.get('radio', {});
  const st = { where: saved.where === 'ground' ? 'ground' : 'boat', x: saved.x || 0, y: saved.y || 0, z: saved.z || 0, hd: saved.hd || 0, spot: saved.spot || null,
    url: saved.url || '', vol: saved.vol ?? 70, state: 'off', title: '', src: null, station: saved.station || null };
  const persist = () => save.set('radio', { where: st.where === 'hand' ? 'boat' : st.where, x: st.x, y: st.y, z: st.z, hd: st.hd, spot: st.spot, url: st.url, vol: st.vol, station: st.station });
  const place = () => {
    onBoat.visible = st.where === 'boat'; ground.visible = st.where === 'ground';
    if (st.where === 'ground') { ground.position.set(st.x, st.y, st.z); ground.rotation.y = st.hd; }
    avatar.hold(st.where === 'hand' ? handG : null, 'kettle');
  };
  place();

  // ---- stations and direct audio links: an <audio> element, no video, nothing on screen ----
  const au = new Audio(); au.preload = 'none';
  au.addEventListener('playing', () => { if (st.src === 'stream') { st.state = 'playing'; ui(); } });
  au.addEventListener('waiting', () => { if (st.src === 'stream' && st.state !== 'off') { st.state = 'tuning'; ui(); } });
  au.addEventListener('error', () => { if (st.src === 'stream' && st.state !== 'off') { st.state = 'off'; ui(); toast('that station isn\'t answering right now'); } });
  function playStream(url, name) {
    if (yt && yt.stopVideo) yt.stopVideo(); box.hidden = true;
    st.src = 'stream'; st.title = name || ''; st.state = 'tuning'; curVol = -1; ui();
    snd().static && snd().static();
    au.src = url; au.volume = 0; au.play().catch(() => { st.state = 'off'; ui(); toast('that station isn\'t answering right now'); });
  }
  // ---- YouTube player (loaded only when first used) ----
  let yt = null, ytReady = null, curVol = -1;
  const box = document.getElementById('ytBox');
  function loadAPI() {
    if (ytReady) return ytReady;
    ytReady = new Promise((res, rej) => {
      if (window.YT && window.YT.Player) return res();
      const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev && prev(); res(); };
      const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { ytReady = null; rej(new Error('net')); }; document.head.appendChild(s);
    });
    return ytReady;
  }
  const ERR = { 2: 'that link doesn\'t look right', 5: 'this video can\'t play here', 100: 'that video was removed or is private', 101: 'the owner doesn\'t allow it to play outside youtube', 150: 'the owner doesn\'t allow it to play outside youtube', 152: 'youtube won\'t play this inside the app. try the browser version', 153: 'youtube won\'t play this inside the app. try the browser version' };
  async function play() {
    if (isAudioLink(st.url)) { st.station = null; persist(); playStream(st.url, 'your link'); return; }
    const p = parseYT(st.url);
    if (!p) { toast('paste a youtube link or pick a station'); return; }
    au.pause(); st.src = 'yt'; st.station = null; persist();
    snd().static && snd().static();
    try { await loadAPI(); } catch (e) { toast('can\'t reach youtube right now'); return; }
    box.hidden = false;
    const vars = { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin };
    if (!yt) {
      yt = new YT.Player('ytPlayer', {
        width: 200, height: 200, playerVars: vars,
        events: {
          onReady: e => { e.target.setVolume(0); start(p); },
          onStateChange: e => { if (e.data === 1) { st.state = 'playing'; try { st.title = yt.getVideoData().title || ''; } catch (x) {} ui(); } else if (e.data === 2) { st.state = 'paused'; ui(); } else if (e.data === 0 && !p.list) { st.state = 'paused'; ui(); } },
          onError: e => { st.state = 'off'; ui(); toast(ERR[e.data] || 'the radio couldn\'t play that one'); },
        },
      });
    } else start(p);
    st.state = 'tuning'; ui();
  }
  function start(p) {
    if (!yt || !yt.loadVideoById) return;
    if (p.list && !p.id) yt.loadPlaylist({ list: p.list, listType: 'playlist' });
    else if (p.list) yt.loadPlaylist({ list: p.list, listType: 'playlist' });
    else yt.loadVideoById(p.id);
    curVol = -1;
  }
  function pause() { if (st.src === 'stream') au.pause(); else if (yt && yt.pauseVideo) yt.pauseVideo(); st.state = 'paused'; ui(); }
  function resume() {
    if (st.src === 'stream') { st.state = 'tuning'; ui(); au.play().catch(() => {}); return; }
    if (yt && yt.playVideo) { yt.playVideo(); st.state = 'playing'; ui(); } else play();
  }
  function off() { au.pause(); au.removeAttribute('src'); if (yt && yt.stopVideo) yt.stopVideo(); st.state = 'off'; st.src = null; box.hidden = true; snd().static && snd().static(.4); ui(); }
  // YouTube needs its player on screen, so it pauses when the radio panel closes; stations keep playing
  function closePanel() {
    panel.hidden = true;
    if (st.src === 'yt' && (st.state === 'playing' || st.state === 'tuning')) { pause(); toast('youtube needs its player on screen, so it pauses here. stations keep playing in the background'); }
  }

  // ---- the panel ----
  const panel = document.getElementById('radioPanel'), $r = id => document.getElementById(id);
  const urlIn = $r('rUrl'), playB = $r('rPlay'), offB = $r('rOff'), volIn = $r('rVol'), actB = $r('rAct'), stat = $r('rStat');
  urlIn.value = st.url; volIn.value = st.vol;
  urlIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { st.url = urlIn.value.trim(); persist(); play(); } });
  urlIn.addEventListener('keyup', e => e.stopPropagation());
  playB.onclick = () => {
    const v = urlIn.value.trim();
    if (st.state === 'playing') { pause(); return; }
    if (st.state === 'paused' && (st.src === 'stream' || v === st.url)) { resume(); return; }
    if (v) { st.url = v; persist(); play(); return; }
    const sta = STATIONS.find(x => x.id === st.station) || STATIONS[0]; pickStation(sta);
  };
  const chips = $r('rStations');
  function pickStation(sta) { st.station = sta.id; persist(); markChips(); playStream(sta.url, sta.name); }
  function markChips() { for (const b of chips.children) b.setAttribute('aria-pressed', b.dataset.id === st.station && st.src === 'stream'); }
  for (const sta of STATIONS) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = sta.id; b.textContent = sta.name; b.title = sta.by; b.onclick = () => pickStation(sta); chips.appendChild(b); }
  offB.onclick = () => off();
  volIn.oninput = () => { st.vol = +volIn.value; curVol = -1; persist(); };
  $r('rClose').onclick = () => closePanel();
  let action = null;
  actB.onclick = () => { action && action(); };
  function ui() {
    playB.textContent = st.state === 'playing' ? 'pause' : 'play';
    stat.textContent = st.state === 'playing' ? (st.title ? 'playing · ' + st.title : 'playing') : st.state === 'paused' ? 'paused' : st.state === 'tuning' ? 'tuning in…' : 'off';
    box.hidden = st.src !== 'yt' || st.state === 'off'; if (chips) markChips();
    offB.disabled = st.state === 'off';
  }
  const dist = () => { const m = getMe(); if (st.where === 'boat') return getMode() === 'sailing' || getMode() === 'driving' ? 0 : Math.hypot(m.x - boatPos().x, m.z - boatPos().z); if (st.where === 'hand') return 0; return Math.hypot(m.x - st.x, m.z - st.z); };
  const _bp = new THREE.Vector3(); const boatPos = () => onBoat.getWorldPosition(_bp);
  // what the action button does right now
  function actionFor() {
    const mode = getMode(), m = getMe();
    if (mode === 'walking') {
      if (st.where === 'hand') return ['set it down here', () => { const p = getMe(), hd = p.hd ?? 0; st.where = 'ground'; st.x = p.x + Math.sin(hd) * .7; st.z = p.z + Math.cos(hd) * .7;
        const g = docks.groundAt(getSpot(), st.x, st.z); if (!g) { st.x = p.x; st.z = p.z; } st.y = (docks.groundAt(getSpot(), st.x, st.z) || { y: p.y }).y; st.hd = hd + Math.PI; st.spot = getSpot().id; snd().pick && snd().pick(); place(); persist(); refresh(); }];
      if (st.where === 'boat' && dist() < 9) return ['carry it ashore', () => { if (busyHands()) { toast('your hands are full'); return; } st.where = 'hand'; snd().pick && snd().pick(); place(); refresh(); }];
      if (st.where === 'ground' && dist() < 4) return ['pick it up', () => { if (busyHands()) { toast('your hands are full'); return; } st.where = 'hand'; snd().pick && snd().pick(); place(); persist(); refresh(); }];
    }
    return null;
  }
  function refresh() { const a = actionFor(); action = a && a[1]; actB.hidden = !a; if (a) actB.textContent = a[0]; }
  // is the radio within reach (or on the boat you're on)?
  function reachable() { const mode = getMode(); if (st.where === 'hand') return true; if (st.where === 'boat') return mode === 'sailing' || mode === 'driving' || dist() < 9; return dist() < 5 && mode !== 'sailing'; }
  function where() { if (st.where === 'boat') return 'on the boat'; const s = docks.spots.find(x => x.id === st.spot); return s ? 'by the ' + s.name : 'on the shore'; }

  return {
    st, parseYT, mesh: ground, meshes: [onBoat, ground], pause, resume,
    open() {
      if (!panel.hidden) { closePanel(); return; }
      if (!reachable()) { toast('your radio is ' + where()); return; }
      refresh(); ui(); panel.hidden = false;
    },
    // boarding with the radio in hand puts it back on the boat
    toBoat() { if (st.where === 'hand') { st.where = 'boat'; place(); persist(); } },
    get holding() { return st.where === 'hand'; },
    update(dt, t, musicVol) {
      const on = st.state === 'playing' || st.state === 'tuning';
      for (const r of all) { const u = r.userData; u.dialM.emissiveIntensity += ((on ? 1.6 : .05) - u.dialM.emissiveIntensity) * Math.min(1, dt * 3); u.needle.position.x = -.04 + (parseYT(st.url)?.id?.charCodeAt(0) % 16 || 4) * .005; u.cloth.scale.setScalar(on ? 1 + Math.sin(t * 7.7) * .004 : 1); }
      if (!panel.hidden) { const a = actionFor(); if (!!a !== !actB.hidden || (a && a[0] !== actB.textContent)) refresh(); if (!reachable()) closePanel(); }
      if (st.state === 'playing' || st.state === 'tuning') {
        const d = dist(), fall = Math.max(0, Math.min(1, 1 - (d - 3) / 30)) ** 1.6, v = Math.round(st.vol * fall);
        if (v !== curVol) { if (st.src === 'yt' && yt && yt.setVolume) yt.setVolume(v); if (st.src === 'stream') au.volume = v / 100; curVol = v; }
      }
      // the game's own music steps aside while the radio is audible
      const audible = st.state === 'playing' && curVol > 4;
      const s = snd(); if (s) s.radioOn = audible;
    },
  };
}
