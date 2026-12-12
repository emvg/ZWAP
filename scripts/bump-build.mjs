// Change le numéro de version de l'app (format AAAAMMJJ-HHMM) dans index.html.
// À lancer avant chaque mise en ligne : « npm run bump ». Les téléphones qui ont l'app ouverte
// verront alors le bandeau « Nouvelle version ».
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "index.html");
const d = new Date();
const p = (n) => String(n).padStart(2, "0");
const build = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;

let html = fs.readFileSync(file, "utf8");
const before = html;
html = html.replace(/(<meta name="zwap-build" content=")\d{8}-\d{4}(")/, `$1${build}$2`);
// ancien repère lu par les anciennes versions de l'app (à supprimer quand plus personne n'a l'ancienne version)
html = html.replace(/(ZBUILD=")\d{8}-\d{4}(")/, `$1${build}$2`);
if (html === before) {
  console.error("Numéro de version introuvable dans index.html");
  process.exit(1);
}
fs.writeFileSync(file, html);
console.log("Version :", build);
