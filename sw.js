// Macht die App offline nutzbar. Bei jeder Änderung an den Dateien VERSION erhöhen.
const VERSION = 'kilocoach-5';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'js/app.js', 'js/domain.js', 'js/store.js', 'js/ai.js', 'js/scan.js', 'js/products.js',
  'data/bls_4_0.tsv', 'lib/zxing-reader.js', 'lib/zxing_reader.wasm', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('kilocoach-') && x !== VERSION).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
