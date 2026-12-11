const CACHE_NAME = 'openaim-shell-v7';
const APP_SHELL = ['/manifest.webmanifest', '/icon.svg'];

// Stores a document only after everything it needs to start, so a cached document always has its
// bundles next to it. `index.html` names the hashed entry bundles; the lazy map packs are not among
// them. Any failure rejects before the cached document changes, which keeps the previous release.
// `canCommit` is asked once the bundles are stored, because a newer document may be cached by then.
async function cacheHtmlWithEntryAssets(
  cache,
  htmlResponse,
  extraPaths = [],
  canCommit = () => true,
) {
  const html = await htmlResponse.clone().text();
  const assets = html.match(/\/assets\/[^"'\s>]+/g) ?? [];
  // Maintenance pages and captive portals also answer 200 with HTML, but cannot start the app.
  if (assets.length === 0 || !html.includes('id="root"')) {
    throw new Error('Invalid OpenAim shell document');
  }

  await Promise.all(
    [...new Set([...extraPaths, ...assets])].map(async (path) => {
      // Hashed bundles are immutable: a cached copy, or the one the page just downloaded, is current.
      const isHashed = path.startsWith('/assets/');
      if (isHashed) {
        const existing = await cache.match(path);
        if (existing && !isHtml(existing)) return;
      }
      const res = await fetch(new Request(path, { cache: isHashed ? 'default' : 'reload' }));
      if (!res.ok || isHtml(res)) throw new Error(`Cannot cache ${path} (${res.status})`);
      await cache.put(path, res);
    }),
  );
  if (!canCommit()) return;
  await cache.put('/', htmlResponse.clone());
  await cache.put('/index.html', htmlResponse);
}

// `activate` deletes the previous release's cache, so this one must be able to start the app on its
// own. A failure rejects the install, which keeps the previous worker and its complete cache.
async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const index = await fetch(new Request('/index.html', { cache: 'reload' }));
  if (!index.ok || !isHtml(index)) throw new Error(`Cannot cache /index.html (${index.status})`);
  await cacheHtmlWithEntryAssets(cache, index, APP_SHELL);
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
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

// Overlapping navigations finish caching in any order; only the latest one may replace the document.
let latestShellNavSeq = 0;

// HTML navigation / shell: network-first with offline fallback
async function respondWithShell(event) {
  const seq = ++latestShellNavSeq;
  try {
    const res = await fetch(event.request);
    if (res.status === 200 && isHtml(res)) {
      const clone = res.clone();
      event.waitUntil(
        caches
          .open(CACHE_NAME)
          .then((cache) =>
            cacheHtmlWithEntryAssets(cache, clone, [], () => seq === latestShellNavSeq),
          )
          .catch(() => {}),
      );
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
