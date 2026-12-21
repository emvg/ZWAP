// Infos des tournois (nom, dates, club) : cache local, chargement par lots, période (en cours / à venir / passé).
import { api, BRIEF_BATCH } from "../api.js";
import { app } from "../app-state.js";
import { showLoading } from "./detail.js";
import { dateNumber } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

export const staleInfos = {};

export const tournamentInfo = {};

export const tournamentLabel = (id) => {
  const i = tournamentInfo[id] || {};
  return (i.nom || "Tournoi") + " (" + id + ")";
};

export const tournamentUrl = (id) => "https://player-padel.tppwb.be/Competitions/TournamentDetail/" + id;

export const periodById = {};

export function periodOf(i) {
  const a = dateNumber(i.debut),
    b = dateNumber(i.fin),
    n = new Date(),
    t = n.getFullYear() * 10000 + (n.getMonth() + 1) * 100 + n.getDate();
  if (a == null || b == null) return null;
  return t < a ? "venir" : t > b ? "passe" : "cours";
}

// Chaque tournoi n’appartient qu’à une seule période : tstat[id] est toujours "cours", "venir" ou "passe".
const TB_KEY = "zwap_tb2",
  TB_TTL = 6 * 3600e3;

const tbLoad = () => app.briefCache || (app.briefCache = readJSON(TB_KEY, {}) || {});

// Un tournoi terminé ne change plus : si la fiche a été relevée au moins 2 jours après sa fin, on la garde 60 jours au lieu de 6 h
// (moins d'attente à la recherche d'un joueur, et moins de requêtes au Worker).
const TB_TTL_DONE = 60 * 86400e3;
function briefFresh(c) {
  const age = Date.now() - c.ts;
  if (age < TB_TTL) return true;
  if (age >= TB_TTL_DONE) return false;
  const f = dateNumber(c.x && c.x.fin);
  if (f == null) return false;
  const end = new Date(Math.floor(f / 10000), Math.floor((f % 10000) / 100) - 1, f % 100).getTime();
  return c.ts > end + 2 * 86400e3;
}

export const briefGet = (id, any) => {
  const c = tbLoad()[id];
  return c && (any || briefFresh(c)) ? c.x : null;
};

export function briefSave(xs) {
  const m = tbLoad(),
    now = Date.now();
  (xs || []).forEach((x) => {
    if (x && x.nom) m[x.id] = { x: x, ts: now };
  });
  const ks = Object.keys(m);
  if (ks.length > 700) {
    ks.sort((a, b) => m[a].ts - m[b].ts)
      .slice(0, ks.length - 600)
      .forEach((k) => delete m[k]);
  }
  writeJSON(TB_KEY, m);
}

export function infoFromBrief(x) {
  const m = String(x.club || "").match(/\((\d+)\)\s*$/);
  return {
    nom: x.nom,
    debut: x.debut,
    fin: x.fin,
    club_nom: x.club ? String(x.club).replace(/\s*\(\d+\)\s*$/, "") : null,
    club_id: x.club_id || (m && m[1]) || null,
  };
}

// onProgress(fait, total) : appelée après chaque lot de tournois lus (à la place du message de chargement).
export async function loadInfos(list, p, quiet, onProgress) {
  list.forEach((t) => {
    if (!tournamentInfo[t.id]) {
      const x = briefGet(t.id);
      if (x) tournamentInfo[t.id] = infoFromBrief(x);
    }
  });
  const ids = list.map((t) => t.id).filter((id) => !tournamentInfo[id] || staleInfos[id]);
  const groups = [];
  for (let i = 0; i < ids.length; i += BRIEF_BATCH) groups.push(ids.slice(i, i + BRIEF_BATCH));
  let next = 0,
    done = 0;
  const work = async () => {
    while (next < groups.length && app.player === p) {
      const g = groups[next++];
      let r = null;
      for (let k = 0; k < 2 && !r; k++) {
        try {
          r = (await api("/api/tournaments-brief?v=3&ids=" + g.join(","))).tournois;
        } catch {}
      }
      (r || []).forEach((x) => {
        if (x.nom) {
          tournamentInfo[x.id] = infoFromBrief(x);
          delete staleInfos[x.id];
        }
      });
      briefSave(r);
      done += g.length;
      if (app.player === p && onProgress) onProgress(Math.min(done, ids.length), ids.length);
      else if (app.player === p && !quiet)
        showLoading("Je cherche les tournois\u2026 " + Math.min(done, ids.length) + "/" + ids.length);
    }
  };
  await Promise.all([work(), work(), work()]);
}
