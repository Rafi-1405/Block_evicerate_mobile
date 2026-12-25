/* Block Eviscerate Mobile — 100% Offline-First Service Worker
 * Pre-caches all local app files on install and serves strictly from cache
 * during play so turning off internet never affects gameplay.
 */
const CACHE_NAME = 'bem-offline-v1.0.0';
const LOCAL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './vendor/three.min.js',
  './js/config.js',
  './js/polycut.js',
  './js/puzzle.js',
  './js/matcap.js',
  './js/faces.js',
  './js/audio.js',
  './js/physics3d.js',
  './js/engine3d.js',
  './js/cutscenes.js',
  './js/loops.js',
  './js/updater.js',
  './js/main.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(LOCAL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // Allow manual GitHub Releases update checks to hit the network directly
  if (url.hostname === 'api.github.com' || url.hostname.endsWith('githubusercontent.com')) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request))
  );
});
