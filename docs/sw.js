// Birddex service worker.
// App files: network-first (always fresh when online, still opens offline).
// Sound ID model (birdnet/): cache-first in its own cache that version updates never delete,
// so the 52 MB model downloads once per phone.
const CACHE = 'birddex-v1.9.0';
const MODEL_CACHE = 'birddex-birdnet-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'data/species.json', 'data/types.json', 'icons/icon-192.png', 'icons/logo.svg', 'icons/emblem.svg',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/media.js', 'js/awards.js', 'js/theme.js', 'js/card.js', 'js/botd.js',
  'js/views/common.js', 'js/views/dex.js', 'js/views/bird.js', 'js/views/log.js', 'js/views/journal.js',
  'js/views/awards.js', 'js/views/nearby.js', 'js/views/settings.js', 'js/views/listen.js', 'js/finder.js', 'js/cropper.js', 'js/diag.js', 'js/views/report.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== MODEL_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/birdnet/') || url.pathname.includes('/finder/')) {
    e.respondWith(caches.open(MODEL_CACHE).then(async c => {
      const hit = await c.match(url.pathname);
      if (hit) return hit;
      const res = await fetch(e.request.url);
      if (res.ok) await c.put(url.pathname, res.clone());
      return res;
    }));
    return;
  }
  // Revalidate with the server every time so updates show up immediately (GitHub Pages caches for 10 minutes).
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
