// Lecture des poules et tableaux d'un tournoi (équipes, matchs, arbre) et recherche d'un joueur dedans.
import { parse } from "node-html-parser";
import { BASE } from "../config.js";
import { txt } from "../html.js";

export function extractTeams(html) {
  const root = parse(html);
  const statNames = ["J", "V", "D", "SG", "SP", "JG", "JP", "LL"];
  const teams = [];

  for (const row of root.querySelectorAll("table.serieTable tbody tr.rgRow")) {
    const cells = row.querySelectorAll("td");
    const links = row.querySelectorAll("td.playerContainer a[data-url]");
    if (!cells.length || links.length < 2) continue;

    const params = new URL(links[0].getAttribute("data-url"), BASE).searchParams;

    const team = {
      joueurs: [
        { nom: txt(links[0]), id: params.get("PlayerAffiliationNumber") },
        { nom: txt(links[1]), id: params.get("PlayerAffiliationNumber2") },
      ],
      club: params.get("PlayerClubName") || "",
      statistiques: {},
    };
    statNames.forEach((name, i) => {
      if (cells[i + 1]) team.statistiques[name] = txt(cells[i + 1]);
    });
    teams.push(team);
  }
  return teams;
}

export function extractMatches(html) {
  const m = html.match(/var\s+drawData\s*=\s*(\[.*?\])\s*;\s*var\s+html/s);
  if (!m) return [];
  let draw;
  try {
    draw = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const out = [];
  for (const round of draw) {
    for (const g of round) {
      if (!g || typeof g !== "object") continue;
      out.push({
        equipe: {
          joueurs: [
            { nom: g.name, id: g.id },
            { nom: g.nameB, id: g.idB },
          ],
        },
        horaire: g.matchScheduled,
        score: g.score,
        match_id: g.matchId,
        position: g.drawPosition,
      });
    }
  }
  return out;
}

// Un joueur correspond si l'identifiant est identique, ou si tous les mots
// recherchés apparaissent dans son nom (peu importe l'ordre prénom / nom).
export function matches(p, query) {
  const q = String(query).trim().toLowerCase();
  if (p.id && String(p.id).toLowerCase() === q) return true;
  const full = String(p.nom || "").toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => full.includes(w));
}

export const SUMMARY = new Set(["Series", "Classement"]);

export const isPool = (code) => /^S[A-Z0-9]+$/.test(code);

const cleanName = (n) => {
  const v = typeof n === "string" ? n.trim() : "";
  return v && !["-", "–", "—", "/"].includes(v) ? v : null;
};

function pairFromEntry(e) {
  const params = new URL(e.urlPlayerDrawDetail || "", BASE).searchParams;
  const joueurs = [];
  for (const [nk, ik, vk] of [
    ["name", "id", "PlayerDoubleValue1"],
    ["nameB", "idB", "PlayerDoubleValue2"],
  ]) {
    const nom = cleanName(e[nk]);
    const pid = String(e[ik] || "").trim() || null;
    const raw = String(e[vk] ?? "").trim();
    const valeur = /^\d+$/.test(raw) ? Number(raw) : null;
    if (nom || pid) joueurs.push({ nom, id: pid, valeur });
  }
  return { joueurs, club: params.get("PlayerClubName") || "", statistiques: {} };
}

function formatScore(a, b) {
  const sa = String(a || "").trim();
  const sb = String(b || "").trim();
  if (!sa && !sb) return null;
  if (!sa || !sb) return sa || sb;
  const A = sa.split("-");
  const B = sb.split("-");
  if (A.length !== B.length) return `${sa} / ${sb}`;
  const sets = A.map((g, i) => [g, B[i]]).filter(([x, y]) => !(x === "0" && y === "0"));
  return sets.length ? sets.map(([x, y]) => `${x}-${y}`).join(" ") : null;
}

