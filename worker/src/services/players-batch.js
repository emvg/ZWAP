// Fiches de plusieurs joueurs en une seule requête (utile pour les niveaux des joueurs d'un tournoi).
import { playerWithPoints } from "./player.js";

// Une fiche coûte 2 appels à la fédération ; le plan gratuit en autorise 50 par requête.
export const MAX_PLAYERS = 10;
// Nombre de fiches lues en même temps (pour ne pas surcharger le site de la fédération).
const PARALLEL = 5;

// Renvoie { id: fiche }, ou { id: null } si la fiche d'un joueur n'a pas pu être lue.
export async function playersBatch(ids) {
  const results = new Array(ids.length).fill(null);
  let next = 0;
  const work = async () => {
    while (next < ids.length) {
      const i = next++;
      try {
        results[i] = await playerWithPoints(ids[i], false);
      } catch {}
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, ids.length) }, work));
  return Object.fromEntries(ids.map((id, i) => [id, results[i]]));
}
