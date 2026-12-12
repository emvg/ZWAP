// Résumé (nom, dates, club, catégories) de plusieurs tournois à la fois.
import { parse } from "node-html-parser";
import { http } from "../http.js";
import { textNodes, txt } from "../html.js";
import { detailCategories, detailHeading, detailTitle, parseTournamentHeader } from "../parsers/tournament-page.js";

// Résumé (nom, dates, club, catégories) de plusieurs tournois à la fois.
export function tournamentsBrief(ids, debug) {
  return Promise.all(ids.map((id) => briefOne(id, debug)));
}

async function briefOne(id, debug) {
  let out = { id: Number(id), nom: null, debut: null, fin: null, club: null, categories: [] };
  try {
    const page = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
    const h = parseTournamentHeader(page, id);
    out = {
      ...out,
      nom: h && h.titre,
      debut: h && h.debut,
      fin: h && h.fin,
      club: h && h.club_nom,
      club_id: h && h.club_id,
      categories: [...parse(page).querySelectorAll("select#drawCategory option")]
        .filter((o) => (o.getAttribute("value") || "").includes("|"))
        .map((o) => txt(o)),
    };
  } catch {}
  if (!out.nom) {
    // pas de tableau publié : on lit la page de détail
    try {
      const dp = await http(`/Competitions/TournamentDetail/${id}`);
      const hd = detailHeading(dp);
      if (debug) {
        out.texte = textNodes(parse(dp))
          .map((x) => x.trim())
          .filter(Boolean)
          .join(" | ")
          .slice(0, 2500);
      }
      out = {
        ...out,
        nom: detailTitle(dp, id) || hd.titre,
        debut: out.debut || hd.debut,
        fin: out.fin || hd.fin,
        club: out.club || hd.titre,
        categories: out.categories.length ? out.categories : detailCategories(dp),
      };
    } catch {}
  }
  return out;
}
