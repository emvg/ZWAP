// Fiche d'un joueur avec ses points.
import { http } from "../http.js";
import { parsePlayer, parsePointsPwb, parseRanking } from "../parsers/player.js";
import { APP_BASE } from "../config.js";

// Fiche du joueur + points (onglet « Ranking ») + Points PWB (fiche app-padel).
// Les points et les Points PWB sont facultatifs : null s'ils ne peuvent pas être lus.
// withPwb : seulement pour la fiche ouverte seule (un appel de plus), pas pour les lots de /api/players.
export async function playerWithPoints(id, debug, withPwb = false) {
  const [html, ranking, pwb] = await Promise.all([
    http(`/Players/Detail/${id}`),
    http("/Players/Ranking", { params: { numFed: id } }).catch(() => null),
    withPwb ? http(`${APP_BASE}/Players/Detail/${id}`).catch(() => null) : null,
  ]);
  const data = parsePlayer(html, Number(id));
  try {
    data.points = ranking ? parseRanking(ranking) : null;
  } catch {
    data.points = null;
  }
  if (withPwb) data.points_pwb = pwb ? parsePointsPwb(pwb) : null;
  if (debug) data.debug = playerDebug(html);
  return data;
}

// Aide au diagnostic : extraits du texte de la page autour des mots clés (points, club).
function playerDebug(html) {
  const txt = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const grab = (re) => [...txt.matchAll(re)].slice(0, 12).map((m) => m[0]);
  return {
    pts: grab(/.{0,60}\bpts\b.{0,60}/gi),
    motsCles: grab(/.{0,40}(Interclub|Tournoi|Classement|Rang|Club).{0,60}/gi),
    liensClub: [...html.matchAll(/<a[^>]*href="[^"]*Club[^"]*"[^>]*>[\s\S]{0,80}/gi)].slice(0, 5).map((m) => m[0]),
    debutTexte: txt.slice(0, 1500),
  };
}
