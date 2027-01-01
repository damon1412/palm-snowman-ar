// The build injects VERSION and FILES. Scope caches to one deployed path
// because GitHub Pages projects can share an origin.
const prefix = 'snow-post:' + self.registration.scope + ':';
const current = prefix + VERSION;
const urls = FILES.map(file => new URL(file, self.registration.scope).href);
const known = new Set(urls);

self.addEventListener('install', event => {
  // Keep the previous release serving open tabs until they close.
  event.waitUntil(caches.open(current).then(cache =>
    cache.addAll(urls.map(url => new Request(url, {cache:'reload'})))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== current) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (!known.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    const hit = await cache.match(url.href);
    if (hit) return hit;
    return fetch(event.request);
  })());
});

self.addEventListener('message', event => {
  if (event.data !== 'check-offline') return;
  event.waitUntil((async () => {
    const cache = await caches.open(current);
    const stored = new Set((await cache.keys()).map(req => req.url));
    const missing = urls.filter(url => !stored.has(url));
    if (missing.length) await cache.addAll(missing);
    event.ports[0].postMessage(true);
  })().catch(() => event.ports[0].postMessage(false)));
});
