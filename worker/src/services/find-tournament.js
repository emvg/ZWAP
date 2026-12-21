// Trouve un joueur dans un tournoi : parcourt les catégories et renvoie sa poule / son tableau.
import { parse } from "node-html-parser";
import { http } from "../http.js";
import { parsePlayer } from "../parsers/player.js";
import {
  SUMMARY,
  extractMatches,
  extractTeams,
  findInMatches,
  isPool,
  knockoutRounds,
  matches,
  parseKnockout,
  parsePoolMatches,
} from "../parsers/draw.js";
import { parseTournamentHeader } from "../parsers/tournament-page.js";
import { ApiError } from "../errors.js";
import { txt } from "../html.js";
import { rankCategories } from "../categories.js";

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

// hint (facultatif) : identifiant de la catégorie où le joueur a été trouvé la dernière fois (envoyé par l'app) ;
// elle est essayée en premier, les autres ensuite dans l'ordre habituel.
export async function findTournament(id, player, debug = false, hint = null) {
  // La fiche du joueur (niveau, sexe : pour deviner sa catégorie) est lue EN MÊME TEMPS que la page du tournoi.
  const profile = playerProfile(player); // ne lève jamais d'erreur (null si illisible)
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

  const hinted = hint ? categories.find((c) => c.id === String(hint)) : null;
  // Avec une catégorie connue, on la parcourt sans attendre la fiche du joueur ; les autres seulement si besoin.
  let ordered = hinted ? [hinted] : rankCategories(categories, await profile);
  let complete = !hinted;
  let used = 2; // page du tournoi + fiche joueur (limite Cloudflare : 50 requêtes par appel)

  for (let k = 0; ; k++) {
    if (k >= ordered.length) {
      if (complete) break;
      complete = true;
      ordered = ordered.concat(
        rankCategories(
          categories.filter((c) => c !== hinted),
          await profile
        )
      );
      if (k >= ordered.length) break;
    }
    const cat = ordered[k];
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
        draws
          .filter((d) => isPool(d.value))
          .map(async (d) => {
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
        draws
          .filter((d) => !isPool(d.value))
          .map(async (d) => ({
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
