/* Credentia Safe Static-Asset Service Worker
 * Strictly caches ONLY approved public app shell & static assets.
 * NEVER caches /api/* proxy responses, user files, or security-tool outputs.
 */
const CACHE_NAME = 'credentia-shell-v2';
const STATIC_ASSETS = [
  '/',
  '/offline',
  '/theme-init.js',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // Never cache proxy endpoints

  // HTML navigations: network-first with cached shell / offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('/') || caches.match('/offline')))
    );
    return;
  }

  // Safe static assets: cache-first with background network fallback
  const isSafeStatic =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/brand/') ||
    /\.(png|svg|ico|webp|woff2|webmanifest)$/.test(url.pathname);

  if (isSafeStatic) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
      )
    );
  }
});
