// Lecture de la liste des tournois (page Tournois et page d'accueil).
import { parse } from "node-html-parser";
import { txt } from "../html.js";

const GENERIC_LINK = /^(voir|inscription|d[ée]tail|s['’]inscrire|plus d['’]infos?|voir le tableau)$/i;

export function parseTournamentList(html, byId) {
  const root = parse(html);
  const BLOCKS = new Set(["article", "li", "tr", "div", "section"]);
  for (const a of root.querySelectorAll("a")) {
    const raw = `${a.getAttribute("href") || ""} ${a.getAttribute("data-url") || ""}`;
    const m = raw.match(/TournamentDetail\/(\d+)/i) || raw.match(/[?&]idTournoi=(\d+)/i);
    if (!m) continue;
    const id = Number(m[1]);

    let box = a.parentNode;
    while (box && !BLOCKS.has((box.tagName || "").toLowerCase())) box = box.parentNode;
    const block = txt(box || a);
    const link = txt(a);
    const d = block.match(/(?:Du\s+)?(\d{2}\/\d{2}\/\d{4})\s*(?:au|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i);

    const it = byId.get(id) || { id, nom: null, debut: null, fin: null };
    if (!it.nom && link && !GENERIC_LINK.test(link) && !/^\d+$/.test(link)) it.nom = link;
    if (!it.debut && d) {
      it.debut = d[1];
      it.fin = d[2];
    }
    byId.set(id, it);
  }
  return root;
}
