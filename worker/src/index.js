import { parse } from "node-html-parser";

const BASE = "https://player-padel.tppwb.be";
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
  for (const [nk, ik] of [["name", "id"], ["nameB", "idB"]]) {
    const nom = cleanName(e[nk]);
    const pid = String(e[ik] || "").trim() || null;
    if (nom || pid) joueurs.push({ nom, id: pid });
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

async function fetchKnockout(id, cat, code) {
  try {
    const raw = await http("/Competitions/GetTournamentDrawData", {
      form: { idTournoi: id, idCategory: cat, drawType: code, selectedRoundIndex: "", selectedRowIndex: "" },
    });
    return parseKnockout(JSON.parse(raw));
  } catch {
    return [];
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

async function findTournament(id, player) {
  const html = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
  const root = parse(html);

  const heading = html.match(new RegExp(`([^<>]*${id}\\s*\\[[^<>]*)`));

  const result = {
    id,
    nom: heading ? heading[1].trim() : "",
    joueur_recherche: player,
    categorie: null,
    poule: null,
    paire: null,
    adversaires: [],
    matches: [],
    type: null,
    disponible: false,
    incomplet: false,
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
          ms: await fetchKnockout(id, cat.id, d.value),
        }))
      ),
    ]);

    for (const p of pools) {
      if (p.teams.length) result.disponible = true;
      const idx = p.teams.findIndex((t) => t.joueurs.some((j) => matches(j, player)));
      if (idx < 0) continue;

      result.categorie = { id: Number(cat.id), nom: cat.nom };
      result.type = "poule";
      result.poule = p.nom;
      result.paire = p.teams[idx];
      result.adversaires = p.teams.filter((_, i) => i !== idx);
      result.matches = extractMatches(p.content);
      return result;
    }

    for (const d of knock) {
      if (d.ms.length) result.disponible = true;
      const found = findInMatches(d.ms, player);
      if (!found) continue;

      result.categorie = { id: Number(cat.id), nom: cat.nom };
      result.type = "tableau";
      result.poule = d.nom;
      result.paire = found.paire;
      result.adversaires = found.adversaires;
      result.matches = d.ms;
      return result;
    }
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

  return {
    id,
    nom: nameMatch ? nameMatch[1].trim() : null,
    valeur_double: valeur ? Number(valeur) : null,
    doubles: doubles ? [Number(doubles[1]), Number(doubles[2])] : null,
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

// En-tête de la page du tournoi : "<ID> [<Club>] - Du JJ/MM/AAAA au JJ/MM/AAAA - <Nom>"
export function parseTournamentHeader(html, id) {
  const re = new RegExp(`\\b${id}\\s*\\[`);
  const title = textNodes(parse(html)).find((t) => re.test(t));
  if (!title) return null;

  const dates = title.match(/Du\s+(\d{2}\/\d{2}\/\d{4})\s+au\s+(\d{2}\/\d{2}\/\d{4})/i);
  const club = title.match(/\[([^\]]+)\]/);
  const parts = title.split(" - ").map((p) => p.trim()).filter(Boolean);

  return {
    id,
    nom: parts.length >= 3 ? parts[parts.length - 1] : title,
    club: club ? club[1].trim() : null,
    debut: dates ? dates[1] : null,
    fin: dates ? dates[2] : null,
  };
}

async function tournamentInfo(id) {
  try {
    const html = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
    const info = parseTournamentHeader(html, id);
    if (info) return info;
  } catch {}
  return { id, nom: null, club: null, debut: null, fin: null };
}

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra },
  });

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });

    const cache = caches.default;
    const hit = await cache.match(request);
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
        data = await findTournament(Number(id), player);
      } else if (url.pathname === "/api/player") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{3,9}$/.test(id)) throw new ApiError(400, "Numéro d'affiliation invalide.");
        data = parsePlayer(await http(`/Players/Detail/${id}`), Number(id));
      } else if (url.pathname === "/api/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (q.length < 2) throw new ApiError(400, "Tape au moins 2 lettres.");
        data = { joueurs: await searchPlayers(q) };
      } else if (url.pathname === "/api/player-tournaments") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{3,9}$/.test(id)) throw new ApiError(400, "Numéro d'affiliation invalide.");
        data = { tournois: parsePlayerTournaments(await http(`/Players/Detail/${id}`)) };
      } else if (url.pathname === "/api/tournament-info") {
        const id = url.searchParams.get("id") || "";
        if (!/^\d{1,9}$/.test(id)) throw new ApiError(400, "Numéro de tournoi invalide.");
        data = await tournamentInfo(Number(id));
        ttl = 86400;
      } else {
        throw new ApiError(404, "Route inconnue.");
      }

      const res = json(data, 200, { "Cache-Control": `public, max-age=${ttl}` });
      ctx.waitUntil(cache.put(request, res.clone()));
      return res;
    } catch (e) {
      return json({ error: e.message || "Erreur interne." }, e.status || 500);
    }
  },
};