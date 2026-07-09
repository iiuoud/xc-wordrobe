// ===== Service Worker：缓存资源实现离线 =====
const CACHE = 'wardrobe-v5';
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  './icon.png',
  './lib/jszip.min.js',
  './lib/html2canvas.min.js',
  './lib/moveable.min.js',
  './lib/background-removal/index.mjs',
  './lib/onnxruntime/ort.all.min.mjs',
  './lib/onnxruntime/ort.webgpu.min.mjs',
  './lib/framework7/framework7-bundle.js',
  './lib/f7-bundle.css',
  './lib/framework7-icons.css',
  './lib/fonts/Framework7Icons-Regular.woff2',
  './lib/fonts/Framework7Icons-Regular.woff',
  './lib/fonts/Framework7Icons-Regular.ttf',
  './css/app.css',
  './js/db.js',
  './js/utils.js',
  './js/image-prep.js',
  './js/background-removal.js',
  './js/pages/wardrobe-main.js',
  './js/pages/detail.js',
  './js/pages/outfit-main.js',
  './js/pages/outfit-editor.js',
  './js/pages/outfit-detail.js',
  './js/pages/settings.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        const url = new URL(e.request.url);
        if (resp.ok && url.origin === self.location.origin) {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
