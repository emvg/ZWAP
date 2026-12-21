// Données d'un joueur : fiche complète (cache 12 h) et résumé pour les profils enregistrés (cache 6 h).
import { api } from "../api.js";
import { app } from "../app-state.js";
import { recordLevel } from "./stats.js";
import { clubName, dateNumber } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

const PL_KEY = "zwap_pl2",
  PLAYERS_PER_REQUEST = 10, // = MAX_PLAYERS du Worker (worker/src/services/players-batch.js)
  PL_TTL = 12 * 3600e3,
  FRESH_MIN = 30 * 60e3, // une fiche lue il y a moins de 30 minutes n'est jamais relue
  plp = {};

// Mémorise une fiche (et garde au plus 400 à 500 fiches en réserve).
// lite : fiche lue sans les points (niveaux d'un tournoi) ; elle suffit pour un niveau, pas pour afficher la fiche.
function storePlayer(id, r, lite) {
  app.playerCache[id] = lite ? { r: r, ts: Date.now(), lite: 1 } : { r: r, ts: Date.now() };
  const ks = Object.keys(app.playerCache);
  if (ks.length > 500) {
    ks.sort((a, b) => app.playerCache[a].ts - app.playerCache[b].ts)
      .slice(0, ks.length - 400)
      .forEach((k) => delete app.playerCache[k]);
  }
}

const dayNumber = (ts) => {
  const d = new Date(ts);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
};

// Vrai si la fiche gardée date d'avant la fin d'un tournoi déjà commencé (des matchs ont pu être joués depuis),
// et qu'elle a plus de 30 minutes. tournaments = [{ debut, fin }] au format « jj/mm/aaaa ».
function staleForTournaments(c, tournaments) {
  if (!tournaments || Date.now() - c.ts < FRESH_MIN) return false;
  const today = dayNumber(Date.now()),
    saved = dayNumber(c.ts);
  return tournaments.some((t) => {
    const a = t && dateNumber(t.debut),
      b = t && dateNumber(t.fin);
    return a != null && b != null && a <= today && b >= saved;
  });
}

// tournaments (facultatif) : tournois du joueur qu'on est en train de consulter ; s'il en a un en cours
// (ou terminé depuis la dernière lecture de sa fiche), on relit la fiche au lieu d'utiliser le cache de 12 h.
export function getPlayer(id, tournaments) {
  const now = Date.now();
  app.playerCache = app.playerCache || readJSON(PL_KEY, {}) || {};
  const c = app.playerCache[id];
  if (c && !c.lite && now - c.ts < PL_TTL && !staleForTournaments(c, tournaments)) return Promise.resolve(c.r);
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

// Fiches de plusieurs joueurs (pour leur niveau) : une requête par lot de PLAYERS_PER_REQUEST au lieu d'une par joueur.
// Elles sont demandées « lite » (sans les points : deux fois moins de travail pour le Worker) ; un Worker plus ancien
// renvoie la fiche complète, gardée alors comme telle. Les fiches qui manquent encore (erreur, lot refusé) sont
// redemandées une à une. Renvoie { id: fiche }.
const fresh = (c, now) => c && now - c.ts < PL_TTL;
export async function getPlayers(ids) {
  app.playerCache = app.playerCache || readJSON(PL_KEY, {}) || {};
  const now = Date.now();
  const missing = ids.filter((id) => !plp[id] && !fresh(app.playerCache[id], now)).sort();
  const batches = [];
  for (let i = 0; i < missing.length; i += PLAYERS_PER_REQUEST) batches.push(missing.slice(i, i + PLAYERS_PER_REQUEST));
  await Promise.all(
    batches.map(async (batch) => {
      try {
        const r = (await api("/api/players?ids=" + batch.join(",") + "&lite=1")).joueurs || {};
        batch.forEach((id) => {
          if (r[id]) storePlayer(id, r[id], !("points" in r[id]));
        });
        writeJSON(PL_KEY, app.playerCache);
      } catch {}
    })
  );
  const out = {};
  await Promise.all(
    ids.map(async (id) => {
      const c = app.playerCache[id];
      if (fresh(c, Date.now())) out[id] = c.r;
      else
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
    club: clubName(x.club && x.club.nom),
    saison: x.saison,
    aff: x.premiere_affiliation,
    actif: x.actif_depuis,
    nom: x.nom,
  };
  recordLevel(id, x.valeur_double);
  setPlayerSummary(id, v);
  return v;
}
