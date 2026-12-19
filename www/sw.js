// Offline cache: network first for the page, cache first for everything else.
// CACHE is renamed on every Pages deploy (see .github/workflows/pages.yml), so no manual bump is needed.
const CACHE = 'cove-v30';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './index.html', './js/main.js', './js/audio.js', './js/core/perf.js', './js/core/device.js', './js/world/underwater.js', './js/world/diving-view.js', './js/world/dive-garden.js', './js/player/swim-arms.js', './js/world/terrain-height.js', './js/world/hidden-falls.js', './js/world/train-valley.js', './js/world/road.js', './js/world/road-data.js', './js/world/vehicles.js', './js/world/waterfall.js', './js/modes/driving.js', './js/ui/map.js', './js/activities/yoga.js', './js/activities/radio.js', './yoga/index.html', './yoga/sounds.js', './vendor/three.module.js', './manifest.webmanifest', './models/fishing_boat.glb']).catch(() => {}))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const nav = e.request.mode === 'navigate';
  e.respondWith((nav ? fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request))
    : caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }))));
});
