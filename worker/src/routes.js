// Table des routes de l'API : chemin → durée de cache + fonction. Vérifie aussi les paramètres.
import { ApiError } from "./errors.js";
import { searchPlayers } from "./services/search-players.js";
import { playerWithPoints } from "./services/player.js";
import { MAX_PLAYERS, playersBatch } from "./services/players-batch.js";
import { findTournament } from "./services/find-tournament.js";
import { tournamentInfo } from "./services/tournament-info.js";
import { listTournaments } from "./services/list-tournaments.js";
import { tournamentsBrief } from "./services/tournaments-brief.js";
import { clubDebug, clubsAddresses } from "./services/clubs.js";
import { http } from "./http.js";
import { parseMatches, parsePlayerTournaments } from "./parsers/player.js";

// Durées de cache (secondes) de la réponse d'une route.
const TTL_DEFAULT = 300;
const TTL_HALF_HOUR = 1800;
const TTL_HOUR = 3600;
const TTL_DAY = 86400;

// Lit le paramètre « id » et vérifie son format, sinon répond 400.
function idParam(url, pattern, message) {
  const id = url.searchParams.get("id") || "";
  if (!pattern.test(id)) throw new ApiError(400, message);
  return id;
}

const ID_TOURNAMENT = /^\d{1,9}$/;
const ID_PLAYER = /^\d{3,9}$/;
const MSG_PLAYER = "Numéro d'affiliation invalide.";
const MSG_TOURNAMENT = "Numéro de tournoi invalide.";
const isDebug = (url) => url.searchParams.get("debug") === "1";

// Chaque route : { ttl, handler(url) → données JSON }.
export const ROUTES = {
  "/api/tournament": {
    handler(url) {
      const id = url.searchParams.get("id") || "";
      const player = (url.searchParams.get("player") || "").trim();
      if (!ID_TOURNAMENT.test(id) || !player) {
        throw new ApiError(400, "Indique le numéro du tournoi et un joueur.");
      }
      const cat = url.searchParams.get("cat") || "";
      return findTournament(Number(id), player, isDebug(url), /^\d{1,9}$/.test(cat) ? cat : null);
    },
  },
  "/api/player": {
    handler: (url) => playerWithPoints(idParam(url, ID_PLAYER, MSG_PLAYER), isDebug(url), true),
  },
  "/api/players": {
    async handler(url) {
      const ids = [...new Set((url.searchParams.get("ids") || "").split(",").filter((x) => ID_PLAYER.test(x)))].slice(
        0,
        MAX_PLAYERS
      );
      if (!ids.length) throw new ApiError(400, "Aucun joueur.");
      // lite=1 : fiche seule (niveau, club…), sans les points : un appel à la fédération par joueur au lieu de deux.
      return { joueurs: await playersBatch(ids, url.searchParams.get("lite") === "1") };
    },
  },
  "/api/player-matches": {
    async handler(url) {
      const id = idParam(url, ID_PLAYER, MSG_PLAYER);
      return parseMatches(await http("/Players/VictoryDefeat", { params: { numFed: id } }), isDebug(url));
    },
  },
  "/api/search": {
    async handler(url) {
      const q = (url.searchParams.get("q") || "").trim();
      if (q.length < 2) throw new ApiError(400, "Tape au moins 2 lettres.");
      return { joueurs: await searchPlayers(q) };
    },
  },
  "/api/player-tournaments": {
    async handler(url) {
      const id = idParam(url, ID_PLAYER, MSG_PLAYER);
      return { tournois: parsePlayerTournaments(await http(`/Players/Detail/${id}`)) };
    },
  },
  "/api/tournaments": {
    ttl: TTL_HALF_HOUR,
    async handler() {
      return { tournois: await listTournaments() };
    },
  },
  "/api/tournaments-brief": {
    ttl: TTL_HOUR,
    async handler(url) {
      const ids = (url.searchParams.get("ids") || "")
        .split(",")
        .filter((x) => /^\d{1,9}$/.test(x))
        .slice(0, 40);
      if (!ids.length) throw new ApiError(400, "Aucun numéro de tournoi.");
      return { tournois: await tournamentsBrief(ids, isDebug(url)) };
    },
  },
  "/api/clubs": {
    ttl: TTL_DAY,
    async handler(url) {
      const items = (url.searchParams.get("ids") || "")
        .split(",")
        .map((x) => x.trim())
        .filter((x) => /^\d{1,6}(~.*)?$/.test(x))
        .slice(0, 10);
      if (!items.length) throw new ApiError(400, "Aucun club.");
      return { clubs: await clubsAddresses(items) };
    },
  },
  "/api/club-debug": {
    handler: (url) => clubDebug(idParam(url, ID_TOURNAMENT, MSG_TOURNAMENT)),
  },
  "/api/tournament-info": {
    ttl: TTL_HOUR,
    handler: (url) => tournamentInfo(Number(idParam(url, ID_TOURNAMENT, MSG_TOURNAMENT)), isDebug(url)),
  },
};

export { TTL_DEFAULT };
