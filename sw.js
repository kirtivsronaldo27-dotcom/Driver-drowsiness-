const CACHE = "drowsy-mobile-v2";

self.addEventListener("install", e => {
    self.skipWaiting();
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "./index.html", "./app.js", "./manifest.json"])));
});

// Remove old caches so updated files (like the alarm) are picked up
self.addEventListener("activate", e => {
    e.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

// Network first, fall back to cache when offline
self.addEventListener("fetch", e => {
    if (e.request.method !== "GET") return;
    e.respondWith(
        fetch(e.request)
            .then(r => {
                if (r.ok && new URL(e.request.url).origin === location.origin) {
                    const copy = r.clone();
                    caches.open(CACHE).then(c => c.put(e.request, copy));
                }
                return r;
            })
            .catch(() => caches.match(e.request))
    );
});
