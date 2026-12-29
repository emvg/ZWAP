// Affichage progressif : on montre tout de suite ce qu'on a, puis on complète.
// 1. Recherche d'un joueur : la liste des tournois apparaît dès le premier lot, se complète ensuite, et ne change pas
//    le filtre choisi par la personne pendant ce temps.
// 2. Ouverture d'un tournoi dont les niveaux manquent : la paire et les matchs s'affichent aussitôt, les niveaux arrivent après.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as F from "./fixtures.mjs";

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

const day = (n) => {
  const d = new Date(Date.now() + n * 86400e3);
  const p = (x) => String(x).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};
// 20 tournois : les 8 premiers (premier lot) sont passés ; le 15e est en cours (arrive dans un lot lent)
const ids = Array.from({ length: 20 }, (_, i) => 201 + i);
const brief = (id) => {
  const i = id - 201;
  const cours = id === 215;
  return {
    id,
    nom: cours ? "Tournoi EN COURS" : "Tournoi " + id,
    debut: cours ? day(-1) : day(-40 - i),
    fin: cours ? day(1) : day(-38 - i),
    club: "Club X (3)",
    club_id: "3",
    categories: ["MD 500"],
  };
};
const noLevel = (p) => ({ ...p, joueurs: p.joueurs.map((j) => ({ ...j, valeur: null })) });
const tour301 = {
  ...F.tournaments[101],
  categorie: { id: 111, nom: "MD 500" },
  paire: noLevel(F.tournaments[101].paire),
  tableau_info: undefined,
};
const apiLog = [];
const SLOW = 2500;
const json = (r, j) => r.fulfill({ status: 200, json: j, headers: { "access-control-allow-origin": "*" } });
const later = (ms, fn) => new Promise((ok) => setTimeout(() => ok(fn()), ms));

const browser = await chromium.launch();
const fail = [];
const check = (c, m) => c || fail.push(m);

async function run() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); // taille téléphone
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin === BASE) return r.continue();
    if (u.hostname !== "zwap-api.emvg.workers.dev") return r.abort();
    apiLog.push(u.pathname + u.search);
    switch (u.pathname) {
      case "/api/search":
        return json(r, { joueurs: F.searchResults });
      case "/api/player":
        return json(r, F.players[u.searchParams.get("id")] || {});
      case "/api/players":
        return json(r, {
          joueurs: Object.fromEntries(
            u.searchParams
              .get("ids")
              .split(",")
              .map((i) => {
                const f = { ...(F.players[i] || { nom: "X", id: i, valeur_double: 777, points: null }) };
                if (u.searchParams.get("lite") === "1") delete f.points; // comme le Worker : fiche sans les points
                return [i, f];
              })
          ),
        });
      case "/api/player-tournaments":
        return json(r, { tournois: ids.map((id) => ({ id })) });
      case "/api/tournaments-brief": {
        const list = u.searchParams.get("ids").split(",").map(Number);
        const body = { tournois: list.map(brief) };
        return list.includes(201) ? json(r, body) : json(r, await later(SLOW, () => body));
      }
      case "/api/tournament":
        return json(r, tour301);
      case "/api/player-matches":
        return json(r, F.matchsFix);
      default:
        return json(r, {});
    }
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(BASE + "/");
  await p.click("#t0").catch(() => {});
  await p.fill("#tpl", "clev");
  await p.waitForSelector(".sug button", { timeout: 5000 });
  await p.click(".sug button");
  await p.click('#ptabs [data-t="tournois"]'); // la page du joueur s'ouvre sur l'Aperçu : on passe à la liste
  return { p, ctx, errors };
}

