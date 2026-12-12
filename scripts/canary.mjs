// Contrôle du site de la fédération : « node scripts/canary.mjs [numéro d'affiliation] ».
// Code de sortie 1 si un contrôle échoue (GitHub Actions envoie alors un e-mail). Voir docs/ARCHITECTURE.md.
import { runChecks } from "./canary-checks.mjs";

const playerId = process.argv[2] || process.env.CANARY_PLAYER || "1113717";
const results = await runChecks(playerId);
for (const r of results) console.log(`${r.ok ? "✔" : "✖"} ${r.name}${r.detail ? " : " + r.detail : ""}`);
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error(
    `\n${failed.length} contrôle(s) en échec sur ${results.length} : le site de la fédération a peut-être changé.`
  );
  process.exit(1);
}
console.log(`\nTout est conforme (${results.length} contrôles).`);
