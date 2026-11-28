// Network-first service worker: always fresh when online, still opens offline.
const CACHE = 'birddex-v1.2.0';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'data/species.json', 'data/types.json', 'js/card.js', 'js/botd.js', 'js/views/listen.js', 'icons/icon-192.png',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/media.js', 'js/awards.js', 'js/theme.js',
  'js/views/common.js', 'js/views/dex.js', 'js/views/bird.js', 'js/views/log.js', 'js/views/journal.js',
  'js/views/awards.js', 'js/views/nearby.js', 'js/views/settings.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Revalidate with the server every time so updates show up immediately (GitHub Pages caches for 10 minutes).
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
