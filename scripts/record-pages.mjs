// Enregistre de VRAIES pages de la fédération dans tests/worker/pages/ pour les tests locaux
// (tests/worker/real-pages.test.mjs). « node scripts/record-pages.mjs [numéro d'affiliation] ».
// Ces pages contiennent des noms de joueurs : le dossier est ignoré par git, il reste sur votre ordinateur.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { http } from "../worker/src/http.js";
import { listTournaments } from "../worker/src/services/list-tournaments.js";
import { tournamentsBrief } from "../worker/src/services/tournaments-brief.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.env.ZWAP_PAGES_DIR || path.join(root, "tests/worker/pages");
const playerId = process.argv[2] || process.env.CANARY_PLAYER || "1113717";

fs.mkdirSync(dir, { recursive: true });
const save = (name, content) => {
  fs.writeFileSync(path.join(dir, name), content);
  console.log("✔", name, `(${content.length} octets)`);
};

save(`player-detail-${playerId}.html`, await http(`/Players/Detail/${playerId}`));
save(`player-ranking-${playerId}.html`, await http("/Players/Ranking", { params: { numFed: playerId } }));
save(`player-victory-defeat-${playerId}.html`, await http("/Players/VictoryDefeat", { params: { numFed: playerId } }));
save("tournaments-list.html", await http("/Competitions/Tournaments"));

const ids = (await listTournaments()).slice(0, 6).map((t) => String(t.id));
const withDraw = (await tournamentsBrief(ids, false)).find((b) => b.nom && b.categories.length > 0);
if (withDraw) {
  save(
    `tournament-draw-${withDraw.id}.html`,
    await http("/Competitions/TournamentDraw", { params: { idTournoi: withDraw.id } })
  );
  save(`tournament-detail-${withDraw.id}.html`, await http(`/Competitions/TournamentDetail/${withDraw.id}`));
} else {
  console.log("Aucun tournoi avec tableau parmi les premiers de la liste : pages de tournoi non enregistrées.");
}
console.log(`\nPages enregistrées dans ${dir}. Lancez maintenant : npm test`);
