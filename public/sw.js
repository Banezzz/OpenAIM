const CACHE_NAME = 'openaim-shell-v7';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

// Evicts every older cache: previous `openaim-shell-*` versions and the pre-v7 `openaim-static-v1`
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

function isHtml(res) {
  return (res.headers.get('content-type') || '').includes('text/html');
}

// Hashed Vite bundles never change, so a cached copy is always valid. A missing chunk must reach the
// page as the network's own answer: an SPA fallback document or an error is passed through, not kept.
async function respondWithAsset(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request);
  if (cached && !isHtml(cached)) return cached;

  const res = await fetch(event.request);
  if (res.status === 200 && !isHtml(res)) {
    event.waitUntil(cache.put(event.request, res.clone()));
  }
  return res;
}

// HTML navigation / shell: network-first with offline fallback
async function respondWithShell(event) {
  try {
    const res = await fetch(event.request);
    if (res.status === 200 && isHtml(res)) {
      const clone = res.clone();
      event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone)));
    }
    return res;
  } catch (err) {
    const cached = await caches.match('/index.html');
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/healthz') return;

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(respondWithAsset(event));
    return;
  }

  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(respondWithShell(event));
  }
});
