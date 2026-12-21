// Test hors ligne : le service worker doit mettre en cache TOUS les fichiers de l'app, puis l'app doit s'ouvrir sans réseau.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || "playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
};

const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split("?")[0]);
  if (url.endsWith("/")) url += "index.html";
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404;
    return res.end("nf");
  }
  res.setHeader("content-type", MIME[path.extname(file)] || "application/octet-stream");
  res.setHeader("cache-control", "no-store");
  res.end(fs.readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const BASE = "http://127.0.0.1:" + server.address().port;

const browser = await chromium.launch();
const ctx = await browser.newContext();
await ctx.route("**/*", (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fail = [];

await page.goto(BASE + "/");
await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => r && r.active), null, {
  timeout: 10000,
});
await page.waitForTimeout(1500);

const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const cacheName = `zwap-${swSrc.match(/const BUILD = "([^"]+)"/)[1]}-${swSrc.match(/const FINGERPRINT = "([^"]+)"/)[1]}`;
const files = [...swSrc.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)]
  .map((m) => m[1])
  .filter((f) => f !== "./");
const cached = await page.evaluate(
  async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname),
  cacheName
);
const missing = files.filter((f) => !cached.includes("/" + f));
if (missing.length) fail.push("fichiers absents du cache hors ligne : " + missing.join(", "));

await ctx.setOffline(true);
await page.reload();
await page.waitForSelector(".tabs button", { timeout: 8000 }).catch(() => fail.push("l'app ne s'ouvre pas hors ligne"));
await page.click("#t1").catch(() => fail.push("onglet Calcul inutilisable hors ligne"));
const prob = await page.textContent("#prob").catch(() => null);
if (prob !== "50%") fail.push("calcul hors ligne : attendu 50 %, obtenu " + prob);
if (errors.length) fail.push("erreurs de page : " + errors.join(" | "));

await browser.close();
server.close();
if (fail.length) {
  console.error("Hors ligne : ÉCHEC\n - " + fail.join("\n - "));
  process.exit(1);
}
console.log(`hors ligne OK : ${cached.length} fichiers en cache, l'app s'ouvre sans réseau.`);
