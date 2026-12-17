/* Prestige Bikes — Ehaliyagoda phone app service worker.
   Cache-first for every app file so the app runs offline. Bump CACHE on every release:
   the new worker precaches, skips waiting, deletes its OWN old caches, and the page offers a reload.
   Other apps share this origin (github.io, e.g. the Head Office app), so only 'ehl-phone-*' caches are deleted. */
const PREFIX = 'ehl-phone-';
const CACHE = PREFIX + 'v13';
const FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/store.js',
  './js/pdf.js',
  './js/server.js',
  './js/sync.js',
  './js/app.js',
  './vendor/xlsx.full.min.js',
  './vendor/jspdf.umd.min.js',
  './vendor/jspdf.plugin.autotable.min.js',
  './vendor/pdf-lib.min.js',
  './img/icon-192.png',
  './img/icon-512.png',
  './img/logo.png',
  './img/logo-day.png',
  './img/logo_doc.jpg',
  './img/logo_invoice.jpg',
  './img/autovillage.png',
  './templates/PDI.pdf',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((u) => new Request(u, {cache: 'reload'}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;  // GitHub API etc. go to the network
  e.respondWith(
    caches.match(req, {ignoreSearch: true}).then((hit) =>
      hit || fetch(req).catch((err) => {
        if (req.mode === 'navigate') return caches.match('./index.html');
        throw err;
      })
    )
  );
});
