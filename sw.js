// Offline support. The build fills in VERSION and FILES (see vite.config.ts).
// Pages: network first (always the latest when online), the cached copy when offline.
// Everything else has a content hash in its name, so a cached copy is never stale.
const VERSION = '2e709d006274';
const FILES = ["./","./assets/index-Bdpvd6Ov.css","./assets/index-BGqrQvrQ.js","./assets/worker-D-xuBkIS.js","./manifest.webmanifest","./icons/icon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./icons/apple-touch-icon.png"];
const CACHE = 'sheepshead-' + VERSION;
const PAGE = self.registration.scope; // the game's address, pre-cached as './'

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('sheepshead-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function page(req) {
  const cache = await caches.open(CACHE);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000); // a dead connection counts as offline
    const res = await fetch(req, { cache: 'no-cache', signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) await cache.put(PAGE, res.clone());
    return res;
  } catch {
    // the exact address if we have it (./?tv finds ./), otherwise the game itself
    return (await cache.match(req, { ignoreSearch: true })) ?? (await cache.match(PAGE)) ?? Response.error();
  }
}

async function file(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(req.mode === 'navigate' ? page(req) : file(req));
});