// 1a. la personne ne touche à rien : la liste apparaît tôt, puis passe d'elle-même sur « en cours »
{
  const { p, ctx, errors } = await run();
  await p
    .waitForSelector("#tcards button", { timeout: 2000 })
    .catch(() => fail.push("recherche : la liste n'apparaît pas après le premier lot"));
  const early = await p.evaluate(() => ({
    cards: document.querySelectorAll("#tcards button").length,
    note: /Je charge les autres tournois/.test(document.body.textContent),
    pressed: [...document.querySelectorAll("#tchips button")]
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map((b) => b.dataset.f),
  }));
  check(
    early.cards > 0 && early.cards <= 8,
    "recherche : après le 1er lot, 1 à 8 cartes attendues, obtenu " + early.cards
  );
  check(early.note, "recherche : la mention « Je charge les autres tournois » manque");
  check(
    early.pressed.join() === "passe",
    "recherche : filtre initial attendu « passe », obtenu " + early.pressed.join()
  );
  await p.waitForTimeout(SLOW * 3 + 1500);
  const end = await p.evaluate(() => ({
    note: /Je charge les autres tournois/.test(document.body.textContent),
    pressed: [...document.querySelectorAll("#tchips button")]
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map((b) => b.dataset.f),
    text: document.querySelector("#tcards").textContent,
  }));
  check(!end.note, "recherche : la mention de chargement reste affichée à la fin");
  check(
    end.pressed.join() === "cours",
    "recherche : à la fin, le filtre devrait passer sur « en cours », obtenu " + end.pressed.join()
  );
  check(/EN COURS/.test(end.text), "recherche : le tournoi en cours manque à la fin");
  if (errors.length) fail.push("recherche : erreurs de page " + errors.join(" | "));
  await ctx.close();
}

// 1b. la personne choisit un filtre pendant le chargement : il est conservé à la fin
{
  const { p, ctx } = await run();
  await p.waitForSelector("#tcards button", { timeout: 2000 }).catch(() => {});
  await p.click('#tchips button[data-f="passe"]').catch(() => {});
  await p.waitForTimeout(SLOW * 3 + 1500);
  const pressed = await p.evaluate(() =>
    [...document.querySelectorAll("#tchips button")]
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map((b) => b.dataset.f)
  );
  check(
    pressed.join() === "passe",
    "recherche : le filtre choisi pendant le chargement doit rester, obtenu " + pressed.join()
  );
  await ctx.close();
}

// 2. ouverture d'un tournoi : paire et matchs tout de suite, niveaux ensuite
{
  const { p, ctx, errors } = await run();
  await p.waitForTimeout(SLOW * 3 + 1500);
  await p
    .route("**/api/players**", async (r) => {
      await new Promise((ok) => setTimeout(ok, 2000));
      r.fallback().catch(() => {});
    })
    .catch(() => {});
  await p.click("#tcards button");
  await p
    .waitForSelector("#tres .duo", { timeout: 1500 })
    .catch(() => fail.push("tournoi : la paire n'apparaît pas tout de suite"));
  const first = await p.evaluate(() => document.querySelectorAll("#tres .duo b").length);
  check(first === 0, "tournoi : les niveaux ne devraient pas encore être là, obtenu " + first);
  await p
    .waitForFunction(() => document.querySelectorAll("#tres .duo b").length === 2, null, { timeout: 8000 })
    .catch(() => fail.push("tournoi : les niveaux n'arrivent jamais"));
  check(
    apiLog.some((x) => x.startsWith("/api/players?") && x.endsWith("&lite=1")),
    "tournoi : les niveaux doivent être demandés sans les points (lite=1)"
  );
  check(
    apiLog.some((x) => x.startsWith("/api/tournament?") && !x.includes("cat=")),
    "tournoi : 1re ouverture sans catégorie indiquée"
  );
  // 2e ouverture : la catégorie trouvée la 1re fois est indiquée au Worker
  apiLog.length = 0;
  await p.click("#tback");
  await p.waitForTimeout(500);
  await p.click("#tcards button");
  await p.waitForSelector("#tres .duo", { timeout: 3000 }).catch(() => fail.push("tournoi : 2e ouverture impossible"));
  check(
    apiLog.some((x) => x.startsWith("/api/tournament?") && x.includes("&cat=111")),
    "tournoi : 2e ouverture, la catégorie 111 doit être indiquée (" + apiLog.join(", ") + ")"
  );
  // une fiche ouverte depuis le tournoi est lue en entier (avec les points), pas reprise de la version « lite »
  apiLog.length = 0;
  await p.click("#tres .duo .pl2 >> nth=1"); // le partenaire (sa fiche « lite » a été lue pour son niveau)
  await p.waitForTimeout(1500);
  check(
    apiLog.some((x) => x.startsWith("/api/player?")),
    "fiche : la fiche complète doit être demandée (" + apiLog.join(", ") + ")"
  );
  if (errors.length) fail.push("tournoi : erreurs de page " + errors.join(" | "));
  await ctx.close();
}

await browser.close();
server.close();
if (fail.length) {
  console.error("Affichage progressif : ÉCHEC\n - " + fail.join("\n - "));
  process.exit(1);
}
console.log(
  "affichage progressif OK : liste des tournois dès le 1er lot, filtre respecté, tournoi affiché avant les niveaux."
);
