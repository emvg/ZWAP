// Service worker : l'app s'ouvre tout de suite depuis le cache de l'appareil, même sans réseau ou avec une très mauvaise couverture
// (salle de sport, train…), au lieu d'attendre le réseau fichier par fichier.
//
// Fonctionnement :
// - Chaque version de l'app a son propre cache « zwap-<version> », rempli EN ENTIER à l'installation (fichiers relus sur le
//   serveur, pas depuis le cache du navigateur). Si un seul fichier manque, la nouvelle version n'est pas adoptée et
//   l'ancienne reste en place : jamais de mélange entre deux versions.
// - Une fois installée, la nouvelle version sert les pages suivantes ; le bandeau « Nouvelle version » (js/update.js) propose
//   de recharger pour l'appliquer.
// - BUILD et FINGERPRINT sont mis à jour par « npm run bump » (à lancer avant chaque mise en ligne) : c'est le changement de
//   ce fichier qui fait installer la nouvelle version sur les téléphones.
// - À chaque ajout / suppression / renommage d'un fichier de l'app, mettre FILES à jour (le test « npm test » le vérifie).
// - En développement (localhost), le réseau reste prioritaire pour voir ses modifications tout de suite.
const BUILD = "20261221-1937";
const FINGERPRINT = "b9cdb490cddb";
const CACHE = "zwap-" + BUILD + "-" + FINGERPRINT;
const DEV = location.hostname === "localhost";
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
  // cache: "reload" : on veut les fichiers du serveur, pas ceux du cache HTTP du navigateur
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
      .catch((err) => caches.delete(CACHE).then(() => Promise.reject(err))) // échec : on ne garde rien de cette version
  );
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

// Développement : réseau d'abord, la copie en cache seulement si le réseau ne répond pas dans les 2,5 s.
function networkFirst(req) {
  const fromCache = () =>
    caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then((r) => r || caches.match("index.html"));
  const net = fetch(req).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
    return res;
  });
  const slow = new Promise((res) => setTimeout(() => res(fromCache()), 2500));
  return Promise.race([net.catch(fromCache), slow]).then((r) => r || net);
}

// Production : la copie de la version installée d'abord (réponse immédiate) ; le réseau seulement pour un fichier inconnu.
function cacheFirst(req) {
  return caches
    .match(req, { cacheName: CACHE, ignoreSearch: true })
    .then(
      (hit) =>
        hit ||
        fetch(req).catch(() =>
          req.mode === "navigate" ? caches.match("index.html", { cacheName: CACHE }) : Response.error()
        )
    );
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes("/radio/") || req.headers.has("range")) return; // la musique passe directement
  if (req.cache === "no-store") return; // vérification de version (js/update.js) : toujours le réseau
  e.respondWith(DEV ? networkFirst(req) : cacheFirst(req));
});
