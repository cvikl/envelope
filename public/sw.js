// Keeps Envelope usable offline after the first visit: same-origin files (the app, the text
// recognition engine and its English model) are served from a local cache. The page sends the
// list of files it has loaded, so they are cached even before this worker controlled the page.
// Requests to other origins, including Firebase AI Logic, are never cached or touched.
const CACHE = "envelope-v9";
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/index.html"])).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  const urls = (e.data && e.data.precache) || [];
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.filter((u) => new URL(u).origin === self.location.origin).map((u) => c.add(u).catch(() => {})))));
});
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
        const hit = (await cache.match(e.request)) || (e.request.mode === "navigate" ? await cache.match("/") : undefined);
        if (hit) return hit;
        throw new Error("offline and not cached");
      }
    }),
  );
});
