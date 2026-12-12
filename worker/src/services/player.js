// Fiche d'un joueur avec ses points.
import { http } from "../http.js";
import { parsePlayer, parseRanking } from "../parsers/player.js";

// Fiche du joueur + points (onglet « Ranking »). Les points sont facultatifs : null s'ils ne peuvent pas être lus.
export async function playerWithPoints(id, debug) {
  const html = await http(`/Players/Detail/${id}`);
  const data = parsePlayer(html, Number(id));
  try {
    data.points = parseRanking(await http("/Players/Ranking", { params: { numFed: id } }));
  } catch {
    data.points = null;
  }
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
