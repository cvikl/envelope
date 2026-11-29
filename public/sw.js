// Keeps Envelope usable offline after the first visit: same-origin files (the app, the text
// recognition engine and its English model) are served from a local cache. Requests to other
// origins, including Firebase AI Logic, are never cached or touched.
const CACHE = "envelope-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      } catch {
        const hit = await cache.match(e.request);
        if (hit) return hit;
        throw new Error("offline and not cached");
      }
    }),
  );
});
