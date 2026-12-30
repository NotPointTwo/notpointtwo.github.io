// Opens from cache so the app works offline, and refreshes the cache in the
// background: a new version shows up the next time the app is opened.
const CACHE = "japanese-vocab-v1";
const FILES = ["./", "style.css", "app.js", "manifest.webmanifest", "icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  const refresh = caches.open(CACHE).then(async (cache) => {
    const res = await fetch(e.request.url, { cache: "no-cache" });
    if (res.ok) await cache.put(e.request.url, res.clone());
    return res;
  });
  e.waitUntil(refresh.catch(() => {}));
  e.respondWith(
    caches.open(CACHE).then((c) => c.match(e.request.url, { ignoreSearch: true })).then((hit) => hit || refresh)
  );
});
