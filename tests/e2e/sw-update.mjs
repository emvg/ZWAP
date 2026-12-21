// Test du service worker en conditions réelles : démarrage instantané depuis le cache (même réseau très lent), mise à jour d'une
// version à l'autre, et mise à jour interrompue (un fichier manque) qui ne doit jamais mélanger deux versions.
// Trois « versions » du site sont fabriquées dans un dossier temporaire à partir des fichiers de l'app.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { appFiles, fingerprint } from "../../scripts/fingerprint.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || "playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zwap-sw-"));

// fabrique une version : copie des fichiers de l'app, numéro de version, marqueur visible dans la page, empreinte
function makeVersion(name, build) {
  const dir = path.join(tmp, name);
  for (const f of [...appFiles(ROOT), "sw.js"]) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  }
  const edit = (f, fn) => fs.writeFileSync(path.join(dir, f), fn(fs.readFileSync(path.join(dir, f), "utf8")));
  edit("index.html", (s) => s.replace(/\d{8}-\d{4}/g, build));
  edit("js/main.js", (s) => s + `\nwindow.__zv = "${name}";\n`);
  edit("sw.js", (s) => s.replace(/const BUILD = "[^"]+"/, `const BUILD = "${build}"`));
  edit("sw.js", (s) => s.replace(/const FINGERPRINT = "[^"]+"/, `const FINGERPRINT = "${fingerprint(dir)}"`));
  return dir;
}
const dirs = {
  v1: makeVersion("v1", "20300101-0001"),
  v2: makeVersion("v2", "20300101-0002"),
  v3: makeVersion("v3", "20300101-0003"),
};

let current = dirs.v1,
  delay = 0,
  missing = "";
const hits = [];
const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split("?")[0]);
  hits.push(url + "[" + req.headers["sec-fetch-dest"] + "," + (req.headers["cache-control"] || "") + "]");
  if (url.endsWith("/")) url += "index.html";
  const file = path.join(current, url);
  setTimeout(() => {
    if (url.endsWith(missing) && missing) {
      res.statusCode = 404;
      return res.end("nf");
    }
    if (!file.startsWith(current) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.statusCode = 404;
      return res.end("nf");
    }
    res.setHeader("content-type", MIME[path.extname(file)] || "application/octet-stream");
    res.setHeader("cache-control", "no-store");
    res.end(fs.readFileSync(file));
  }, delay);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const BASE = "http://127.0.0.1:" + server.address().port;

const fail = [];
const check = (cond, msg) => cond || fail.push(msg);
const browser = await chromium.launch();
const ctx = await browser.newContext();
const errors = [];
const open = async () => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};
const version = (p) => p.evaluate(() => window.__zv || null);
const cacheNames = (p) => p.evaluate(() => caches.keys());
const waitActive = (p, build) =>
  p.waitForFunction(
    async (b) => {
      const r = await navigator.serviceWorker.getRegistration();
      if (!(r && r.active && r.active.state === "activated")) return false;
      return (await caches.keys()).some((k) => k.startsWith("zwap-" + b));
    },
    build,
    { timeout: 15000 }
  );

// 1. première visite : installation complète
let p = await open();
await p.goto(BASE + "/");
await waitActive(p, "20300101-0001");
await p.waitForTimeout(2000); // laisse finir l'installation avant de fermer la page
check((await version(p)) === "v1", "première visite : version v1 attendue");
check((await cacheNames(p)).length === 1, "un seul cache après l'installation");

await p.close();

// 2. réseau très lent (4 s par requête) : l'app doit s'ouvrir tout de suite depuis le cache
delay = 4000;
hits.length = 0;
p = await open();
const t0 = Date.now();
await p
  .goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 12000 })
  .catch(() => fail.push("réseau lent : ouverture bloquée (" + hits.join(",") + ")"));
