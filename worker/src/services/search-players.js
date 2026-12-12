// Recherche de joueurs par nom (autocomplétion de la fédération).
import { http } from "../http.js";
import { ApiError } from "../errors.js";

export async function searchPlayers(q) {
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
