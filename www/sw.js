// Offline support: serve the app shell from cache, refresh it in the background.
const CACHE = 'kharcha-v3';
const SHELL = ['./', 'index.html', 'styles.css?v=3', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png',
  'js/app.js', 'js/store.js', 'js/parser.js', 'js/categories.js', 'js/analytics.js', 'js/charts.js',
  'js/demo.js', 'js/sms-source.js', 'js/export.js', 'js/importers.js'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(res => { if (res.ok) caches.open(CACHE).then(c => c.put(e.request, res.clone())); return res; }).catch(() => hit);
    return hit || net;
  }));
});
