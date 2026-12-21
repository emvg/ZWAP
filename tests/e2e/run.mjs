// Lance les parcours dans un vrai navigateur et compare à baseline.json.
//   npm run test:e2e           compare (échoue si quelque chose a changé)
//   npm run test:e2e:update    enregistre le résultat actuel comme nouvelle référence (après un changement voulu)
// Prérequis (une seule fois) : npm install && npx playwright install chromium
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "../..");
const BASELINE = path.join(here, "baseline.json");
const update = process.argv.includes("--update");

// deux processus en parallèle (chacun avec son lot de parcours) pour gagner du temps
const GROUPS = [
  "calcul-pixel,calcul-pc,joueur-pixel,joueur-iphone-sombre,joueur-sans-match,radio-pixel,install-android,maj-dispo",
  "joueur-pc,petit-320,tournois-pixel,tournois-pc,reglages-pixel,reglages-iphone,install-iphone,theme-sombre-sauve",
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zwap-e2e-"));

const runGroup = (only, i) =>
  new Promise((resolve, reject) => {
    const out = path.join(tmp, `out${i}.json`);
    const p = spawn(process.execPath, [path.join(here, "golden.mjs"), ROOT, out], {
      env: { ...process.env, ONLY: only },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    p.stdout.on("data", (d) => (log += d));
    p.stderr.on("data", (d) => (log += d));
    p.on("exit", (code) => (code === 0 ? resolve(JSON.parse(fs.readFileSync(out, "utf8"))) : reject(new Error(log))));
  });

const sha = (x) =>
  crypto
    .createHash("sha1")
    .update(JSON.stringify(x ?? null))
    .digest("hex")
    .slice(0, 12);

let results;
try {
  results = await Promise.all(GROUPS.map(runGroup));
} catch (e) {
  console.error(
    "Impossible de lancer le navigateur. Avez-vous fait « npm install » puis « npx playwright install chromium » ?\n\n" +
      e.message
  );
  process.exit(2);
}
const merged = Object.assign(
  {},
  ...results.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "__log")))
);
const summary = {
  scenarios: {},
  requetes: [...new Set(results.flatMap((r) => r.__log.requests))].sort(),
  erreurs: [...new Set(results.flatMap((r) => r.__log.errors))].sort(),
};
for (const name of Object.keys(merged).sort()) {
  summary.scenarios[name] = merged[name].map((s) => ({
    etape: s.label,
    erreur: s.err || null,
    page: sha(s.html),
    stockage: sha(s.ls),
    historique: sha(s.hist),
    divers: sha([s.hash, s.theme, s.active, s.scroll]),
  }));
}

if (update) {
  fs.writeFileSync(BASELINE, JSON.stringify(summary, null, 1));
  console.log(
    "Référence enregistrée :",
    Object.values(summary.scenarios).reduce((a, s) => a + s.length, 0),
    "étapes."
  );
  process.exit(0);
}

const ref = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
const problems = [];
for (const name of new Set([...Object.keys(ref.scenarios), ...Object.keys(summary.scenarios)])) {
  const a = ref.scenarios[name],
    b = summary.scenarios[name];
  if (!a || !b) {
    problems.push(`parcours « ${name} » ${a ? "absent maintenant" : "nouveau"}`);
    continue;
  }
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i],
      y = b[i];
    if (!x || !y) {
      problems.push(`${name} : nombre d'étapes différent (${a.length} → ${b.length})`);
      break;
    }
    const changed = ["erreur", "page", "stockage", "historique", "divers"].filter((k) => x[k] !== y[k]);
    if (changed.length) problems.push(`${name}, étape ${i + 1} « ${x.etape} » : ${changed.join(", ")} a changé`);
  }
}
if (JSON.stringify(ref.requetes) !== JSON.stringify(summary.requetes))
  problems.push("la liste des requêtes envoyées à l'API a changé");
if (summary.erreurs.length) problems.push("erreurs dans la page : " + summary.erreurs.join(" | "));
if (problems.length) {
  console.error("DIFFÉRENCES avec la référence :\n - " + problems.join("\n - "));
  console.error("\nSi le changement est voulu : npm run test:e2e:update (puis vérifier le diff de baseline.json).");
  process.exit(1);
}
// le service worker doit mettre en cache tous les fichiers, l'app doit s'ouvrir sans réseau, et les mises à jour doivent se passer proprement
for (const [script, msg] of [
  ["offline.mjs", "test hors ligne en échec"],
  ["sw-update.mjs", "test du service worker (démarrage / mise à jour) en échec"],
  ["progressive.mjs", "test de l'affichage progressif en échec"],
]) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(here, script)], { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(msg))));
  }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
console.log(
  "e2e OK :",
  Object.values(summary.scenarios).reduce((a, s) => a + s.length, 0),
  "étapes identiques à la référence."
);
