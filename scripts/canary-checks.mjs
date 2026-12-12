// Contrôles « canari » : lisent de VRAIES pages du site de la fédération avec le code du Worker et vérifient que le
// résultat a encore la bonne forme. Si la fédération change son site, un contrôle échoue ici avant que les
// utilisateurs ne s'en aperçoivent. Une vingtaine de requêtes au total, l'une après l'autre.
import { searchPlayers } from "../worker/src/services/search-players.js";
import { playerWithPoints } from "../worker/src/services/player.js";
import { listTournaments } from "../worker/src/services/list-tournaments.js";
import { tournamentsBrief } from "../worker/src/services/tournaments-brief.js";
import { tournamentInfo } from "../worker/src/services/tournament-info.js";
import { findTournament } from "../worker/src/services/find-tournament.js";
import { http } from "../worker/src/http.js";
import { parseMatches, parsePlayerTournaments } from "../worker/src/parsers/player.js";

const need = (condition, message) => {
  if (!condition) throw new Error(message);
};
const isDate = (s) => typeof s === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(s);

// Renvoie une liste { name, ok, detail } (un élément par contrôle).
export async function runChecks(playerId = "1113717") {
  const results = [];
  const check = async (name, fn) => {
    try {
      results.push({ name, ok: true, detail: (await fn()) || "" });
    } catch (e) {
      results.push({ name, ok: false, detail: e.message });
    }
  };
  const shared = {};

  await check("recherche de joueurs", async () => {
    const list = await searchPlayers("cle");
    need(Array.isArray(list) && list.length > 0, "aucun joueur trouvé pour « cle »");
    need(
      list.every((p) => Number.isInteger(p.id) && p.id > 0 && typeof p.nom === "string" && p.nom),
      "forme inattendue"
    );
    return `${list.length} joueurs`;
  });

  await check("fiche joueur (nom, niveau, club, dates)", async () => {
    const p = await playerWithPoints(playerId, false);
    need(typeof p.nom === "string" && p.nom.length > 2, "nom introuvable");
    need(typeof p.valeur_double === "number" && p.valeur_double > 0, "niveau en double introuvable");
    need(p.club && typeof p.club.nom === "string" && p.club.nom, "club introuvable");
    need(Number.isInteger(p.saison), "saison introuvable");
    need(isDate(p.premiere_affiliation), "date de première affiliation introuvable");
    return `${p.nom}, niveau ${p.valeur_double}`;
  });

  await check("points et événements (onglet Ranking)", async () => {
    const p = await playerWithPoints(playerId, false);
    need(p.points, "points non lus");
    need(
      typeof p.points.tournois === "number" && typeof p.points.interclubs === "number",
      "points tournois/interclubs"
    );
    need(Array.isArray(p.points.events) && p.points.events.length > 0, "aucun événement lu");
    const e = p.points.events[0];
    need(
      ["T", "I"].includes(e.t) && e.nom && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.pts === "number",
      "forme d'un événement"
    );
    return `${p.points.events.length} événements`;
  });

  await check("victoires et défaites (match par match)", async () => {
    const m = parseMatches(await http("/Players/VictoryDefeat", { params: { numFed: playerId } }), false);
    need(m, "onglet Victoires/Défaites non reconnu");
    need(m.v.length + m.d.length > 0, "aucun match lu");
    const x = m.v[0] || m.d[0] || {};
    need(
      x.nom && x.score && x.par && x.adv && x.adv.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(x.date),
      "forme d'un match"
    );
    return `${m.v.length} victoires, ${m.d.length} défaites`;
  });

  await check("tournois du joueur", async () => {
    const list = parsePlayerTournaments(await http(`/Players/Detail/${playerId}`));
    need(list.length > 0, "aucun tournoi trouvé sur la fiche");
    return `${list.length} tournois`;
  });

  await check("liste des tournois à venir", async () => {
    // Une liste vide peut aussi venir d'une période sans tournoi : à vérifier à la main avant de s'inquiéter.
    const list = await listTournaments();
    need(list.length > 0, "liste vide (changement du site, ou période sans tournoi)");
    need(
      list.every((t) => Number.isInteger(t.id)),
      "identifiants de tournoi"
    );
    shared.ids = list.slice(0, 6).map((t) => t.id);
    return `${list.length} tournois`;
  });

  await check("résumés de tournois", async () => {
    need(shared.ids && shared.ids.length, "pas de liste de tournois (contrôle précédent en échec)");
    const briefs = await tournamentsBrief(shared.ids.slice(0, 4).map(String), false);
    const ok = briefs.filter((b) => b.nom);
    need(ok.length > 0, "aucun nom de tournoi lu");
    shared.withDraw = briefs.find((b) => b.nom && b.categories.length > 0);
    return `${ok.length}/${briefs.length} avec un nom`;
  });

  await check("informations détaillées d'un tournoi", async () => {
    need(shared.ids && shared.ids.length, "pas de liste de tournois (contrôle précédent en échec)");
    const info = await tournamentInfo(shared.ids[0], false);
    need(info.nom, "nom du tournoi introuvable");
    return info.nom;
  });

  await check("tableau d'un tournoi (catégories, poules, tableau final)", async () => {
    const t = shared.withDraw;
    need(t, "aucun tournoi avec catégories parmi les premiers de la liste");
    const r = await findTournament(t.id, playerId, false);
    need(r.nom, "nom du tournoi introuvable");
    return `${r.nom} (${t.categories.length} catégories)`;
  });

  return results;
}
