const CACHE = "zwap-v4";
const FILES = ["./", "index.html", "manifest.json", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour recevoir les mises à jour) ; si le réseau met plus de 2,5 s
// (mauvaise couverture), on affiche tout de suite la copie en cache.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes("/radio/") || req.headers.has("range")) return; // la musique passe directement
  const fromCache = () => caches.match(req).then(r => r || caches.match("index.html"));
  const net = fetch(req).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
    return res;
  });
  const slow = new Promise(res => setTimeout(() => res(fromCache()), 2500));
  e.respondWith(Promise.race([net.catch(fromCache), slow]).then(r => r || net));
});