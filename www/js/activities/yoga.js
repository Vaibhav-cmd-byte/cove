// The yoga mat on the jetty. Sitting down opens Sukoon (www/yoga), a full-screen place to just sit quietly.
// Cove stops drawing completely while it is open, so the phone gives everything to the mat.
import * as THREE from 'three';
import { save } from '../core/save.js';

export function createYoga({ scene, spot, getMood, onOpen, onClose }) {
  // ---- the mat, laid across the planks, halfway along the jetty ----
  const j = spot.jetty, [dx, dz] = spot.dir, s = j.half * .1;
  const x = j.cx - dx * s, z = j.cz - dz * s;
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#80334a'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#eab37c'; g.lineWidth = 3; g.strokeRect(9, 9, 110, 238);
  g.lineWidth = 2; for (let i = 0; i < 8; i++) { g.save(); g.translate(64, 128); g.rotate(i * Math.PI / 4); g.beginPath(); g.ellipse(0, -22, 9, 20, 0, 0, 7); g.stroke(); g.restore(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.Group(); mat.position.set(x, j.y + .012, z); mat.rotation.y = j.ang;
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(.72, .018, 1.8), new THREE.MeshStandardMaterial({ map: tex, roughness: .95 })); sheet.receiveShadow = true; mat.add(sheet);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(.1, 16, 8, 0, 6.2832, Math.PI * .5, Math.PI * .42), new THREE.MeshStandardMaterial({ color: 0xc08a3e, roughness: .35, metalness: .7, side: THREE.DoubleSide }));
  bowl.position.set(.55, .11, .5); bowl.castShadow = true; mat.add(bowl); scene.add(mat);

  // ---- the full-screen mat ----
  let frame = null;
  const LIGHT = { sunrise: 'dawn', day: 'dawn', golden: 'gold', dusk: 'gold', night: 'night' };
  // where the mat's page lives: next to the game, or (on the Hugging Face version, where the game code comes from a CDN)
  // fetched from that CDN and run from here, so it still talks to Cove as the same site
  let blobURL = null;
  async function pageURL() {
    const mod = new URL('../../yoga/index.html', import.meta.url);
    if (mod.origin === location.origin) return mod.href;
    if (!blobURL) {
      const t = await (await fetch(mod)).text();
      blobURL = URL.createObjectURL(new Blob([t.replace(/<head>/i, '<head><base href="' + new URL('./', mod).href + '">')], { type: 'text/html' }));
    }
    return blobURL;
  }
  async function open() {
    if (frame) return; frame = document.createElement('iframe'); frame.id = 'yoga'; frame.title = 'yoga mat'; frame.allow = 'autoplay; fullscreen';
    const f = frame; document.body.append(f); onOpen(); f.onload = () => f.focus();
    try { f.src = (await pageURL()) + '#cove-' + (LIGHT[getMood()] || 'gold'); } catch (e) { close(); }
  }
  function close() { if (!frame) return; const f = frame; frame = null; f.remove(); onClose(); }
  addEventListener('message', e => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || e.data?.type !== 'sukoon') return;
    const y = save.get('yoga', { min: 0 });
    if (e.data.min > 0) save.set('yoga', { ...y, min: +(y.min + e.data.min).toFixed(2) });
    if (e.data.close) close();
  });
  // Android back button and Escape: first step back inside the yoga space, then back to the lake
  function back() { if (!frame) return false; let used = false; try { used = !!frame.contentWindow.goBack?.(); } catch (e) {} if (!used) close(); return true; }
  return { open, close, back, get isOpen() { return !!frame; }, act: { id: 'yoga', label: 'sit on the mat', pri: 3, x, z, r: 1.5, run: open } };
}
