// Immutable offline snapshot for this release. Localhost does not register this worker.
const CACHE = 'beyond-surface-v0.2.8';
const FILES = ['./index.html','./styles.css?v=028','./questions.js?v=028','./storage.js?v=028','./app.js?v=028','./scanner.js?v=028','./manifest.json?v=028','./icon-192.png','./icon-512.png'];
const absolute = path => new URL(path, self.registration.scope).href;
const allowed = new Set(FILES.map(absolute));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Force a fresh release snapshot rather than accepting older HTTP-cached resources.
    await cache.addAll(FILES.map(path => new Request(absolute(path), {cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('beyond-surface-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (['localhost','127.0.0.1','[::1]'].includes(url.hostname)) return;
  if (request.mode === 'navigate') {
    // Only the current release snapshot is used offline. Never overwrite the snapshot with an online page.
    event.respondWith((async () => {
      try {
        const response = await fetch(request, {cache:'no-store'});
        if (response.ok) return response;
      } catch (_) {}
      const cache = await caches.open(CACHE);
      return (await cache.match(absolute('./index.html'))) || Response.error();
    })());
  } else if (allowed.has(url.href)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const stored = await cache.match(request);
      return stored || fetch(request, {cache:'no-store'});
    })());
  }
});
