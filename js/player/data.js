// Données d'un joueur : fiche complète (cache 12 h) et résumé pour les profils enregistrés (cache 6 h).
import { api } from "../api.js";
import { app } from "../app-state.js";
import { recordLevel } from "./stats.js";
import { readJSON, writeJSON } from "../util/storage.js";

const PL_KEY = "zwap_pl2",
  PLAYERS_PER_REQUEST = 10, // = MAX_PLAYERS du Worker (worker/src/services/players-batch.js)
  PL_TTL = 12 * 3600e3,
  plp = {};

// Mémorise une fiche (et garde au plus 400 à 500 fiches en réserve).
function storePlayer(id, r) {
  app.playerCache[id] = { r: r, ts: Date.now() };
  const ks = Object.keys(app.playerCache);
  if (ks.length > 500) {
    ks.sort((a, b) => app.playerCache[a].ts - app.playerCache[b].ts)
      .slice(0, ks.length - 400)
      .forEach((k) => delete app.playerCache[k]);
  }
}

export function getPlayer(id) {
  const now = Date.now();
  app.playerCache = app.playerCache || readJSON(PL_KEY, {}) || {};
  const c = app.playerCache[id];
  if (c && now - c.ts < PL_TTL) return Promise.resolve(c.r);
  return (
    plp[id] ||
    (plp[id] = api("/api/player?id=" + id).then(
      (r) => {
        delete plp[id];
        storePlayer(id, r);
        writeJSON(PL_KEY, app.playerCache);
        return r;
      },
      (e) => {
        delete plp[id];
        throw e;
      }
    ))
  );
}

// Fiches de plusieurs joueurs : une requête par lot de PLAYERS_PER_REQUEST au lieu d'une par joueur.
// Les fiches qui manquent encore (erreur, lot refusé) sont redemandées une à une. Renvoie { id: fiche }.
export async function getPlayers(ids) {
  app.playerCache = app.playerCache || readJSON(PL_KEY, {}) || {};
  const now = Date.now();
  const missing = ids
    .filter((id) => {
      const c = app.playerCache[id];
      return !plp[id] && !(c && now - c.ts < PL_TTL);
    })
    .sort();
  const batches = [];
  for (let i = 0; i < missing.length; i += PLAYERS_PER_REQUEST) batches.push(missing.slice(i, i + PLAYERS_PER_REQUEST));
  await Promise.all(
    batches.map(async (batch) => {
      try {
        const r = (await api("/api/players?ids=" + batch.join(","))).joueurs || {};
        batch.forEach((id) => {
          if (r[id]) storePlayer(id, r[id]);
        });
        writeJSON(PL_KEY, app.playerCache);
      } catch {}
    })
  );
  const out = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        out[id] = await getPlayer(id);
      } catch {}
    })
  );
  return out;
}

const PI_KEY = "zwap_pinfo";

export const getPlayerSummary = (id) => (readJSON(PI_KEY, {}) || {})[id];

const setPlayerSummary = (id, x) => {
  const m = readJSON(PI_KEY, {}) || {};
  m[id] = x;
  writeJSON(PI_KEY, m);
};

export async function loadPlayerSummary(id) {
  const c = getPlayerSummary(id);
  if (c && Date.now() - c.ts < 6 * 3600e3) return c;
  const x = await getPlayer(id);
  const v = {
    ts: Date.now(),
    v: x.valeur_double,
    club: (x.club && x.club.nom) || "",
    saison: x.saison,
    aff: x.premiere_affiliation,
    actif: x.actif_depuis,
    nom: x.nom,
  };
  recordLevel(id, x.valeur_double);
  setPlayerSummary(id, v);
  return v;
}
