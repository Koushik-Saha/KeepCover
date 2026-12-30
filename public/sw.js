// KeepCover service worker — keeps the app usable on a bad connection.
//  - Static build files (/_next/static): cache-first (they are content-hashed).
//  - Page loads: network-first; on failure, show the last copy we saw.
//    Only a few member pages are kept, and the cache is cleared on sign-out.
//  - API calls are never cached. New hours made offline are queued in
//    IndexedDB by the page itself and uploaded later.
const STATIC = "kc-static-v1";
const PAGES = "kc-pages-v1";
const CACHEABLE_PAGES = ["/dashboard", "/hours/new", "/hours"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("kc-") && k !== STATIC && k !== PAGES).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "clear-pages") event.waitUntil(caches.delete(PAGES));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate" && CACHEABLE_PAGES.includes(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.pathname, { cacheName: PAGES })) || Response.error()),
    );
  }
});
