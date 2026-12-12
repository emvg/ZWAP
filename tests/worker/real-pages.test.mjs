// Lit de VRAIES pages de la fédération (enregistrées avec « node scripts/record-pages.mjs ») avec les parseurs.
// Sans dossier tests/worker/pages/, ces tests sont simplement ignorés (c'est le cas sur GitHub).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseMatches, parsePlayer, parsePlayerTournaments, parseRanking } from "../../worker/src/parsers/player.js";
import { parseTournamentList } from "../../worker/src/parsers/tournament-list.js";
import { parseTournamentHeader } from "../../worker/src/parsers/tournament-page.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.ZWAP_PAGES_DIR || path.join(here, "pages");
const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
const find = (prefix) => files.find((f) => f.startsWith(prefix));
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const idOf = (f) => f.replace(/\D/g, "");
const skip = (prefix) => (find(prefix) ? false : "page non enregistrée (node scripts/record-pages.mjs)");

test("vraie page : fiche joueur", { skip: skip("player-detail-") }, () => {
  const f = find("player-detail-");
  const p = parsePlayer(read(f), Number(idOf(f)));
  assert.ok(p.nom && p.nom.length > 2, "nom");
  assert.equal(typeof p.valeur_double, "number", "niveau en double");
  assert.ok(p.club && p.club.nom, "club");
  assert.ok(Number.isInteger(p.saison), "saison");
  assert.match(p.premiere_affiliation, /^\d{2}\/\d{2}\/\d{4}$/, "première affiliation");
  assert.ok(parsePlayerTournaments(read(f)).length > 0, "tournois du joueur");
});

test("vraie page : points (Ranking)", { skip: skip("player-ranking-") }, () => {
  const r = parseRanking(read(find("player-ranking-")));
  assert.ok(r, "points non lus");
  assert.equal(typeof r.tournois, "number");
  assert.equal(typeof r.interclubs, "number");
  assert.ok(r.events.length > 0, "événements");
});

test("vraie page : victoires et défaites", { skip: skip("player-victory-defeat-") }, () => {
  const m = parseMatches(read(find("player-victory-defeat-")), false);
  assert.ok(m, "onglet non reconnu");
  assert.ok(m.v.length + m.d.length > 0, "aucun match lu");
});

test("vraie page : liste des tournois", { skip: skip("tournaments-list") }, () => {
  const byId = new Map();
  parseTournamentList(read(find("tournaments-list")), byId);
  assert.ok(byId.size > 0, "aucun tournoi lu");
});

test("vraie page : en-tête d'un tournoi", { skip: skip("tournament-draw-") }, () => {
  const f = find("tournament-draw-");
  const h = parseTournamentHeader(read(f), idOf(f));
  assert.ok(h && h.titre, "titre du tournoi");
});
