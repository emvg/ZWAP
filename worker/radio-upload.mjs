// Envoie les mp3 du dossier "musique" vers la radio ZWAP et met la liste à jour.
// Nommer les fichiers :  Artiste - Titre.mp3   (25 Mo maximum par fichier)
// Usage (depuis le dossier worker) :  node radio-upload.mjs
// Seuls les morceaux nouveaux ou modifiés sont envoyés. Pour tout renvoyer :  node radio-upload.mjs --tout
// Pour seulement vérifier comment les noms sont lus, sans rien envoyer :  node radio-upload.mjs --essai
import { readdirSync, statSync, writeFileSync, readFileSync, existsSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";

const DIR = "musique";
const win = process.platform === "win32";
const files = readdirSync(DIR)
  .filter((f) => /\.mp3$/i.test(f))
  .sort();
if (!files.length) {
  console.log("Aucun mp3 dans le dossier « " + DIR + " ».");
  process.exit(1);
}
for (const f of files)
  if (statSync(join(DIR, f)).size > 25 * 1024 * 1024) {
    console.log("Trop gros (> 25 Mo) : " + f);
    process.exit(1);
  }

// Selon la version de wrangler, la commande s'écrit de façons différentes : on essaie chacune.
const put = (key, file) => {
  const tail = ["put", key, "--binding", "RADIO", "--path", file];
  const tries = [
    ["kv", "key", ...tail, "--remote"],
    ["kv", "key", ...tail],
    ["kv:key", ...tail],
  ];
  let err = "";
  for (const t of tries) {
    const r = spawnSync("npx", ["wrangler", ...t], { encoding: "utf8", shell: win });
    if (r.status === 0) return;
    err = (r.stderr || "") + (r.stdout || "");
  }
  console.log(err);
  process.exit(1);
};

// --- Lecture du nom du fichier : "Artiste - Titre [style] NCS - Copyright Free Music.mp3" -> artiste + titre ---
const GENRES = [
  "Progressive House",
  "Melodic Dubstep",
  "Tropical House",
  "Electronic Pop",
  "Future Bounce",
  "Future House",
  "Future Trap",
  "Future Bass",
  "Future Garage",
  "Glitch Hop",
  "Drum & Bass",
  "Drum and Bass",
  "Drumstep",
  "Dubstep",
  "Dance Pop",
  "Electro House",
  "Deep House",
  "Bass House",
  "Big Room",
  "Indie Dance",
  "Indie Pop",
  "Hard Dance",
  "Hardstyle",
  "Hip-Hop",
  "Hip Hop",
  "Melodic Bass",
  "Pop Rock",
  "Chillstep",
  "Electropop",
  "Electronic",
  "Electro",
  "Breakbeat",
  "Moombahton",
  "Synthwave",
  "Hyperpop",
  "Psytrance",
  "UK Garage",
  "Garage",
  "Complextro",
  "Dancehall",
  "Reggaeton",
  "Midtempo",
  "Techno",
  "Trance",
  "Phonk",
  "Trap",
  "DnB",
  "House",
  "Chill",
  "Disco",
  "Funk",
  "Rock",
  "Pop",
  "R&B",
  "Acoustic",
  "Alternative",
  "Lofi",
  "Lo-fi",
].sort((a, b) => b.length - a.length);
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const GENRE_END = new RegExp("\\s+(?:" + GENRES.map(esc).join("|") + ")\\s*$", "i");
const NCS_TAIL =
  /\s*(?:[-|–]\s*)?\[?\(?\s*NCS(?:\s+Release)?\s*(?:[-|–:]\s*)?(?:Copyright[\s-]*Free(?:\s+Music)?)?\s*\]?\)?\s*$/i;
function parse(file) {
  let name = file
    .replace(/\.mp3$/i, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Mentions ajoutées par les sites de téléchargement
  name = name
    .replace(
      /\s*[[(]\s*(?:official\s+(?:video|audio|music\s+video)|lyrics?|lyric\s+video|free\s+download|out\s+now|ncs\s+release)\s*[\])]\s*/gi,
      " "
    )
    .trim();
  const hadNcs = NCS_TAIL.test(name) && /NCS/i.test(name.slice(-40));
  if (hadNcs) {
    name = name.replace(NCS_TAIL, "").trim();
    // Quand la mention NCS est là, le style musical (Trap, House...) est juste avant : on l'enlève
    const m = name.match(GENRE_END);
    if (m && name.slice(0, m.index).includes(" - ") && name.slice(name.indexOf(" - ") + 3, m.index).trim())
      name = name.slice(0, m.index).trim();
  }
  const i = name.indexOf(" - ");
  return i > 0 ? { a: name.slice(0, i).trim(), t: name.slice(i + 3).trim() } : { a: "", t: name };
}
const tracks = files.map((f) => ({ ...parse(f), f }));
if (process.argv.includes("--essai")) {
  console.log("Voici comment les noms seront lus (rien n'est envoy\u00e9) :\n");
  tracks.forEach((t) => console.log("  " + (t.a || "(sans artiste)") + "  |  " + t.t));
  process.exit(0);
}

// Mémoire des morceaux déjà envoyés (reste dans le dossier musique, jamais publiée sur GitHub)
const MEM = join(DIR, ".deja-envoyes.json");
let deja = {};
if (!process.argv.includes("--tout") && existsSync(MEM)) {
  try {
    deja = JSON.parse(readFileSync(MEM, "utf8")) || {};
  } catch {
    deja = {};
  }
}
const sig = (f) => {
  const x = statSync(join(DIR, f));
  return x.size + "-" + Math.floor(x.mtimeMs);
};
const aEnvoyer = files.filter((f) => deja[f] !== sig(f));
console.log(
  files.length +
    " morceaux dans le dossier, " +
    aEnvoyer.length +
    " \u00e0 envoyer (" +
    (files.length - aEnvoyer.length) +
    " d\u00e9j\u00e0 en ligne)."
);
let n = 0;
for (const f of aEnvoyer) {
  n++;
  console.log("(" + n + "/" + aEnvoyer.length + ") " + f);
  put(f, join(DIR, f));
  deja[f] = sig(f);
  writeFileSync(MEM, JSON.stringify(deja));
}
const tmp = join(mkdtempSync(join(tmpdir(), "zwap-")), "tracks.json");
writeFileSync(tmp, JSON.stringify(tracks));
put("tracks.json", tmp);
console.log("Terminé : " + files.length + " morceaux dans la radio (" + aEnvoyer.length + " envoyés).");
