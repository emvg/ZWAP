// Lecture de la fiche d'un joueur : valeur, points (Ranking), matchs (Victoires/Défaites), tournois.
import { parse } from "node-html-parser";
import { decodeEnt, txt } from "../html.js";

export function parsePlayer(html, id) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const pick = (re) => (text.match(re) || [])[1];

  const nameMatch = html.match(new RegExp(`>\\s*([^<>]+?)\\s*\\(${id}\\)`));
  const valeur = pick(/Valeur double\s+(\d+)/);
  const doubles = text.match(/Doubles\s+(\d+)\s+(\d+)/);

  const clubMatch = html.match(/<a[^>]*href="[^"]*\/Clubs\/Detail\/(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
  const saison = pick(/Saison\s+(\d{4})/);

  return {
    id,
    nom: nameMatch ? nameMatch[1].trim() : null,
    valeur_double: valeur ? Number(valeur) : null,
    doubles: doubles ? [Number(doubles[1]), Number(doubles[2])] : null,
    saison: saison ? Number(saison) : null,
    premiere_affiliation: pick(/Premi[èe]re affiliation\s+(\d{2}\/\d{2}\/\d{4})/) || null,
    actif_depuis: pick(/Actif depuis le\s+(\d{2}\/\d{2}\/\d{4})/) || null,
    club: clubMatch
      ? {
          id: Number(clubMatch[1]),
          nom: clubMatch[2]
            .replace(/<[^>]+>/g, " ")
            .replace(/\s*\(\d+\)\s*$/, "")
            .replace(/\s+/g, " ")
            .trim(),
        }
      : null,
  };
}

// Fiche du joueur sur app-padel : « Points PWB 835 au 22/12/2026 » (nouveau système, recalculé chaque mardi).
export function parsePointsPwb(html) {
  const text = decodeEnt(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  );
  const m = text.match(/Points\s+PWB\s*:?\s*(\d[\d\s.]*?)\s+au\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  return m ? { points: Number(m[1].replace(/[\s.]/g, "")), date: `${m[4]}-${m[3]}-${m[2]}` } : null;
}

export function parseMatches(html, withText) {
  const text = decodeEnt(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  );
  const iV = text.search(/\bVictoires\b/);
  const iD = text.search(/\bD[ée]faites\b/);
  if (iV < 0 && iD < 0) return withText ? { v: [], d: [], texte: text.slice(0, 3000) } : null;
  const depuis = (text.match(/depuis le (\d{2})\/(\d{2})\/(\d{4})/) || []).slice(1);
  const re =
    /(Tournoi|Interclubs?)\s+(.+?)\s+le\s+(\d{2})\/(\d{2})\/(\d{4})\s+(.+?)\s+Avec\s+(.+?)\s*\(P(\d+)\)\s*(\d+)\s*pts\s+Contre\s+(.+?)\s*\(P(\d+)\)\s*\/\s*(.+?)\s*\(P(\d+)\)\s*(\d+)\s*pts\s+(.+?)\s*Voir tableau/g;
  const grab = (section) => {
    const out = [];
    for (const m of section.matchAll(re)) {
      out.push({
        t: /^Interclub/i.test(m[1]) ? "I" : "T",
        nom: m[2].trim(),
        date: `${m[5]}-${m[4]}-${m[3]}`,
        cat: m[6].trim(),
        par: { nom: m[7].trim(), p: Number(m[8]) },
        pts: Number(m[9]),
        adv: [
          { nom: m[10].trim(), p: Number(m[11]) },
          { nom: m[12].trim(), p: Number(m[13]) },
        ],
        ptsAdv: Number(m[14]),
        score: m[15].trim(),
      });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  };
  const vEnd = iD > iV && iV >= 0 ? iD : text.length;
  const v = iV >= 0 ? grab(text.slice(iV, vEnd)) : [];
  const d = iD >= 0 ? grab(text.slice(iD, iV > iD ? iV : text.length)) : [];
  const res = { v, d, depuis: depuis.length === 3 ? `${depuis[2]}-${depuis[1]}-${depuis[0]}` : null };
  if (withText) res.texte = text.slice(0, 3000);
  return res;
}

export function parseRanking(html) {
  const text = decodeEnt(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  );
  const num = (v) => Number(String(v).replace(/[\s.]/g, ""));
  const md = text.match(/\bMD\s*:\s*(\d[\d\s.]*?)\s*pts(?:\s*#\s*(\d+))?/);
  const iT = text.search(/Tournois\s*:\s*\d/);
  const iI = text.search(/Interclubs?\s*:\s*\d/);
  if (!md && iT < 0 && iI < 0) return null;
  const tot = (re, from) => {
    const m = text.slice(Math.max(from, 0)).match(re);
    return m ? num(m[1]) : null;
  };
  const tournois = iT >= 0 ? tot(/Tournois\s*:\s*(\d[\d\s.]*?)\s*pts/, iT) : null;
  const interclubs = iI >= 0 ? tot(/Interclubs?\s*:\s*(\d[\d\s.]*?)\s*pts/, iI) : null;

  // Résultats : on découpe chaque section en entrées qui se terminent par "<n> pts".
  const events = [];
  const grab = (section, type) => {
    const re = /\s*(.+?)\s+(\d{2})\/(\d{2})\/(\d{4})\s+(.+?)\s+(\d+)\s*pts/g;
    for (const m of section.matchAll(re)) {
      const mid = m[5].trim().split(/\s+/);
      events.push({
        t: type,
        nom: m[1].trim(),
        date: `${m[4]}-${m[3]}-${m[2]}`,
        cat: mid.slice(0, 2).join(" "),
        res: mid.slice(2).join(" "),
        pts: Number(m[6]),
      });
    }
  };
  if (iT >= 0) {
    const after = text.indexOf("pts", iT) + 3;
    const end = iI > iT ? iI : text.length;
    grab(text.slice(after, end), "T");
  }
  if (iI >= 0) {
    const after = text.indexOf("pts", iI) + 3;
    const end = iT > iI ? iT : text.length;
    grab(text.slice(after, end), "I");
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  return {
    md: md ? { pts: num(md[1]), rang: md[2] ? Number(md[2]) : null } : null,
    tournois,
    interclubs,
    events,
  };
}

// Cherche dans la fiche du joueur tous les liens qui contiennent idTournoi=...
export function parsePlayerTournaments(html) {
  const found = new Map();
  for (const a of parse(html).querySelectorAll("a")) {
    const href = a.getAttribute("href") || a.getAttribute("data-url") || "";
    const m = href.match(/idTournoi=(\d+)/i);
    if (m && !found.has(m[1])) found.set(m[1], txt(a));
  }
  if (!found.size) {
    for (const m of html.matchAll(/idTournoi=(\d+)/gi)) found.set(m[1], "");
  }
  return [...found].map(([id, nom]) => ({ id: Number(id), nom: nom || `Tournoi ${id}` }));
}
