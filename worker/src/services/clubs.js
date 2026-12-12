// Adresse de plusieurs clubs + diagnostic.
import { parse } from "node-html-parser";
import { http } from "../http.js";
import { textNodes, txt } from "../html.js";
import { parseClubAddress } from "../parsers/club.js";

// Adresse de plusieurs clubs. Chaque élément : « id » ou « id~nom ».
export function clubsAddresses(items) {
  return Promise.all(items.map(clubAddress));
}

async function clubAddress(item) {
  const [id, nom] = item.split("~");
  const paths = [`/Clubs/Detail/${id}`];
  if (nom) paths.unshift(`/Clubs/Detail/${id}-${encodeURIComponent(nom)}`);
  for (const path of paths) {
    try {
      const a = parseClubAddress(await http(path));
      if (a && a.cp) return { id: Number(id), ...a };
    } catch {}
  }
  return { id: Number(id), adresse: null, cp: null, ville: null };
}

// Diagnostic : liens « club » de la page d'un tournoi et texte de la page du club trouvé.
export async function clubDebug(id) {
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
      page = textNodes(parse(await http(path)))
        .map((x) => x.trim())
        .filter(Boolean)
        .join(" | ")
        .slice(0, 2500);
    } catch (e) {
      page = "Erreur : " + (e.message || e);
    }
  }
  return { liens, page };
}
