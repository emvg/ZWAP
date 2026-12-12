// Lecture de l'adresse d'un club.
import { parse } from "node-html-parser";
import { textNodes } from "../html.js";

export function parseClubAddress(html) {
  // lecture rapide (la page club contient de longues listes de membres : on évite de tout analyser)
  const fast = String(html).match(/Adresse\s*<\/[^>]+>([\s\S]{0,600}?)T[ée]l[ée]phone/i);
  if (fast) {
    const raw = fast[1]
      .replace(/<[^>]*>/g, ",")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .replace(/(\s*,\s*)+/g, ", ")
      .replace(/^,\s*|,\s*$/g, "")
      .trim();
    const m = raw.match(/\b(\d{4})\s+([^,]+)/);
    if (m) return { adresse: raw.replace(/\s+,/g, ","), cp: m[1], ville: m[2].trim() };
  }
  const t = textNodes(parse(html))
    .map((x) => x.trim())
    .filter(Boolean);
  const i = t.findIndex((x) => /^adresse$/i.test(x));
  if (i < 0) return null;
  const seg = [];
  for (let j = i + 1; j < t.length && j < i + 6; j++) {
    if (/^(t[ée]l[ée]phone|correspondant)/i.test(t[j])) break;
    seg.push(t[j]);
  }
  const m = seg.map((x) => x.match(/^(\d{4})\s+(.+)$/)).find(Boolean);
  return { adresse: seg.join(", "), cp: m ? m[1] : null, ville: m ? m[2] : null };
}

export function isClubLabel(t, info) {
  const x = String(t).toLowerCase();
  if (info && info.club_id && x.includes(`(${info.club_id})`)) return true;
  return !!(info && info.club_nom && x === String(info.club_nom).toLowerCase());
}