await p
  .waitForSelector(".tabs button", { timeout: 3000 })
  .catch(() => fail.push("réseau lent : l'app ne s'ouvre pas à temps"));
const ms = Date.now() - t0;
check(ms < 1500, `réseau lent : démarrage en ${ms} ms (attendu moins de 1500)`);
check((await version(p)) === "v1", "réseau lent : version v1 attendue");
await p.waitForTimeout(500);
check(
  !hits.some((h) => /\.(js|css|woff2|png)$/.test(h)),
  "réseau lent : des fichiers de l'app ont été demandés au réseau : " +
    hits.filter((h) => /\.(js|css|woff2|png)$/.test(h)).join(", ")
);
await p.close();
delay = 0;

// 3. mise à jour v1 → v2 : le bandeau apparaît, le bouton installe puis recharge sur la v2
current = dirs.v2;
p = await open();
await p.goto(BASE + "/");
check((await version(p)) === "v1", "mise à jour : la page doit d'abord s'ouvrir en v1 (depuis le cache)");
await p
  .waitForSelector("#upd", { timeout: 15000 })
  .catch(() => fail.push("mise à jour : le bandeau « Nouvelle version » n'apparaît pas"));
await p.click("#upd button:not(.x)").catch(() => fail.push("mise à jour : bouton « Mettre à jour » introuvable"));
await p
  .waitForFunction(() => window.__zv === "v2", null, { timeout: 15000 })
  .catch(() => fail.push("mise à jour : la page n'est pas passée en v2"));
await p.waitForTimeout(800);
const names2 = await cacheNames(p);
check(
  names2.length === 1 && names2[0].startsWith("zwap-20300101-0002"),
  "mise à jour : l'ancien cache doit être supprimé, obtenu " + names2.join(",")
);
await p.close();

// 4. mise à jour interrompue (un fichier manque sur le serveur) : on reste sur la v2, cohérente et utilisable
current = dirs.v3;
missing = "js/tabs.js";
p = await open();
await p.goto(BASE + "/");
check((await version(p)) === "v2", "mise à jour interrompue : la page doit rester en v2");
await p.waitForSelector("#upd", { timeout: 15000 }).catch(() => fail.push("mise à jour interrompue : bandeau absent"));
await p.click("#upd button:not(.x)").catch(() => {});
await p.waitForTimeout(3000);
await p
  .waitForSelector(".tabs button", { timeout: 5000 })
  .catch(() => fail.push("mise à jour interrompue : l'app ne s'ouvre plus"));
check(
  (await version(p)) === "v2",
  "mise à jour interrompue : v2 attendue après le rechargement, obtenu " + (await version(p))
);
const names3 = await cacheNames(p);
check(
  names3.every((n) => n.startsWith("zwap-20300101-0002")),
  "mise à jour interrompue : le cache de la v2 doit rester seul actif, obtenu " + names3.join(",")
);
await p.click("#t1").catch(() => fail.push("mise à jour interrompue : onglet Calcul inutilisable"));
check(
  (await p.textContent("#prob").catch(() => null)) === "50%",
  "mise à jour interrompue : le calcul ne fonctionne plus"
);
await p.close();

// 5. serveur coupé : l'app s'ouvre quand même
await ctx.setOffline(true);
p = await open();
await p.goto(BASE + "/").catch(() => {});
await p.waitForSelector(".tabs button", { timeout: 5000 }).catch(() => fail.push("hors ligne : l'app ne s'ouvre pas"));
await p.close();

if (errors.length) fail.push("erreurs de page : " + [...new Set(errors)].join(" | "));
await browser.close();
server.close();
fs.rmSync(tmp, { recursive: true, force: true });
if (fail.length) {
  console.error("Service worker : ÉCHEC\n - " + fail.join("\n - "));
  process.exit(1);
}
console.log(
  "service worker OK : démarrage instantané même réseau très lent, mise à jour appliquée, mise à jour interrompue sans mélange."
);
