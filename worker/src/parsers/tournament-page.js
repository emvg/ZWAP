// Lecture de la page d'un tournoi : en-tête, titres, catégories.
import { parse } from "node-html-parser";
import { textNodes, txt } from "../html.js";

// Uniformise un titre : espaces et tirets de bord retirés, première lettre en majuscule,
// et passage en "Casse Normale" quand le texte est entièrement en capitales.
const SMALL = new Set(["de", "du", "des", "la", "le", "les", "et", "en", "au", "aux", "by", "of", "the", "and"]);

export function tidy(str) {
  const t = String(str || "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "");
  if (!t) return "";
  if (t !== t.toUpperCase() || t === t.toLowerCase()) return t.charAt(0).toUpperCase() + t.slice(1);
  return t
    .split(" ")
    .map((w, i) => {
      const lw = w.toLowerCase();
      if (i > 0 && SMALL.has(lw)) return lw;
      if (/^\p{L}{1,3}$/u.test(w) && !SMALL.has(lw)) return w; // sigle : LLN, BBC...
      return lw.replace(/(^|[-'’(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    })
    .join(" ");
}

// En-tête de la page du tournoi : "<ID> [<Club>] - Du JJ/MM/AAAA au JJ/MM/AAAA - <Nom>"
export function parseTournamentHeader(html, id) {
  const re = new RegExp(`\\b${id}\\s*\\[`);
  const title = textNodes(parse(html)).find((t) => re.test(t));
  if (!title) return null;

  const dates = title.match(/Du\s+(\d{2}\/\d{2}\/\d{4})\s+au\s+(\d{2}\/\d{2}\/\d{4})/i);
  const club = (title.match(/\[([^\]]+)\]/) || [])[1]?.trim() || null;
  const cm = club && club.match(/^(\d+)\s*-\s*(.+)$/);

  // Titre = tout ce qui suit les dates (organisateur et nom de l'épreuve)
  let nom = null;
  if (dates) {
    nom = title
      .slice(title.indexOf(dates[0]) + dates[0].length)
      .replace(/^\s*-\s*/, "")
      .trim();
  }
  const clubNom = tidy(cm ? cm[2] : club || "");
  const titre = nom ? nom.replace(/\s+/g, " ") : null; // texte exact après les dates
  nom = tidy(nom);
  if (!nom && dates) nom = clubNom; // pas de titre après les dates : on prend le nom du club
  if (!nom) {
    const parts = title
      .split(" - ")
      .map((p) => p.trim())
      .filter(Boolean);
    nom = tidy(parts.length >= 3 ? parts[parts.length - 1] : title);
  }

  return {
    id,
    nom,
    titre,
    titre_complet: title,
    club,
    club_id: cm ? cm[1] : null,
    club_nom: clubNom,
    debut: dates ? dates[1] : null,
    fin: dates ? dates[2] : null,
  };
}

// Titres officiels : ceux affichés sur padel.tppwb.be ("Tournois en cours / à venir")
// et sur la liste des tournois. On les reprend tels quels.
const GENERIC = /^(voir|inscription|d[ée]tail|s['’]inscrire|plus d)/i;

export function collectTitles(map, html, selector) {
  for (const a of parse(html).querySelectorAll(selector)) {
    const m = (a.getAttribute("href") || "").match(/TournamentDetail\/(\d+)/i);
    const t = txt(a);
    const brut = /Du\s+\d{2}\/\d{2}\/\d{4}\s+au\s+\d{2}\/\d{2}\/\d{4}/i.test(t);
    if (m && t && !brut && !GENERIC.test(t) && !map.has(m[1])) map.set(m[1], t);
  }
  return map;
}

// Titre exact : <div class="title"><h1>…</h1><span>Du … au …</span></div> (page détail du tournoi)
export function detailHeading(html) {
  const root = parse(html);
  const h1 = root.querySelector("div.title h1");
  const span = root.querySelector("div.title span");
  const titre = h1 ? txt(h1) : "";
  const periode = span ? txt(span) : "";
  const d = periode.match(/(\d{2}\/\d{2}\/\d{4}).*?(\d{2}\/\d{2}\/\d{4})/);
  return { titre: titre || null, debut: d ? d[1] : null, fin: d ? d[2] : null };
}

export function detailTitle(html, id) {
  const text = textNodes(parse(html)).join(" ").replace(/\s+/g, " ");
  const m = text.match(
    new RegExp(`Code tournoi\\s*:?\\s*${id}\\s+(.+?)\\s+(?:Contact|Juge-arbitre|Cat[ée]gories|Infos|Voir)\\b`, "i")
  );
  const t = m ? m[1].trim() : "";
  // la page répète parfois le titre deux fois de suite
  const h = (t.length - 1) / 2;
  const un = Number.isInteger(h) && t.slice(0, h) === t.slice(h + 1) ? t.slice(0, h) : t;
  return un && un.length <= 120 ? un : null;
}

export function detailCategories(html) {
  const LV = new Set([50, 100, 200, 300, 400, 500, 700, 1000]);
  const out = [];
  for (const t of textNodes(parse(html))) {
    const m = t.trim().match(/^([A-Z]{2})\s?(\d{2,4})(?:\s|$)/);
    if (m && LV.has(Number(m[2]))) {
      const c = `${m[1]} ${m[2]}`;
      if (!out.includes(c)) out.push(c);
    }
  }
  return out;
}
