/* Credentia Safe Static-Asset Service Worker
 * Strictly caches ONLY approved public app shell, hashed Vite bundles, and brand/tool icons.
 * NEVER caches /api/* proxy responses, /.well-known/* discovery manifests, /engine* scripts,
 * user files, or security-tool outputs.
 */
const CACHE_NAME = 'credentia-shell-v3';
const STATIC_ASSETS = [
  '/',
  '/offline',
  '/theme-init.js',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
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

  // Never intercept dynamic APIs, Agentic Resource Discovery docs, or Engine installers
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/.well-known/') ||
    url.pathname === '/engine.ps1' ||
    url.pathname === '/engine.sh' ||
    url.pathname === '/engine-manifest.json'
  ) {
    return;
  }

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

  // Content-hashed Vite JS/CSS/font bundles: cache-first for instant repeat loads
  const isHashedBundle =
    url.pathname.startsWith('/assets/') && /\.(js|css|woff2)$/.test(url.pathname);

  if (isHashedBundle) {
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
    return;
  }

  // Tool & brand images (/icons/, /brand/, root icons, manifest, theme-init):
  // stale-while-revalidate so cached logos render in 0ms and stay fresh in background
  const isRevalidatingImageOrShell =
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/brand/') ||
    url.pathname === '/theme-init.js' ||
    /\.(png|jpg|jpeg|svg|ico|webp|woff2|webmanifest)$/.test(url.pathname);

  if (isRevalidatingImageOrShell) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkPromise = fetch(request)
            .then((response) => {
              if (response.ok) {
                cache.put(request, response.clone()).catch(() => {});
              }
              return response;
            })
            .catch(() => cached);

          return cached || networkPromise;
        })
      )
    );
  }
});
