// The map: a rolled-up scroll in the corner. Tap it and it unrolls into an ink-and-watercolour map of the lake,
// drawn from the real ground, road and trees, with you, your boat, the car and the deer moving on it.
const E = 372, K = 1000, TAU = Math.PI * 2;                       // the map shows E metres each way; drawing units are 0..K
const X = x => (x + E) / (2 * E) * K;
export const MAP_SIZES = { 1080: 1080, 2160: 2160, 3840: 3840 };

export function createMap(ctx) {
  const { Hraw, roadAt, hash, trees, live, S, onToggle } = ctx, $ = id => document.getElementById(id);
  const btn = $('mapBtn'), root = $('map'), paper = $('mapPaper'), pan = $('mapPan'), img = $('mapImg'), marks = $('mapMarks');
  let open = false, field = null, drawn = 0, urlNow = null, z = 1, px = 0, py = 0, size = 300, job = 0, seen = '';

  // ---- the ground, sampled once ----
  const N = 250, at = (i, j) => field[j * (N + 1) + i];
  function sample() { field = new Float32Array((N + 1) ** 2); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) field[j * (N + 1) + i] = Hraw(-E + i / N * 2 * E, -E + j / N * 2 * E); }
  // lines of equal height, joined up and smoothed
  function contour(level) {
    const segs = new Map(), key = (i, j, s) => (j * (N + 1) + i) * 2 + s, pt = new Map();
    const cut = (i, j, s) => { const k = key(i, j, s); if (!pt.has(k)) { const a = at(i, j) - level, b = (s ? at(i, j + 1) : at(i + 1, j)) - level, f = a / (a - b); pt.set(k, [(i + (s ? 0 : f)) / N * K, (j + (s ? f : 0)) / N * K]); } return k; };
    const link = (a, b) => { (segs.get(a) || segs.set(a, []).get(a)).push(b); (segs.get(b) || segs.set(b, []).get(b)).push(a); };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = at(i, j) > level, b = at(i + 1, j) > level, c = at(i + 1, j + 1) > level, d = at(i, j + 1) > level, e = [];
      if (a !== b) e.push(cut(i, j, 0)); if (b !== c) e.push(cut(i + 1, j, 1)); if (c !== d) e.push(cut(i, j + 1, 0)); if (d !== a) e.push(cut(i, j, 1));
      if (e.length === 2) link(e[0], e[1]); else if (e.length === 4) { link(e[0], e[1]); link(e[2], e[3]); }
    }
    const used = new Set(), out = [], walk = s => { const L = [s]; used.add(s); let k = s; for (;;) { const n = segs.get(k).find(q => !used.has(q)); if (n == null) break; used.add(n); L.push(n); k = n; } return { L, loop: L.length > 3 && segs.get(k).includes(s) }; };
    for (const [k, v] of segs) if (v.length === 1 && !used.has(k)) out.push(walk(k)); for (const k of segs.keys()) if (!used.has(k)) out.push(walk(k));
    return out.filter(o => o.L.length > 7).map(({ L, loop }) => { let p = L.map(k => pt.get(k)); for (let r = 0; r < 2; r++) { const q = []; for (let i = 0; i < p.length - (loop ? 0 : 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } p = q; } p.loop = loop; return p; });
  }
  const trace = (g, lines) => { g.beginPath(); for (const p of lines) { p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); if (p.loop) g.closePath(); } };

  // ---- the drawing. Everything is in map units, so it is equally sharp at any size ----
  let shapes = null;
  function prepare() { if (shapes) return; sample(); shapes = { shore: contour(.1), mid: contour(-3), deep: contour(-7), hills: [14, 28, 44, 62, 82, 102].map(contour) }; }
  function draw(px) {
    const places = ctx.places.map(p => ({ ...p, icon: typeof p.icon === 'function' ? p.icon() : p.icon, text: typeof p.text === 'function' ? p.text() : p.text }));   // some things only appear once you've found them
    prepare(); const cv = document.createElement('canvas'); cv.width = cv.height = px; const g = cv.getContext('2d'); g.scale(px / K, px / K); g.lineJoin = g.lineCap = 'round';
    const INK = '#3d2a18', ink = a => `rgba(61,42,24,${a})`;
    // old paper
    let q = g.createRadialGradient(500, 480, 120, 500, 500, 760); q.addColorStop(0, '#f3e4c2'); q.addColorStop(.62, '#e8d3a6'); q.addColorStop(1, '#c49f67'); g.fillStyle = q; g.fillRect(0, 0, K, K);
    for (let i = 0; i < 46; i++) { const x = hash(i, 1) * K, y = hash(i, 2) * K, r = 30 + hash(i, 3) * 120; q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i % 2 ? 'rgba(150,105,52,.10)' : 'rgba(255,246,220,.14)'); q.addColorStop(1, 'rgba(150,105,52,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.lineWidth = .5; for (let i = 0; i < 1500; i++) { const x = hash(i, 11) * K, y = hash(i, 12) * K, a = hash(i, 13) * TAU, l = 2 + hash(i, 14) * 9; g.strokeStyle = i % 3 ? 'rgba(96,64,30,.10)' : 'rgba(255,248,226,.22)'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .5 + 1, y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    // hills: warm washes that build up with height, then thin lines
    shapes.hills.forEach((L, i) => { trace(g, L); g.strokeStyle = `rgba(122,82,40,${.30 - i * .02})`; g.lineWidth = i % 2 ? 1 : .7; g.stroke(); });
    // water: three washes, a soft shore and engraved ripples
    g.save(); trace(g, shapes.shore); g.fillStyle = '#9cc4bb'; g.fill('evenodd'); g.clip('evenodd');
    trace(g, shapes.mid); g.fillStyle = 'rgba(88,152,156,.62)'; g.fill('evenodd'); trace(g, shapes.deep); g.fillStyle = 'rgba(42,108,124,.55)'; g.fill('evenodd');
    trace(g, shapes.shore); for (const [w, a] of [[34, .10], [20, .14], [10, .22]]) { g.lineWidth = w; g.strokeStyle = `rgba(30,82,92,${a})`; g.stroke(); }
    g.lineWidth = 1.1; for (let i = 0; i < 420; i++) { const x = hash(i, 21) * 800 + 100, y = hash(i, 22) * 800 + 100, w = 5 + hash(i, 23) * 8; g.strokeStyle = i % 3 ? 'rgba(24,74,86,.28)' : 'rgba(240,250,240,.45)'; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w / 2, y - 3, x, y); g.quadraticCurveTo(x + w / 2, y + 3, x + w, y); g.stroke(); }
    g.restore();
    trace(g, shapes.shore); g.strokeStyle = ink(.85); g.lineWidth = 2.6; g.stroke();

    // things that stand up are drawn back to front
    const stand = [], road = []; for (let i = 0; i <= 720; i++) { const p = roadAt(i / 720 * TAU); road.push([X(p.x), X(p.z)]); }
    const keep = places.map(p => [X(p.x), X(p.z), p.clear || 34]).concat(places.filter(p => p.text).map(p => [X(p.x) + p.lx + (p.side === 'left' ? 1 : p.side === 'right' ? -1 : 0) * p.text.length * 8.6, X(p.z) + p.ly - 8, 0, p.text.length * 8.6 * (ctx.big || 1) + 8, 26]));
    const free = (x, y, r) => keep.every(([a, b, c, w, h]) => w ? Math.abs(x - a) > w + r || Math.abs(y - b) > h + r : Math.hypot(x - a, y - b) > c + r) && Math.hypot(x - 890, y - 888) > 84 + r && !(y < 118 && Math.abs(x - 500) < 250);
    const nearRoad = (x, y) => { let d = 1e9; for (let i = 0; i < 720; i += 4) d = Math.min(d, Math.hypot(road[i][0] - x, road[i][1] - y)); return d; };
    for (let j = 1; j < 12; j++) for (let i = 1; i < 12; i++) {   // mountains: one for each high patch of ground
      let h = 0, bx = 0, by = 0; for (let b = -8; b <= 8; b += 4) for (let a = -8; a <= 8; a += 4) { const u = Math.min(N, Math.max(0, Math.round(i / 12 * N + a))), v = Math.min(N, Math.max(0, Math.round(j / 12 * N + b))), w = at(u, v); if (w > h) { h = w; bx = u / N * K; by = v / N * K; } }
      bx += (hash(i, j) - .5) * 22; const s = 22 + Math.min(1, h / 105) * 48; if (h < 27 || bx < s + 14 || bx > K - s - 14 || by < s + 30 || by > K - 34 || nearRoad(bx, by - s * .3) < s * .95 || !free(bx, by - s * .4, s * .6) || stand.some(m => m.s && Math.hypot(m.x - bx, (m.y - by) * 1.5) < (m.s + s) * .68)) continue; stand.push({ y: by, x: bx, s, k: i * 13 + j });
    }
    const cell = new Set(); for (const t of trees) { const x = X(t.x), y = X(t.z), k = (x / 17 | 0) + ',' + (y / 14 | 0); if (x < 22 || x > K - 22 || y < 34 || y > K - 22 || cell.has(k) || nearRoad(x, y - 4) < 12 || !free(x, y, 4) || stand.some(m => m.s && Math.abs(m.x - x) < m.s * .9 && y < m.y + 3 && y > m.y - m.s * 1.15)) continue; cell.add(k); stand.push({ y, x, pine: t.pine, k: t.x * 7 | 0 }); }
    const drawRoad = () => {
      const line = () => { g.beginPath(); road.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
      line(); g.strokeStyle = 'rgba(61,42,24,.22)'; g.lineWidth = 15; g.stroke(); g.strokeStyle = INK; g.lineWidth = 10.5; g.stroke(); g.strokeStyle = '#e2b25e'; g.lineWidth = 7.2; g.stroke(); g.setLineDash([7, 8]); g.strokeStyle = '#fff3d0'; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]);
    };
    drawRoad();
    for (const m of stand.sort((a, b) => a.y - b.y)) m.s ? peak(m) : tree(m);
    function peak({ x, y, s, k }) {
      const h = s * 1.12, r = i => hash(k, i) - .5, L = [[-s, 0], [-s * .62, -h * .42 + r(1) * 8], [-s * .4, -h * .5], [-s * .1 + r(2) * 6, -h], [s * .16, -h * .72], [s * .34, -h * .66 + r(3) * 8], [s * .66, -h * .28], [s, 0]], top = L[3];
      g.save(); g.translate(x, y); const path = () => { g.beginPath(); L.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
      path(); g.quadraticCurveTo(0, s * .1, -s, 0); q = g.createLinearGradient(0, -h, 0, 0); q.addColorStop(0, '#cdb58a'); q.addColorStop(.6, '#b9a373'); q.addColorStop(1, 'rgba(214,190,143,.4)'); g.fillStyle = q; g.fill(); g.clip();
      g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(top[0] + s * .1, -h * .55); g.lineTo(top[0] - s * .06, -h * .3); g.lineTo(s * .16, 4); g.lineTo(s, 4); g.lineTo(s, -h); g.fillStyle = 'rgba(94,64,36,.34)'; g.fill();
      if (s > 46) { g.beginPath(); g.moveTo(top[0] - s * .3, -h * .66); g.lineTo(top[0] - s * .17, -h * .76); g.lineTo(top[0] - s * .06, -h * .62); g.lineTo(top[0] + s * .07, -h * .74); g.lineTo(top[0] + s * .2, -h * .6); g.lineTo(top[0] + s * .2, -h * 1.1); g.lineTo(top[0] - s * .4, -h * 1.1); g.fillStyle = 'rgba(255,250,236,.88)'; g.fill(); }
      g.strokeStyle = ink(.42); g.lineWidth = .9; for (let i = 0; i < 9; i++) { const a = top[0] + s * (.06 + i * .095), b = -h * (.80 - i * .085); g.beginPath(); g.moveTo(a, b); g.lineTo(a + s * .05, b + h * (.2 + .12 * hash(k, i + 9))); g.stroke(); }
      g.restore(); g.save(); g.translate(x, y); path(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.restore();
    }
    function tree({ x, y, pine, k }) {
      const s = 6.6 + hash(k, 2) * 2.6; g.save(); g.translate(x, y); g.strokeStyle = ink(.75); g.lineWidth = .9; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s * .5); g.stroke(); g.fillStyle = pine ? ['#5d7a4f', '#6b8757', '#557249'][Math.abs(k) % 3] : ['#94a352', '#b09a48', '#829a55'][Math.abs(k) % 3];
      g.beginPath(); if (pine) { g.moveTo(0, -s * 2.1); g.lineTo(s * .62, -s * .95); g.lineTo(s * .34, -s * .95); g.lineTo(s * .8, -s * .3); g.lineTo(-s * .8, -s * .3); g.lineTo(-s * .34, -s * .95); g.lineTo(-s * .62, -s * .95); g.closePath(); } else g.ellipse(0, -s * 1.05, s * .74, s * .72, 0, 0, TAU);
      g.fill(); g.stroke(); g.beginPath(); g.strokeStyle = 'rgba(40,40,16,.35)'; if (pine) { g.moveTo(s * .2, -s * 1.4); g.lineTo(s * .4, -s * .5); } else g.arc(0, -s * 1.05, s * .45, -.3, 1.2); g.stroke(); g.restore();
    }
    // places
    const icon = {
      tent() { g.fillStyle = '#d9763a'; g.beginPath(); g.moveTo(-19, 9); g.lineTo(0, -21); g.lineTo(19, 9); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#5b2f18'; g.beginPath(); g.moveTo(-6, 9); g.lineTo(0, -12); g.lineTo(7, 9); g.fill(); g.beginPath(); g.moveTo(0, -21); g.lineTo(0, -35); g.stroke(); g.fillStyle = '#b3372a'; g.beginPath(); g.moveTo(0, -35); g.lineTo(14, -31); g.lineTo(0, -26); g.fill(); g.stroke(); fire(29, 9); },
      camp() { g.fillStyle = '#7f9a86'; g.beginPath(); g.moveTo(-15, 8); g.lineTo(0, -15); g.lineTo(15, 8); g.closePath(); g.fill(); g.stroke(); fire(22, 8); },
      falls() { g.fillStyle = '#8d8069'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 8, -27); g.lineTo(s * 23, -23); g.lineTo(s * 29, -5); g.lineTo(s * 25, 10); g.lineTo(s * 8, 10); g.closePath(); g.fill(); g.stroke(); } q = g.createLinearGradient(0, -28, 0, 14); q.addColorStop(0, '#8fc3cb'); q.addColorStop(1, '#f6fbf8'); g.fillStyle = q; g.beginPath(); g.moveTo(-8, -28); g.quadraticCurveTo(0, -33, 8, -28); g.lineTo(10, 12); g.lineTo(-10, 12); g.closePath(); g.fill(); g.strokeStyle = '#2b6674'; g.lineWidth = 1.3; for (const x of [-5, -1.5, 2, 5.5]) { g.beginPath(); g.moveTo(x, -24); g.lineTo(x * 1.25, 8); g.stroke(); } g.fillStyle = '#7fb7bd'; g.beginPath(); g.ellipse(0, 14, 21, 7, 0, 0, TAU); g.fill(); g.stroke(); g.strokeStyle = '#fff'; g.beginPath(); g.ellipse(0, 13, 11, 3, 0, 0, TAU); g.stroke(); },
      entry() { g.lineWidth = 2; g.fillStyle = '#7a4c26'; for (const x of [-19, 15]) { g.fillRect(x, -24, 5, 34); g.strokeRect(x, -24, 5, 34); } g.fillStyle = '#efdcae'; g.beginPath(); g.roundRect(-25, -35, 50, 15, 3); g.fill(); g.stroke(); g.fillStyle = '#a33526'; g.beginPath(); g.moveTo(-8, -31); g.lineTo(3, -31); g.lineTo(3, -33.5); g.lineTo(12, -27.5); g.lineTo(3, -21.5); g.lineTo(3, -24); g.lineTo(-8, -24); g.closePath(); g.fill(); },
      anchor() { g.lineWidth = 2.4; g.beginPath(); g.arc(0, -11, 3.4, 0, TAU); g.moveTo(0, -7); g.lineTo(0, 10); g.moveTo(-6, -3); g.lineTo(6, -3); g.moveTo(-10, 3); g.quadraticCurveTo(-8, 11, 0, 11); g.quadraticCurveTo(8, 11, 10, 3); g.stroke(); },
      cave() { icon.falls(); g.fillStyle = 'rgba(30,20,12,.55)'; g.beginPath(); g.ellipse(0, 5, 6, 8, 0, Math.PI, 0); g.fill(); },
      secret() { g.setLineDash([4, 5]); g.beginPath(); g.arc(0, -4, 20, 0, TAU); g.stroke(); g.setLineDash([]); },
      none() {},
    };
    const fire = (x, y) => { g.fillStyle = '#e0872d'; g.beginPath(); g.moveTo(x, y - 13); g.quadraticCurveTo(x + 8, y - 4, x, y); g.quadraticCurveTo(x - 8, y - 4, x, y - 13); g.fill(); g.lineWidth = 1.2; g.stroke(); g.lineWidth = 1.8; };
    for (const p of places) {
      const x = X(p.x), y = X(p.z); g.save(); g.translate(x, y); g.strokeStyle = INK; g.lineWidth = 1.8; icon[p.icon || 'none'](); g.restore();
      if (p.text) { g.font = `${p.big ? 'italic 600 46px' : `600 ${31 * (ctx.big || 1)}px`} Georgia,"Noto Serif","Times New Roman",serif`; g.textAlign = p.side || 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = p.big ? 'rgba(214,236,226,.55)' : 'rgba(244,228,192,.94)'; const tx = x + p.lx, ty = y + p.ly; g.strokeText(p.text, tx, ty); g.fillStyle = p.big ? '#174c59' : '#39210f'; g.fillText(p.text, tx, ty); }
    }
    // title ribbon, compass, border
    g.save(); g.translate(500, 66); g.strokeStyle = INK; g.lineWidth = 2; for (const s of [-1, 1]) { g.fillStyle = '#9d3527'; g.beginPath(); g.moveTo(s * 132, -12); g.lineTo(s * 196, -12); g.lineTo(s * 178, 8); g.lineTo(s * 196, 28); g.lineTo(s * 132, 28); g.closePath(); g.fill(); g.stroke(); } g.fillStyle = '#b8442f'; g.beginPath(); g.moveTo(-158, -24); g.quadraticCurveTo(0, -38, 158, -24); g.lineTo(158, 18); g.quadraticCurveTo(0, 4, -158, 18); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#fff0cd'; g.font = 'italic 600 34px Georgia,"Noto Serif",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Cove & the lake road', 0, -9, 296); g.restore();
    g.save(); g.translate(890, 888); g.strokeStyle = INK; g.fillStyle = 'rgba(243,228,194,.85)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 54, 0, TAU); g.fill(); g.stroke(); g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 47, 0, TAU); g.stroke(); for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * TAU / 8); const l = i % 2 ? 26 : 50; g.beginPath(); g.moveTo(0, -l); g.lineTo(7, -8); g.lineTo(0, 0); g.closePath(); g.fillStyle = i ? '#3d2a18' : '#b8442f'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(0, -l); g.lineTo(-7, -8); g.lineTo(0, 0); g.closePath(); g.fillStyle = '#f7ead0'; g.fill(); g.stroke(); g.restore(); } g.fillStyle = INK; g.font = '700 25px Georgia,serif'; g.textAlign = 'center'; g.fillText('N', 0, -62); g.restore();
    g.strokeStyle = ink(.8); g.lineWidth = 3; g.strokeRect(13, 13, K - 26, K - 26); g.lineWidth = 1; g.strokeRect(20, 20, K - 40, K - 40);
    q = g.createRadialGradient(500, 500, 430, 500, 500, 730); q.addColorStop(0, 'rgba(90,50,16,0)'); q.addColorStop(1, 'rgba(90,50,16,.42)'); g.fillStyle = q; g.fillRect(0, 0, K, K);
    return cv;
  }
  function render(px) {   // keep only the finished picture, not the big canvas
    const my = ++job, cv = draw(px); return new Promise(r => cv.toBlob(b => { cv.width = cv.height = 1; if (!b || my !== job) return r(); const u = URL.createObjectURL(b); img.onload = () => { if (urlNow) URL.revokeObjectURL(urlNow); urlNow = u; drawn = px; r(); }; img.onerror = () => r(); img.src = u; }, 'image/jpeg', .93));
  }

  // ---- moving marks ----
  const svg = { you: '<svg viewBox="-20 -20 40 40" width="40"><circle r="17" fill="#b8442f" opacity=".22" class="pulse"/><path d="M0-14L10 10L0 5L-10 10Z" fill="#d8321f" stroke="#fff6df" stroke-width="2.4" stroke-linejoin="round"/></svg>',
    boat: '<svg viewBox="-16 -16 32 32" width="30"><path d="M-12 3H12L7 11H-7Z" fill="#2f6f8c" stroke="#2b1a0c" stroke-width="1.6"/><path d="M0 1V-13L9 1Z" fill="#fff6df" stroke="#2b1a0c" stroke-width="1.4"/></svg>',
    car: '<svg viewBox="-16 -16 32 32" width="30"><path d="M-13 5V0L-8-1L-5-7H5L9-1L13 0V5Z" fill="#eda52a" stroke="#2b1a0c" stroke-width="1.6" stroke-linejoin="round"/><circle cx="-7" cy="6" r="3.4" fill="#2b1a0c"/><circle cx="7" cy="6" r="3.4" fill="#2b1a0c"/></svg>',
    deer: '<svg viewBox="-14 -18 28 28" width="19"><path d="M-9 8V-1L-10-4L4-4L7-11L12-9L11-6L7-4L6 0V8M-5 8V0M2 8V0M7-11L4-16M7-11L9-17" fill="none" stroke="#2b1a0c" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M-9 7V-1L-10-4L4-4L7-11L12-9L11-6L7-4L6 0V7M-5 7V0M2 7V0" fill="#b06a34" stroke="#c9844a" stroke-width="1.6" stroke-linejoin="round"/></svg>' };
  const el = {}; const mark = (id, kind, x, zz, rot, show = true) => { let e = el[id]; if (!e) { e = el[id] = document.createElement('i'); e.innerHTML = svg[kind]; marks.append(e); } e.hidden = !show; if (!show) return; e.style.left = Math.max(3, Math.min(97, X(x) / 10)) + '%'; e.style.top = Math.max(3, Math.min(97, X(zz) / 10)) + '%'; e.style.transform = `translate(-50%,-50%) scale(${(1 / z * Math.min(1.2, .3 + size / 1050)).toFixed(3)}) rotate(${rot || 0}rad)`; };
  function tick() {
    if (!open) return; const L = live();
    L.deer.forEach((d, i) => mark('deer' + i, 'deer', d.x, d.z, 0, !!S.deer)); if (L.car) mark('car', 'car', L.car.x, L.car.z, 0, L.mode !== 'driving'); mark('boat', 'boat', L.boat.x, L.boat.z, 0, L.mode !== 'sailing');
    mark('you', 'you', L.x, L.z, Math.PI - L.hd); $('mapWhere').textContent = L.where; setTimeout(tick, 120);
  }

  // ---- zoom and pan ----
  const place = () => { const m = size * (z - 1) / 2; px = Math.max(-m, Math.min(m, px)); py = Math.max(-m, Math.min(m, py)); pan.style.transform = `translate(${px}px,${py}px) scale(${z})`; };
  const zoom = (k, cx = 0, cy = 0) => { const n = Math.max(1, Math.min(6, z * k)), f = n / z; px = cx - (cx - px) * f; py = cy - (cy - py) * f; z = n; place(); };
  const mid = e => { const r = paper.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; }, P = new Map(); let gap = 0, lastTap = 0, moved = 0;
  paper.addEventListener('pointerdown', e => { paper.setPointerCapture(e.pointerId); P.set(e.pointerId, mid(e)); gap = 0; moved = 0; });
  paper.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) return; const n = mid(e); P.set(e.pointerId, n); moved += Math.hypot(n[0] - o[0], n[1] - o[1]); if (P.size === 1) { px += n[0] - o[0]; py += n[1] - o[1]; place(); } else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d; } });
  const up = e => { if (!P.delete(e.pointerId)) return; gap = 0; if (e.type === 'pointerup' && moved < 8 && !P.size) { const now = performance.now(); if (now - lastTap < 320) { zoom(z > 2.5 ? 1 / z : 2.2, ...mid(e)); lastTap = 0; } else lastTap = now; } }; paper.addEventListener('pointerup', up); paper.addEventListener('pointercancel', up);
  paper.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0016), ...mid(e)); }, { passive: false });
  $('mapIn').onclick = () => zoom(1.6); $('mapOut').onclick = () => zoom(1 / 1.6); $('mapMe').onclick = () => { const L = live(); z = Math.max(z, 2.6); px = -(X(L.x) / K - .5) * size * z; py = -(X(L.z) / K - .5) * size * z; place(); };

  const fit = () => { size = Math.max(220, Math.min(innerWidth - 44, innerHeight - (innerHeight < 520 ? 40 : 150), 1000)); root.style.setProperty('--s', size + 'px'); place(); };
  addEventListener('resize', () => open && fit());
  async function show() {
    if (open) return; open = true; z = 1; px = py = 0; fit(); root.hidden = false; onToggle && onToggle(true); void root.offsetWidth;
    const want = MAP_SIZES[S.mapq] || 2160, known = ctx.places.map(p => typeof p.text === 'function' ? p.text() : '').join(); if (known !== seen) { seen = known; drawn = 0; } if (!drawn) { await new Promise(r => setTimeout(r, 30)); await render(Math.min(want, 1080)); }
    if (!open) return; root.classList.add('on'); btn.setAttribute('aria-expanded', 'true'); tick(); $('mapClose').focus({ preventScroll: true });
    if (drawn !== want) setTimeout(() => open && drawn !== want && render(want), 950);   // the full-size one swaps in once it has unrolled
  }
  function hide() { if (!open) return; open = false; root.classList.remove('on'); btn.setAttribute('aria-expanded', 'false'); onToggle && onToggle(false); setTimeout(() => { if (!open) root.hidden = true; }, 620); }
  btn.onclick = () => open ? hide() : show(); $('mapClose').onclick = hide; root.addEventListener('pointerdown', e => { if (e.target === root) hide(); });
  return { show, hide, get open() { return open; }, get drawn() { return drawn; }, sync() { btn.hidden = !S.map; if (!S.map) hide(); else if (open && drawn && drawn !== MAP_SIZES[S.mapq]) render(MAP_SIZES[S.mapq]); } };
}
