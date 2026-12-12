// Informations détaillées d'un tournoi (titre, dates, club, catégories).
import { BASE } from "../config.js";
import { collectTitles, detailHeading, detailTitle, parseTournamentHeader } from "../parsers/tournament-page.js";
import { http } from "../http.js";
import { isClubLabel } from "../parsers/club.js";

async function getPage(url) {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    return r.ok ? await r.text() : "";
  } catch {
    return "";
  }
}

export async function tournamentInfo(id, debug = false) {
  const [home, list] = await Promise.all([
    getPage("https://padel.tppwb.be/"),
    getPage(BASE + "/Competitions/Tournaments"),
  ]);
  const titles = new Map();
  collectTitles(titles, home, "h3 a");
  collectTitles(titles, list, "a");

  let info = { id, nom: null, club: null, club_id: null, club_nom: null, debut: null, fin: null };
  try {
    const html = await http("/Competitions/TournamentDraw", { params: { idTournoi: id } });
    info = parseTournamentHeader(html, id) || info;
  } catch {}

  let detailHtml = "";
  try {
    detailHtml = await http(`/Competitions/TournamentDetail/${id}`);
  } catch {}
  const heading = detailHtml ? detailHeading(detailHtml) : { titre: null, debut: null, fin: null };

  // 1) <h1> de la page détail  2) titre affiché sur padel.tppwb.be  3) titre de l'en-tête  4) texte de la page détail
  let nom = null;
  let source = "en-tete";
  const tries = [
    ["h1", heading.titre && !isClubLabel(heading.titre, info) ? heading.titre : null],
    ["site", titles.get(String(id))],
    ["titre-en-tete", info.titre],
    ["detail", detailHtml ? detailTitle(detailHtml, id) : null],
  ];
  for (const [src, val] of tries) {
    if (val) {
      nom = val;
      source = src;
      break;
    }
  }

  const out = {
    ...info,
    nom: nom || info.nom,
    debut: heading.debut || info.debut,
    fin: heading.fin || info.fin,
    source,
  };
  if (debug)
    out.debug = {
      titres_connus: titles.size,
      h1: heading.titre,
      detail: detailHtml ? detailTitle(detailHtml, id) : null,
    };
  return out;
}
