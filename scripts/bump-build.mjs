// Change le numéro de version de l'app (format AAAAMMJJ-HHMM) dans index.html et sw.js, et recalcule l'empreinte des fichiers.
// À lancer avant chaque mise en ligne : « npm run bump ». Le service worker (sw.js) change alors, ce qui fait installer la
// nouvelle version sur les téléphones, et ceux qui ont l'app ouverte voient le bandeau « Nouvelle version ».
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fingerprint } from "./fingerprint.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const d = new Date();
const p = (n) => String(n).padStart(2, "0");
const build = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;

const indexFile = path.join(root, "index.html");
let html = fs.readFileSync(indexFile, "utf8");
const before = html;
html = html.replace(/(<meta name="zwap-build" content=")\d{8}-\d{4}(")/, `$1${build}$2`);
// ancien repère lu par les anciennes versions de l'app (à supprimer quand plus personne n'a l'ancienne version)
html = html.replace(/(ZBUILD=")\d{8}-\d{4}(")/, `$1${build}$2`);
if (html === before && !/content="\d{8}-\d{4}"/.test(html)) {
  console.error("Numéro de version introuvable dans index.html");
  process.exit(1);
}
fs.writeFileSync(indexFile, html);

// l'empreinte est calculée après la mise à jour d'index.html (le numéro de version n'y compte pas, voir fingerprint.mjs)
const swFile = path.join(root, "sw.js");
let sw = fs.readFileSync(swFile, "utf8");
const swBefore = sw;
sw = sw.replace(/(const BUILD = ")\d{8}-\d{4}(")/, `$1${build}$2`);
sw = sw.replace(/(const FINGERPRINT = ")[0-9a-f]+(")/, `$1${fingerprint(root)}$2`);
if (sw === swBefore && !/const BUILD = "\d{8}-\d{4}"/.test(sw)) {
  console.error("BUILD introuvable dans sw.js");
  process.exit(1);
}
fs.writeFileSync(swFile, sw);
console.log("Version :", build);