// Tableau à élimination directe : drawData = [tour][match][paire]
export function parseKnockout(payload) {
  let rounds;
  let names;
  try {
    rounds = JSON.parse(payload.drawData || "[]");
    names = JSON.parse(payload.roundNames || "[]");
  } catch {
    return [];
  }
  const out = [];
  (Array.isArray(rounds) ? rounds : []).forEach((round, r) => {
    const tour = String((names && names[r]) || "").trim();
    if (tour.toUpperCase() === "VAINQUEUR" || !Array.isArray(round)) return;
    for (const m of round) {
      if (!Array.isArray(m) || m.length < 2) continue;
      const [ea, eb] = m;
      if (!ea || !eb || typeof ea !== "object" || typeof eb !== "object") continue;
      if (String(ea.drawPosition ?? "").trim() === "0") continue;
      const a = pairFromEntry(ea);
      const b = pairFromEntry(eb);
      if (!a.joueurs.length && !b.joueurs.length) continue;
      out.push({
        tour,
        horaire:
          String(ea.matchScheduled || eb.matchScheduled || ea.meetingDate || eb.meetingDate || "").trim() || null,
        score: formatScore(ea.score, eb.score),
        vainqueur: ea.statusWin === "V" ? 1 : eb.statusWin === "V" ? 2 : null,
        paire_1: a,
        paire_2: b,
      });
    }
  });
  return out;
}

function buildMatch(ea, eb, tour) {
  return {
    tour,
    horaire: String(ea.matchScheduled || eb.matchScheduled || ea.meetingDate || eb.meetingDate || "").trim() || null,
    score: formatScore(ea.score, eb.score),
    vainqueur: ea.statusWin === "V" ? 1 : eb.statusWin === "V" ? 2 : null,
    paire_1: pairFromEntry(ea),
    paire_2: pairFromEntry(eb),
  };
}

// Arbre complet : on garde la position de chaque match (null = case vide)
export function knockoutRounds(payload) {
  let rounds;
  let names;
  try {
    rounds = JSON.parse(payload.drawData || "[]");
    names = JSON.parse(payload.roundNames || "[]");
  } catch {
    return [];
  }
  const out = [];
  (Array.isArray(rounds) ? rounds : []).forEach((round, r) => {
    const tour = String((names && names[r]) || "").trim();
    if (tour.toUpperCase() === "VAINQUEUR" || !Array.isArray(round)) return;
    out.push({
      tour,
      matchs: round.map((m) => {
        if (!Array.isArray(m) || m.length < 2 || !m[0] || !m[1]) return null;
        if (typeof m[0] !== "object" || typeof m[1] !== "object") return null;
        if (String(m[0].drawPosition ?? "").trim() === "0") return null;
        return buildMatch(m[0], m[1], tour);
      }),
    });
  });
  return out;
}

function inferPoolRound(i, total) {
  if (total === 6) return `Tour ${Math.floor(i / 2) + 1}`;
  if (total === 3) return `Tour ${i + 1}`;
  return `Match ${i + 1}`;
}

// Matchs d'une poule : drawData = [match][paire]
export function parsePoolMatches(html) {
  const m = html.match(/var\s+drawData\s*=\s*(\[.*?\])\s*;\s*var\s+html/s);
  if (!m) return [];
  let blocks;
  try {
    blocks = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const valid = (Array.isArray(blocks) ? blocks : [])
    .filter(Array.isArray)
    .map((b) => b.filter((g) => g && typeof g === "object"))
    .filter((b) => b.length >= 2);
  const out = [];
  valid.forEach((b, i) => {
    const mt = buildMatch(b[0], b[1], inferPoolRound(i, valid.length));
    if (mt.paire_1.joueurs.length || mt.paire_2.joueurs.length) out.push(mt);
  });
  return out;
}

// Cherche le joueur dans les matchs d'un tableau. Les adversaires directs
// (avec le tour) passent en premier, puis toutes les autres paires du tableau.
export function findInMatches(ms, player) {
  const key = (p) =>
    p.joueurs
      .map((j) => j.id || j.nom)
      .sort()
      .join("|");
  let mine = null;
  for (const m of ms) {
    for (const p of [m.paire_1, m.paire_2]) {
      if (!mine && p.joueurs.some((j) => matches(j, player))) mine = p;
    }
  }
  if (!mine) return null;

  const myKey = key(mine);
  const directs = new Map();
  const others = new Map();
  for (const m of ms) {
    const [a, b] = [m.paire_1, m.paire_2];
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      if (key(x) === myKey && y.joueurs.length) {
        const k = key(y);
        if (!directs.has(k)) directs.set(k, { ...y, direct: true, tour: m.tour });
      }
    }
    for (const p of [a, b]) {
      const k = key(p);
      if (p.joueurs.length && k !== myKey && !directs.has(k) && !others.has(k)) others.set(k, { ...p, direct: false });
    }
  }
  for (const k of directs.keys()) others.delete(k);
  return { paire: mine, adversaires: [...directs.values(), ...others.values()] };
}
