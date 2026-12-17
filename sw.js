// Service worker : fait fonctionner l'app hors ligne.
// À chaque ajout / suppression / renommage d'un fichier de l'app, mettre FILES à jour (le test « npm test » le vérifie)
// et changer le numéro de CACHE pour que les téléphones rechargent tout.
const CACHE = "zwap-v6";
const FILES = [
  "./",
  "index.html",
  "manifest.json",
  "icon-192.png",
  "icon-512.png",
  "css/base.css",
  "css/fonts.css",
  "css/calc.css",
  "css/components.css",
  "css/install.css",
  "css/layout.css",
  "css/player.css",
  "css/radio.css",
  "css/settings.css",
  "css/stats.css",
  "css/tournament.css",
  "css/tournaments-tab.css",
  "fonts/bricolage-grotesque-latin-500-normal.woff2",
  "fonts/bricolage-grotesque-latin-700-normal.woff2",
  "fonts/bricolage-grotesque-latin-800-normal.woff2",
  "js/api.js",
  "js/app-state.js",
  "js/calc.js",
  "js/install.js",
  "js/main.js",
  "js/radio.js",
  "js/register-sw.js",
  "js/settings.js",
  "js/tabs.js",
  "js/tournaments.js",
  "js/update.js",
  "js/player/data.js",
  "js/player/favs.js",
  "js/player/fiche.js",
  "js/player/search.js",
  "js/player/stats.js",
  "js/player/tournament-list.js",
  "js/tournament/detail.js",
  "js/tournament/info.js",
  "js/tournament/model.js",
  "js/tournament/pools.js",
  "js/tournament/tree.js",
  "js/util/dom.js",
  "js/util/calendar.js",
  "js/util/format.js",
  "js/util/storage.js",
  "js/util/toast.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour recevoir les mises à jour) ; si le réseau met plus de 2,5 s
// (mauvaise couverture), on affiche tout de suite la copie en cache.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes("/radio/") || req.headers.has("range")) return; // la musique passe directement
  const fromCache = () => caches.match(req).then((r) => r || caches.match("index.html"));
  const net = fetch(req).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
    return res;
  });
  const slow = new Promise((res) => setTimeout(() => res(fromCache()), 2500));
  e.respondWith(Promise.race([net.catch(fromCache), slow]).then((r) => r || net));
});
