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

async function http(path, { params, form } = {}) {
  const url = new URL(path, BASE);
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(
    url,
    form
      ? {
          method: "POST",
          headers: { ...HDR, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(form),
        }
      : { headers: HDR }
  );
  if (!res.ok) throw new ApiError(502, `Le site de la fédération a répondu ${res.status}.`);
  return res.text();
}

const txt = (el) => el.text.replace(/\s+/g, " ").trim();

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

export function matches(p, query) {
  const q = String(query).trim().toLowerCase();
  if (p.id && String(p.id).toLowerCase() === q) return true;
  const full = String(p.nom || "").toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => full.includes(w));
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

  for (const cat of categories) {
    const ddl = await http("/Competitions/GetDrawTypesDdl", {
      form: { idCategory: cat.id, drawTypes: cat.types, funcName: "changeDraw()" },
    });

    const poules = parse(ddl)
      .querySelectorAll("select#drawType option")
      .map((o) => ({ value: o.getAttribute("value") || "", nom: txt(o) }))
      .filter((o) => /^S[A-Z]$/.test(o.value));

    const loaded = await Promise.all(
      poules.map(async (p) => {
        const content = await http("/Competitions/TournamentSerieContent", {
          form: { idTournoi: id, idCategory: cat.id, drawType: p.value },
        });
        return { ...p, content, teams: extractTeams(content) };
      })
    );

    for (const p of loaded) {
      const idx = p.teams.findIndex((t) => t.joueurs.some((j) => matches(j, player)));
      if (idx < 0) continue;

      result.categorie = { id: Number(cat.id), nom: cat.nom };
      result.poule = p.nom;
      result.paire = p.teams[idx];
      result.adversaires = p.teams.filter((_, i) => i !== idx);
      result.matches = extractMatches(p.content);
      return result;
    }
  }
  return result;
}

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
      } else {
        throw new ApiError(404, "Route inconnue.");
      }

      const res = json(data, 200, { "Cache-Control": "public, max-age=300" });
      ctx.waitUntil(cache.put(request, res.clone()));
      return res;
    } catch (e) {
      return json({ error: e.message || "Erreur interne." }, e.status || 500);
    }
  },
};
