// Liste des tournois en cours et à venir.
import { http } from "../http.js";
import { parseTournamentList } from "../parsers/tournament-list.js";
import { BASE } from "../config.js";

export async function listTournaments() {
  const byId = new Map();
  const seen = new Set();
  const queue = ["/Competitions/Tournaments"];
  while (queue.length && seen.size < 6) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    let html;
    try {
      html = await http(path);
    } catch {
      continue;
    }
    const root = parseTournamentList(html, byId);
    for (const a of root.querySelectorAll("a")) {
      const href = (a.getAttribute("href") || "").trim();
      if (!href || href.startsWith("#") || /^javascript:/i.test(href)) continue;
      const u = new URL(href, BASE + path);
      if (u.pathname.replace(/\/$/, "").toLowerCase() !== "/competitions/tournaments") continue;
      if ([...u.searchParams.keys()].some((k) => /^(page|p|pg|pagenumber|pageindex)$/i.test(k))) {
        const next = u.pathname + u.search;
        if (!seen.has(next) && !queue.includes(next)) queue.push(next);
      }
    }
  }
  return [...byId.values()];
}
