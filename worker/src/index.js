import { parse } from "node-html-parser";

const BASE = "https://player-padel.tppwb.be";
const CACHE_VERSION = "18"; // à incrémenter quand le format des réponses change
const HDR = {
  "User-Agent": "Mozilla/5.0",
  "X-Requested-With": "XMLHttpRequest",
  Referer: BASE,
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------
// Requêtes HTTP vers le site de la fédération
// ---------------------------------------------------------

async function http(path, { params, form, referer } = {}) {
  const url = new URL(path, BASE);
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(
    url,
    form
      ? {
          method: "POST",
          headers: {
            ...HDR,
            ...(referer ? { Referer: BASE + referer } : {}),
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(form),
        }
      : { headers: HDR }
  );
  if (!res.ok) throw new ApiError(502, `Le site de la fédération a répondu ${res.status}.`);
  return res.text();
}

const txt = (el) => el.text.replace(/\s+/g, " ").trim();

// ---------------------------------------------------------
// Extraction des paires et statistiques
// ---------------------------------------------------------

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

// ---------------------------------------------------------
// Extraction des matchs depuis drawData
// ---------------------------------------------------------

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

// ---------------------------------------------------------
// Recherche d'un joueur dans un tournoi
// ---------------------------------------------------------

// Ordre de recherche des catégories : on commence par celles qui ressemblent
// au joueur (même sexe, niveau proche). Cela ne sert qu'à trouver plus vite :
// aucune catégorie n'est écartée.
const LEVEL_PTS = { 50: 200, 100: 325, 200: 650, 300: 1050, 400: 1500, 500: 2000, 700: 2700, 1000: 3500 };

export function rankCategories(categories, prof) {
  if (!prof) return categories;
  const gender = (name) => {
    const n = name.toLowerCase();
    if (/mixte|mixed/.test(n)) return "X";
    if (/dame|femme|women|ladies|filles|girls/.test(n)) return "F";
    if (/messieur|homme|\bmen\b|gar[cç]on|boys/.test(n)) return "M";
    return null;
  };
  const score = (c) => {
    let s = 0;
    const g = gender(c.nom);
    if (g && g !== "X" && prof.sexe && g !== prof.sexe) s += 10000;
    const m = c.nom.match(/\bP\s?(\d{2,4})\b/i);
    if (!m) s += 1500;
    else if (prof.valeur != null) {
      const pts = LEVEL_PTS[Number(m[1])];
      s += pts != null ? Math.abs(pts - prof.valeur) : 1500;
    }
    return s;
  };
  return categories
    .map((c, i) => ({ c, i, s: score(c) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.c);
}

async function playerProfile(player) {
  if (!/^\d{3,9}$/.test(String(player))) return null;
  try {
    const html = await http(`/Players/Detail/${player}`);
    const icon = (html.match(/data-icon="(mars|venus)"/) || [])[1];
    return {
      valeur: parsePlayer(html, Number(player)).valeur_double,
      sexe: icon === "mars" ? "M" : icon === "venus" ? "F" : null,
    };
  } catch {
    return null;
  }
}

const SUMMARY = new Set(["Series", "Classement"]);
const isPool = (code) => /^S[A-Z0-9]+$/.test(code);

const cleanName = (n) => {
  const v = typeof n === "string" ? n.trim() : "";
  return v && !["-", "–", "—", "/"].includes(v) ? v : null;
};

function pairFromEntry(e) {
  const params = new URL(e.urlPlayerDrawDetail || "", BASE).searchParams;
  const joueurs = [];
  for (const [nk, ik, vk] of [["name", "id", "PlayerDoubleValue1"], ["nameB", "idB", "PlayerDoubleValue2"]]) {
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
        horaire: String(ea.matchScheduled || eb.matchScheduled || ea.meetingDate || eb.meetingDate || "").trim() || null,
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

async function fetchKnockout(id, cat, code) {
  try {
    const raw = await http("/Competitions/GetTournamentDrawData", {
      form: { idTournoi: id, idCategory: cat, drawType: code, selectedRoundIndex: "", selectedRowIndex: "" },
    });
    const payload = JSON.parse(raw);
    return { ms: parseKnockout(payload), rounds: knockoutRounds(payload) };
  } catch {
    return { ms: [], rounds: [] };
  }
}

// Cherche le joueur dans les matchs d'un tableau. Les adversaires directs
// (avec le tour) passent en premier, puis toutes les autres paires du tableau.
export function findInMatches(ms, player) {
  const key = (p) => p.joueurs.map((j) => j.id || j.nom).sort().join("|");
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
    for (const [x, y] of [[a, b], [b, a]]) {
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

async function findTournament(id, player, debug = false) {
  const html = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
  const root = parse(html);

  const heading = html.match(new RegExp(`([^<>]*${id}\\s*\\[[^<>]*)`));

  const result = {
    id,
    nom: (parseTournamentHeader(html, id) || {}).nom || (heading ? heading[1].trim() : ""),
    joueur_recherche: player,
    categorie: null,
    poule: null,
    paire: null,
    adversaires: [],
    matches: [],
    type: null,
    disponible: false,
    incomplet: false,
    ...(debug ? { debug: [] } : {}),
  };

  const select = root.querySelector("select#drawCategory");
  if (!select) throw new ApiError(404, "Tournoi introuvable ou sans catégories.");

  const categories = [];
  for (const o of select.querySelectorAll("option")) {
    const value = o.getAttribute("value") || "";
    if (!value.includes("|")) continue;
    const [catId, types] = value.split("|", 2);
    categories.push({ id: catId, nom: txt(o), types });
  }

  const ordered = rankCategories(categories, await playerProfile(player));
  let used = 2; // page du tournoi + fiche joueur (limite Cloudflare : 50 requêtes par appel)

  for (const cat of ordered) {
    if (used + 2 > 45) {
      result.incomplet = true;
      break;
    }
    used += 1;
    const ddl = await http("/Competitions/GetDrawTypesDdl", {
      form: { idCategory: cat.id, drawTypes: cat.types, funcName: "changeDraw()" },
    });

    // Poules A, B, C... (SA, SB, SC...)
    const draws = parse(ddl)
      .querySelectorAll("select#drawType option")
      .map((o) => ({ value: (o.getAttribute("value") || "").trim(), nom: txt(o) }))
      .filter((o) => o.value && !SUMMARY.has(o.value));

    if (used + draws.length > 48) {
      result.incomplet = true;
      continue;
    }
    used += draws.length;

    const [pools, knock] = await Promise.all([
      Promise.all(
        draws.filter((d) => isPool(d.value)).map(async (d) => {
          try {
            const content = await http("/Competitions/TournamentSerieContent", {
              form: { idTournoi: id, idCategory: cat.id, drawType: d.value },
            });
            return { ...d, content, teams: extractTeams(content) };
          } catch {
            return { ...d, content: "", teams: [] };
          }
        })
      ),
      Promise.all(
        draws.filter((d) => !isPool(d.value)).map(async (d) => ({
          ...d,
          ...(await fetchKnockout(id, cat.id, d.value)),
        }))
      ),
    ]);

    if (debug) {
      result.debug.push({
        categorie: cat.nom,
        tableaux: [
          ...pools.map((p) => ({ code: p.value, nom: p.nom, equipes: p.teams.length })),
          ...knock.map((d) => ({ code: d.value, nom: d.nom, matchs: d.ms.length })),
        ],
      });
    }

    let poolHit = null;
    for (const p of pools) {
      if (p.teams.length) result.disponible = true;
      const idx = p.teams.findIndex((t) => t.joueurs.some((j) => matches(j, player)));
      if (idx >= 0 && !poolHit) poolHit = { p, idx };
    }
    let koHit = null;
    for (const d of knock) {
      if (d.ms.length) result.disponible = true;
      const found = koHit ? null : findInMatches(d.ms, player);
      if (found) koHit = { d, found };
    }
    if (!poolHit && !koHit) continue;

    result.categorie = { id: Number(cat.id), nom: cat.nom };
    result.poules = pools.filter((p) => p.teams.length).map((p) => ({ nom: p.nom, equipes: p.teams }));
    if (poolHit) {
      const { p, idx } = poolHit;
      result.type = "poule";
      result.poule = p.nom;
      result.paire = p.teams[idx];
      result.adversaires = p.teams.filter((_, i) => i !== idx);
      result.matches = extractMatches(p.content);
      result.poule_info = { nom: p.nom, equipes: p.teams, matchs: parsePoolMatches(p.content) };
    }
    if (koHit) {
      const { d, found } = koHit;
      if (!poolHit) {
        result.type = "tableau";
        result.poule = d.nom;
        result.paire = found.paire;
        result.adversaires = found.adversaires;
        result.matches = d.ms;
      }
      result.tableau_info = { nom: d.nom, rounds: d.rounds, paire: found.paire };
    }
    return result;
  }
  return result;
}

// ---------------------------------------------------------
// Fiche joueur (valeur double)
// ---------------------------------------------------------

export function parsePlayer(html, id) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const pick = (re) => (text.match(re) || [])[1];

  const nameMatch = html.match(new RegExp(`>\\s*([^<>]+?)\\s*\\(${id}\\)`));
  const valeur = pick(/Valeur double\s+(\d+)/);
  const doubles = text.match(/Doubles\s+(\d+)\s+(\d+)/);

  const clubMatch = html.match(/<a[^>]*href="[^"]*\/Clubs\/Detail\/(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
  const saison = pick(/Saison\s+(\d{4})/);

  return {
    id,
    nom: nameMatch ? nameMatch[1].trim() : null,
    valeur_double: valeur ? Number(valeur) : null,
    doubles: doubles ? [Number(doubles[1]), Number(doubles[2])] : null,
    saison: saison ? Number(saison) : null,
    premiere_affiliation: pick(/Premi[èe]re affiliation\s+(\d{2}\/\d{2}\/\d{4})/) || null,
    actif_depuis: pick(/Actif depuis le\s+(\d{2}\/\d{2}\/\d{4})/) || null,
    club: clubMatch
      ? { id: Number(clubMatch[1]), nom: clubMatch[2].replace(/<[^>]+>/g, " ").replace(/\s*\(\d+\)\s*$/, "").replace(/\s+/g, " ").trim() }
      : null,
  };
}

// ---------------------------------------------------------
// Points du joueur : onglet "Ranking" (/Players/Ranking?numFed=...)
// Texte type : "MD : 3325 pts #36 Tournois : 2745 pts <Club> 06/12/2026 MD 700 Finaliste 630 pts ...
//              Interclubs : 580 pts <A> vs <B> 11/04/2026 Open 500 1 2 125 pts ..."
// ---------------------------------------------------------
const decodeEnt = (t) =>
  t
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ");

export function parseMatches(html, withText) {
  const text = decodeEnt(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  );
  const iV = text.search(/\bVictoires\b/);
  const iD = text.search(/\bD[ée]faites\b/);
  if (iV < 0 && iD < 0) return withText ? { v: [], d: [], texte: text.slice(0, 3000) } : null;
  const depuis = (text.match(/depuis le (\d{2})\/(\d{2})\/(\d{4})/) || []).slice(1);
  const re =
    /(Tournoi|Interclubs?)\s+(.+?)\s+le\s+(\d{2})\/(\d{2})\/(\d{4})\s+(.+?)\s+Avec\s+(.+?)\s*\(P(\d+)\)\s*(\d+)\s*pts\s+Contre\s+(.+?)\s*\(P(\d+)\)\s*\/\s*(.+?)\s*\(P(\d+)\)\s*(\d+)\s*pts\s+(.+?)\s*Voir tableau/g;
  const grab = (section) => {
    const out = [];
    for (const m of section.matchAll(re)) {
      out.push({
        t: /^Interclub/i.test(m[1]) ? "I" : "T",
        nom: m[2].trim(),
        date: `${m[5]}-${m[4]}-${m[3]}`,
        cat: m[6].trim(),
        par: { nom: m[7].trim(), p: Number(m[8]) },
        pts: Number(m[9]),
        adv: [
          { nom: m[10].trim(), p: Number(m[11]) },
          { nom: m[12].trim(), p: Number(m[13]) },
        ],
        ptsAdv: Number(m[14]),
        score: m[15].trim(),
      });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  };
  const vEnd = iD > iV && iV >= 0 ? iD : text.length;
  const v = iV >= 0 ? grab(text.slice(iV, vEnd)) : [];
  const d = iD >= 0 ? grab(text.slice(iD, iV > iD ? iV : text.length)) : [];
  const res = { v, d, depuis: depuis.length === 3 ? `${depuis[2]}-${depuis[1]}-${depuis[0]}` : null };
  if (withText) res.texte = text.slice(0, 3000);
  return res;
}

export function parseRanking(html) {
  const text = decodeEnt(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  );
  const num = (v) => Number(String(v).replace(/[\s.]/g, ""));
  const md = text.match(/\bMD\s*:\s*(\d[\d\s.]*?)\s*pts(?:\s*#\s*(\d+))?/);
  const iT = text.search(/Tournois\s*:\s*\d/);
  const iI = text.search(/Interclubs?\s*:\s*\d/);
  if (!md && iT < 0 && iI < 0) return null;
  const tot = (re, from) => {
    const m = text.slice(Math.max(from, 0)).match(re);
    return m ? num(m[1]) : null;
  };
  const tournois = iT >= 0 ? tot(/Tournois\s*:\s*(\d[\d\s.]*?)\s*pts/, iT) : null;
  const interclubs = iI >= 0 ? tot(/Interclubs?\s*:\s*(\d[\d\s.]*?)\s*pts/, iI) : null;

  // Résultats : on découpe chaque section en entrées qui se terminent par "<n> pts".
  const events = [];
  const grab = (section, type) => {
    const re = /\s*(.+?)\s+(\d{2})\/(\d{2})\/(\d{4})\s+(.+?)\s+(\d+)\s*pts/g;
    for (const m of section.matchAll(re)) {
      const mid = m[5].trim().split(/\s+/);
      events.push({
        t: type,
        nom: m[1].trim(),
        date: `${m[4]}-${m[3]}-${m[2]}`,
        cat: mid.slice(0, 2).join(" "),
        res: mid.slice(2).join(" "),
        pts: Number(m[6]),
      });
    }
  };
  if (iT >= 0) {
    const after = text.indexOf("pts", iT) + 3;
    const end = iI > iT ? iI : text.length;
    grab(text.slice(after, end), "T");
  }
  if (iI >= 0) {
    const after = text.indexOf("pts", iI) + 3;
    const end = iT > iI ? iT : text.length;
    grab(text.slice(after, end), "I");
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  return {
    md: md ? { pts: num(md[1]), rang: md[2] ? Number(md[2]) : null } : null,
    tournois,
    interclubs,
    events,
  };
}

// ---------------------------------------------------------
// Routes
// ---------------------------------------------------------

// ---------------------------------------------------------
// Autocomplétion des joueurs et tournois d'un joueur
// ---------------------------------------------------------

async function searchPlayers(q) {
  const raw = await http("/Players/GetPlayersAutocomplete", {
    form: { text: q },
    referer: "/Players/Search",
  });
  let list;
  try {
    list = JSON.parse(raw);
  } catch {
    throw new ApiError(502, "Réponse inattendue de la recherche de joueurs.");
  }
  return list
    .filter((p) => Number(p.NumFed) !== 0)
    .slice(0, 8)
    .map((p) => ({ id: Number(p.NumFed), nom: `${p.Nom} ${p.Prenom}`.trim() }));
}

// Cherche dans la fiche du joueur tous les liens qui contiennent idTournoi=...
export function parsePlayerTournaments(html) {
  const found = new Map();
  for (const a of parse(html).querySelectorAll("a")) {
    const href = a.getAttribute("href") || a.getAttribute("data-url") || "";
    const m = href.match(/idTournoi=(\d+)/i);
    if (m && !found.has(m[1])) found.set(m[1], txt(a));
  }
  if (!found.size) {
    for (const m of html.matchAll(/idTournoi=(\d+)/gi)) found.set(m[1], "");
  }
  return [...found].map(([id, nom]) => ({ id: Number(id), nom: nom || `Tournoi ${id}` }));
}

// Nom réel d'un tournoi : on cherche "Nom [id]" ou "id [Nom]" dans le texte de la page.
function textNodes(root) {
  const out = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) {
        const t = c.text.replace(/\s+/g, " ").trim();
        if (t) out.push(t);
      } else walk(c);
    }
  };
  walk(root);
  return out;
}

// Uniformise un titre : espaces et tirets de bord retirés, première lettre en majuscule,
// et passage en "Casse Normale" quand le texte est entièrement en capitales.
const SMALL = new Set(["de", "du", "des", "la", "le", "les", "et", "en", "au", "aux", "by", "of", "the", "and"]);
export function tidy(str) {
  const t = String(str || "").replace(/\s+/g, " ").replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "");
  if (!t) return "";
  if (t !== t.toUpperCase() || t === t.toLowerCase()) return t.charAt(0).toUpperCase() + t.slice(1);
  return t
    .split(" ")
    .map((w, i) => {
      const lw = w.toLowerCase();
      if (i > 0 && SMALL.has(lw)) return lw;
      if (/^\p{L}{1,3}$/u.test(w) && !SMALL.has(lw)) return w; // sigle : LLN, BBC...
      return lw.replace(/(^|[-'’(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    })
    .join(" ");
}

// En-tête de la page du tournoi : "<ID> [<Club>] - Du JJ/MM/AAAA au JJ/MM/AAAA - <Nom>"
export function parseTournamentHeader(html, id) {
  const re = new RegExp(`\\b${id}\\s*\\[`);
  const title = textNodes(parse(html)).find((t) => re.test(t));
  if (!title) return null;

  const dates = title.match(/Du\s+(\d{2}\/\d{2}\/\d{4})\s+au\s+(\d{2}\/\d{2}\/\d{4})/i);
  const club = (title.match(/\[([^\]]+)\]/) || [])[1]?.trim() || null;
  const cm = club && club.match(/^(\d+)\s*-\s*(.+)$/);

  // Titre = tout ce qui suit les dates (organisateur et nom de l'épreuve)
  let nom = null;
  if (dates) {
    nom = title
      .slice(title.indexOf(dates[0]) + dates[0].length)
      .replace(/^\s*-\s*/, "")
      .trim();
  }
  const clubNom = tidy(cm ? cm[2] : club || "");
  const titre = nom ? nom.replace(/\s+/g, " ") : null; // texte exact après les dates
  nom = tidy(nom);
  if (!nom && dates) nom = clubNom; // pas de titre après les dates : on prend le nom du club
  if (!nom) {
    const parts = title.split(" - ").map((p) => p.trim()).filter(Boolean);
    nom = tidy(parts.length >= 3 ? parts[parts.length - 1] : title);
  }

  return {
    id,
    nom,
    titre,
    titre_complet: title,
    club,
    club_id: cm ? cm[1] : null,
    club_nom: clubNom,
    debut: dates ? dates[1] : null,
    fin: dates ? dates[2] : null,
  };
}

// Titres officiels : ceux affichés sur padel.tppwb.be ("Tournois en cours / à venir")
// et sur la liste des tournois. On les reprend tels quels.
const GENERIC = /^(voir|inscription|d[ée]tail|s['’]inscrire|plus d)/i;

export function collectTitles(map, html, selector) {
  for (const a of parse(html).querySelectorAll(selector)) {
    const m = (a.getAttribute("href") || "").match(/TournamentDetail\/(\d+)/i);
    const t = txt(a);
    const brut = /Du\s+\d{2}\/\d{2}\/\d{4}\s+au\s+\d{2}\/\d{2}\/\d{4}/i.test(t);
    if (m && t && !brut && !GENERIC.test(t) && !map.has(m[1])) map.set(m[1], t);
  }
  return map;
}

// Titre exact : <div class="title"><h1>…</h1><span>Du … au …</span></div> (page détail du tournoi)
export function detailHeading(html) {
  const root = parse(html);
  const h1 = root.querySelector("div.title h1");
  const span = root.querySelector("div.title span");
  const titre = h1 ? txt(h1) : "";
  const periode = span ? txt(span) : "";
  const d = periode.match(/(\d{2}\/\d{2}\/\d{4}).*?(\d{2}\/\d{2}\/\d{4})/);
  return { titre: titre || null, debut: d ? d[1] : null, fin: d ? d[2] : null };
}

export function detailTitle(html, id) {
  const text = textNodes(parse(html)).join(" ").replace(/\s+/g, " ");
  const m = text.match(
    new RegExp(`Code tournoi\\s*:?\\s*${id}\\s+(.+?)\\s+(?:Contact|Juge-arbitre|Cat[ée]gories|Infos|Voir)\\b`, "i")
  );
  const t = m ? m[1].trim() : "";
  // la page répète parfois le titre deux fois de suite
  const h = (t.length - 1) / 2;
  const un = Number.isInteger(h) && t.slice(0, h) === t.slice(h + 1) ? t.slice(0, h) : t;
  return un && un.length <= 120 ? un : null;
}

async function getPage(url) {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    return r.ok ? await r.text() : "";
  } catch {
    return "";
  }
}

export function detailCategories(html) {
  const LV = new Set([50, 100, 200, 300, 400, 500, 700, 1000]);
  const out = [];
  for (const t of textNodes(parse(html))) {
    const m = t.trim().match(/^([A-Z]{2})\s?(\d{2,4})(?:\s|$)/);
    if (m && LV.has(Number(m[2]))) {
      const c = `${m[1]} ${m[2]}`;
      if (!out.includes(c)) out.push(c);
    }
  }
  return out;
}

export function parseClubAddress(html) {
  // lecture rapide (la page club contient de longues listes de membres : on évite de tout analyser)
  const fast = String(html).match(/Adresse\s*<\/[^>]+>([\s\S]{0,600}?)T[ée]l[ée]phone/i);
  if (fast) {
    const raw = fast[1]
      .replace(/<[^>]*>/g, ",")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .replace(/(\s*,\s*)+/g, ", ")
      .replace(/^,\s*|,\s*$/g, "")
      .trim();
    const m = raw.match(/\b(\d{4})\s+([^,]+)/);
    if (m) return { adresse: raw.replace(/\s+,/g, ","), cp: m[1], ville: m[2].trim() };
  }
  const t = textNodes(parse(html)).map((x) => x.trim()).filter(Boolean);
  const i = t.findIndex((x) => /^adresse$/i.test(x));
  if (i < 0) return null;
  const seg = [];
  for (let j = i + 1; j < t.length && j < i + 6; j++) {
    if (/^(t[ée]l[ée]phone|correspondant)/i.test(t[j])) break;
    seg.push(t[j]);
  }
  const m = seg.map((x) => x.match(/^(\d{4})\s+(.+)$/)).find(Boolean);
  return { adresse: seg.join(", "), cp: m ? m[1] : null, ville: m ? m[2] : null };
}

function isClubLabel(t, info) {
  const x = String(t).toLowerCase();
  if (info && info.club_id && x.includes(`(${info.club_id})`)) return true;
  return !!(info && info.club_nom && x === String(info.club_nom).toLowerCase());
}

async function tournamentInfo(id, debug = false) {
  const [home, list] = await Promise.all([
    getPage("https://padel.tppwb.be/"),
    getPage(BASE + "/Competitions/Tournaments"),
  ]);
  const titles = new Map();
  collectTitles(titles, home, "h3 a");
  collectTitles(titles, list, "a");

  let info = { id, nom: null, club: null, club_id: null, club_nom: null, debut: null, fin: null };
  try {
    const html = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
    info = parseTournamentHeader(html, id) || info;
  } catch {}

  let detailHtml = "";
  try {
    detailHtml = await http(`/Competitions/TournamentDetail/${id}`);
  } catch {}
  const heading = detailHtml ? detailHeading(detailHtml) : { titre: null, debut: null, fin: null };

  // 1) <h1> de la page détail  2) titre affiché sur padel.tppwb.be  3) titre de l'en-tête  4) texte de la page détail
  let nom = null;
  let source = "en-tete";
  const tries = [
    ["h1", heading.titre && !isClubLabel(heading.titre, info) ? heading.titre : null],
    ["site", titles.get(String(id))],
    ["titre-en-tete", info.titre],
    ["detail", detailHtml ? detailTitle(detailHtml, id) : null],
  ];
  for (const [src, val] of tries) {
    if (val) {
      nom = val;
      source = src;
      break;
    }
  }

  const out = {
    ...info,
    nom: nom || info.nom,
    debut: heading.debut || info.debut,
    fin: heading.fin || info.fin,
    source,
  };
  if (debug) out.debug = { titres_connus: titles.size, h1: heading.titre, detail: detailHtml ? detailTitle(detailHtml, id) : null };
  return out;
}

const GENERIC_LINK = /^(voir|inscription|d[ée]tail|s['’]inscrire|plus d['’]infos?|voir le tableau)$/i;

export function parseTournamentList(html, byId) {
  const root = parse(html);
  const BLOCKS = new Set(["article", "li", "tr", "div", "section"]);
  for (const a of root.querySelectorAll("a")) {
    const raw = `${a.getAttribute("href") || ""} ${a.getAttribute("data-url") || ""}`;
    const m = raw.match(/TournamentDetail\/(\d+)/i) || raw.match(/[?&]idTournoi=(\d+)/i);
    if (!m) continue;
    const id = Number(m[1]);

    let box = a.parentNode;
    while (box && !BLOCKS.has((box.tagName || "").toLowerCase())) box = box.parentNode;
    const block = txt(box || a);
    const link = txt(a);
    const d = block.match(/(?:Du\s+)?(\d{2}\/\d{2}\/\d{4})\s*(?:au|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i);

    const it = byId.get(id) || { id, nom: null, debut: null, fin: null };
    if (!it.nom && link && !GENERIC_LINK.test(link) && !/^\d+$/.test(link)) it.nom = link;
    if (!it.debut && d) {
      it.debut = d[1];
      it.fin = d[2];
    }
    byId.set(id, it);
  }
  return root;
}

async function listTournaments() {
  const byId = new Map();
  const seen = new Set();
  const queue = ["/Competitions/Tournaments"];
  while (queue.length && seen.size < 6) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    let html;
    try {
      html = await http(path);
    } catch {
      continue;
    }
    const root = parseTournamentList(html, byId);
    for (const a of root.querySelectorAll("a")) {
      const href = (a.getAttribute("href") || "").trim();
      if (!href || href.startsWith("#") || /^javascript:/i.test(href)) continue;
      const u = new URL(href, BASE + path);
      if (u.pathname.replace(/\/$/, "").toLowerCase() !== "/competitions/tournaments") continue;
      if ([...u.searchParams.keys()].some((k) => /^(page|p|pg|pagenumber|pageindex)$/i.test(k))) {
        const next = u.pathname + u.search;
        if (!seen.has(next) && !queue.includes(next)) queue.push(next);
      }
    }
  }
  return [...byId.values()];
}

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra },
  });

// Radio : les mp3 sont stockes dans Workers KV (gratuit, sans carte), servis avec lecture par morceaux.
async function serveRadio(request, env, name) {
  const nf = () => new Response("Not found", { status: 404, headers: CORS });
  if (!env.RADIO) return nf();
  let key;
  try { key = decodeURIComponent(name); } catch (e) { return nf(); }
  const buf = await env.RADIO.get(key, { type: "arrayBuffer" });
  if (!buf) return nf();
  const size = buf.byteLength;
  const h = new Headers(CORS);
  h.set("Accept-Ranges", "bytes");
  h.set("Access-Control-Expose-Headers", "Content-Range, Content-Length");
  h.set("Content-Type", key.endsWith(".json") ? "application/json" : "audio/mpeg");
  h.set("Cache-Control", key === "tracks.json" ? "public, max-age=300" : "public, max-age=86400");
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (m && (m[1] || m[2])) {
    let start, end;
    if (m[1] === "") { start = Math.max(0, size - parseInt(m[2], 10)); end = size - 1; }
    else { start = parseInt(m[1], 10); end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1; }
    if (start >= size || start > end) {
      h.set("Content-Range", "bytes */" + size);
      return new Response(null, { status: 416, headers: h });
    }
    h.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
    h.set("Content-Length", String(end - start + 1));
    return new Response(request.method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers: h });
  }
  h.set("Content-Length", String(size));
  return new Response(request.method === "HEAD" ? null : buf, { status: 200, headers: h });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    {
      const rp = new URL(request.url).pathname;
      if (rp.startsWith("/radio/")) return serveRadio(request, env, rp.slice(7));
    }

    const cache = caches.default;
    const key = new Request(request.url + (request.url.includes("?") ? "&" : "?") + "cv=" + CACHE_VERSION);
    const hit = await cache.match(key);
    if (hit) return hit;

    const url = new URL(request.url);
    try {
      let data;
      let ttl = 300;
      if (url.pathname === "/api/tournament") {
        const id = url.searchParams.get("id") || "";
        const player = (url.searchParams.get("player") || "").trim();
        if (!/^\d{1,9}$/.test(id) || !player) {
          throw new ApiError(400, "Indique le numéro du tournoi et un joueur.");
        }
        data = await findTournament(Number(id), player, url.searchParams.get("debug") === "1");
      } else if (url.pathname === "/api/player") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{3,9}$/.test(id)) throw new ApiError(400, "Numéro d'affiliation invalide.");
        const html = await http(`/Players/Detail/${id}`);
        data = parsePlayer(html, Number(id));
        try {
          data.points = parseRanking(await http("/Players/Ranking", { params: { numFed: id } }));
        } catch {
          data.points = null;
        }
        if (url.searchParams.get("debug") === "1") {
          // Aide au diagnostic : extraits du texte de la page autour des mots clés (points, club).
          const txt = html
            .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;/g, " ")
            .replace(/\s+/g, " ");
          const grab = (re) => [...txt.matchAll(re)].slice(0, 12).map((m) => m[0]);
          data.debug = {
            pts: grab(/.{0,60}\bpts\b.{0,60}/gi),
            motsCles: grab(/.{0,40}(Interclub|Tournoi|Classement|Rang|Club).{0,60}/gi),
            liensClub: [...html.matchAll(/<a[^>]*href="[^"]*Club[^"]*"[^>]*>[\s\S]{0,80}/gi)].slice(0, 5).map((m) => m[0]),
            debutTexte: txt.slice(0, 1500),
          };
        }
      } else if (url.pathname === "/api/player-matches") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{3,9}$/.test(id)) throw new ApiError(400, "Numéro d'affiliation invalide.");
        data = parseMatches(await http("/Players/VictoryDefeat", { params: { numFed: id } }), url.searchParams.get("debug") === "1");
      } else if (url.pathname === "/api/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (q.length < 2) throw new ApiError(400, "Tape au moins 2 lettres.");
        data = { joueurs: await searchPlayers(q) };
      } else if (url.pathname === "/api/player-tournaments") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{3,9}$/.test(id)) throw new ApiError(400, "Numéro d'affiliation invalide.");
        data = { tournois: parsePlayerTournaments(await http(`/Players/Detail/${id}`)) };
      } else if (url.pathname === "/api/tournaments") {
        data = { tournois: await listTournaments() };
        ttl = 1800;
      } else if (url.pathname === "/api/tournaments-brief") {
        const ids = (url.searchParams.get("ids") || "")
          .split(",")
          .filter((x) => /^\d{1,9}$/.test(x))
          .slice(0, 40);
        if (!ids.length) throw new ApiError(400, "Aucun numéro de tournoi.");
        const tournois = await Promise.all(
          ids.map(async (id) => {
            let out = { id: Number(id), nom: null, debut: null, fin: null, club: null, categories: [] };
            try {
              const page = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
              const h = parseTournamentHeader(page, id);
              out = {
                ...out,
                nom: h && h.titre,
                debut: h && h.debut,
                fin: h && h.fin,
                club: h && h.club_nom,
                club_id: h && h.club_id,
                categories: [...parse(page).querySelectorAll("select#drawCategory option")]
                  .filter((o) => (o.getAttribute("value") || "").includes("|"))
                  .map((o) => txt(o)),
              };
            } catch {}
            if (!out.nom) {
              // pas de tableau publié : on lit la page de détail
              try {
                const dp = await http(`/Competitions/TournamentDetail/${id}`);
                const hd = detailHeading(dp);
                if (url.searchParams.get("debug") === "1") {
                  out.texte = textNodes(parse(dp)).map((x) => x.trim()).filter(Boolean).join(" | ").slice(0, 2500);
                }
                out = {
                  ...out,
                  nom: detailTitle(dp, id) || hd.titre,
                  debut: out.debut || hd.debut,
                  fin: out.fin || hd.fin,
                  club: out.club || hd.titre,
                  categories: out.categories.length ? out.categories : detailCategories(dp),
                };
              } catch {}
            }
            return out;
          })
        );
        data = { tournois };
        ttl = 3600;
      } else if (url.pathname === "/api/clubs") {
        const items = (url.searchParams.get("ids") || "")
          .split(",")
          .map((x) => x.trim())
          .filter((x) => /^\d{1,6}(~.*)?$/.test(x))
          .slice(0, 10);
        if (!items.length) throw new ApiError(400, "Aucun club.");
        const clubs = await Promise.all(
          items.map(async (it) => {
            const [id, nom] = it.split("~");
            const paths = [`/Clubs/Detail/${id}`];
            if (nom) paths.unshift(`/Clubs/Detail/${id}-${encodeURIComponent(nom)}`);
            for (const path of paths) {
              try {
                const a = parseClubAddress(await http(path));
                if (a && a.cp) return { id: Number(id), ...a };
              } catch {}
            }
            return { id: Number(id), adresse: null, cp: null, ville: null };
          })
        );
        data = { clubs };
        ttl = 86400;
      } else if (url.pathname === "/api/club-debug") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{1,9}$/.test(id)) throw new ApiError(400, "Numéro de tournoi invalide.");
        const dp = await http(`/Competitions/TournamentDetail/${id}`);
        const root = parse(dp);
        const liens = root
          .querySelectorAll("a")
          .map((a) => ({ texte: txt(a), href: a.getAttribute("href") || "" }))
          .filter((l) => /club/i.test(l.texte + l.href));
        let page = null;
        const cible = liens.find((l) => /\/Clubs?\//i.test(l.href) && l.href);
        if (cible) {
          try {
            const path = cible.href.replace(/^https?:\/\/[^/]+/i, "");
            page = textNodes(parse(await http(path))).map((x) => x.trim()).filter(Boolean).join(" | ").slice(0, 2500);
          } catch (e) {
            page = "Erreur : " + (e.message || e);
          }
        }
        data = { liens, page };
        ttl = 300;
      } else if (url.pathname === "/api/tournament-info") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{1,9}$/.test(id)) throw new ApiError(400, "Numéro de tournoi invalide.");
        data = await tournamentInfo(Number(id), url.searchParams.get("debug") === "1");
        ttl = 3600;
      } else {
        throw new ApiError(404, "Route inconnue.");
      }

      const res = json(data, 200, { "Cache-Control": `public, max-age=${ttl}` });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) {
      return json({ error: e.message || "Erreur interne." }, e.status || 500);
    }
  },
};