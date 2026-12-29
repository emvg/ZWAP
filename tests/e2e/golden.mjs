// Parcours de l'appli dans un vrai navigateur (Playwright), avec une API simulée et une horloge figée.
// Après chaque étape, on enregistre une « photo » : DOM, stockage local, historique, thème, focus, défilement.
// Utilisé par run.mjs (qui compare ces photos à baseline.json). Utilisation directe :
//   node golden.mjs <dossier-du-site> <fichier-sortie.json> [page=index.html]   (variables : ONLY=a,b  SHOTS=dossier)
import { createRequire } from "module";
import http from "http";
import fs from "fs";
import path from "path";
import * as F from "./fixtures.mjs";
import { makeRadioFixture } from "./radio-fixture.mjs";
const { chromium, devices } = createRequire(import.meta.url)(process.env.PW_PATH || "playwright");

const [root, outFile, pageName = "index.html"] = process.argv.slice(2);
const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/") u = "/" + pageName;
  const f = path.join(root, u);
  if (!f.startsWith(path.resolve(root)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    r.statusCode = 404;
    return r.end("nf");
  }
  r.setHeader("content-type", MIME[path.extname(f)] || "application/octet-stream");
  r.setHeader("cache-control", "no-store");
  r.end(fs.readFileSync(f));
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const BASE = "http://127.0.0.1:" + srv.address().port;

const RADIO = process.env.RADIO_DIR || makeRadioFixture();
const log = { requests: [], errors: [] };
const json = (r, j, status = 200) => r.fulfill({ status, json: j, headers: { "access-control-allow-origin": "*" } });

async function mockNetwork(ctx, variant) {
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin === BASE) {
      if (variant === "maj" && r.request().resourceType() === "fetch" && /^\/(index\.html)?$/.test(u.pathname)) {
        const body = fs
          .readFileSync(path.join(root, pageName), "utf8")
          .replace(/(ZBUILD="|zwap-build" content=")\d{8}-\d{4}/g, "$129991231-2359");
        return r.fulfill({ status: 200, contentType: "text/html", body });
      }
      return r.continue();
    }
    if (u.hostname === "zwap-api.emvg.workers.dev") {
      log.requests.push(u.pathname + u.search);
      if (u.pathname.startsWith("/radio/")) {
        const f = decodeURIComponent(u.pathname.slice(7));
        const fp = path.join(RADIO, f);
        if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: "nf" });
        return r.fulfill({
          body: fs.readFileSync(fp),
          contentType: f.endsWith(".json") ? "application/json" : "audio/mpeg",
          headers: { "access-control-allow-origin": "*" },
        });
      }
      const id = u.searchParams.get("id");
      switch (u.pathname) {
        case "/api/search":
          return json(r, { joueurs: F.searchResults });
        case "/api/player":
          return F.players[id] ? json(r, F.players[id]) : json(r, { error: "Joueur introuvable" }, 404);
        case "/api/players":
          return json(r, {
            joueurs: Object.fromEntries(
              u.searchParams
                .get("ids")
                .split(",")
                .map((i) => [i, F.players[i] || null])
            ),
          });
        case "/api/player-tournaments":
          return json(r, { tournois: F.listIds.slice(0, 6).map((i) => ({ id: i })) });
        case "/api/player-matches":
          return variant === "nomatch" ? json(r, { v: [], d: [] }) : json(r, F.matchsFix);
        case "/api/tournaments":
          return json(r, { tournois: F.listIds.map((i) => ({ id: i })) });
        case "/api/tournaments-brief":
          return json(r, {
            tournois: u.searchParams
              .get("ids")
              .split(",")
              .map(Number)
              .map((i) => (F.infos[i] ? { id: i, ...F.infos[i] } : { id: i, nom: null })),
          });
        case "/api/tournament": {
          const t = F.tournaments[u.searchParams.get("id")];
          return t ? json(r, t) : json(r, { error: "Tournoi inconnu" }, 404);
        }
        case "/api/clubs":
          return json(r, {
            clubs: decodeURIComponent(u.searchParams.get("ids"))
              .split(",")
              .map((s) => s.split("~")[0])
              .map((c) => ({ id: c, cp: F.clubs[c] || null })),
          });
        default:
          return json(r, {});
      }
    }
    if (u.hostname === "api.zippopotam.us") {
      const cp = u.pathname.split("/").pop();
      return json(r, { places: [{ latitude: "50.7" + (cp % 10), longitude: "4." + (cp % 7) }] });
    }
    if (u.hostname.includes("nominatim")) return json(r, []);
    return r.abort();
  });
}

const INIT = `
 (()=>{let s=12345;Math.random=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296};
  window.__clip="";
  try{Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.__clip=t},readText:async()=>window.__clip},configurable:true})}catch(e){}
  window.open=()=>null;
 })();`;

async function snap(p) {
  return p.evaluate(() => {
    const c = document.body.cloneNode(true);
    c.querySelectorAll("script,style").forEach((e) => e.remove());
    const ls = {};
    Object.keys(localStorage)
      .sort()
      .forEach((k) => (ls[k] = localStorage.getItem(k)));
    const act = document.activeElement;
    return {
      html: c.innerHTML.replace(/\s+/g, " ").replace(/class="rl on"/g, 'class="rl"'),
      ls,
      hist: history.state,
      hash: location.hash,
      theme: document.documentElement.dataset.theme || "",
      active: act ? act.id || act.tagName : "",
      scroll: Math.round(window.scrollY),
    };
  });
}

async function scenario(browser, name, ctxOpts, body, { variant, pre } = {}) {
  const ctx = await browser.newContext({ ...ctxOpts, serviceWorkers: "block" });
  await ctx.clock.setFixedTime(F.NOW);
  await ctx.addInitScript(INIT);
  if (pre) await ctx.addInitScript(pre);
  await mockNetwork(ctx, variant);
  const p = await ctx.newPage();
  const steps = [];
  p.on("pageerror", (e) => log.errors.push(name + " PAGEERROR " + e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text()))
      log.errors.push(name + " CONSOLE " + m.text());
  });
  const step = async (label, fn) => {
    let err = null;
    try {
      await fn();
    } catch (e) {
      err = String(e.message).split("\n")[0];
    }
    await p.waitForTimeout(250);
    steps.push({ label, err, ...(await snap(p).catch((e) => ({ snapErr: String(e) }))) });
    if (process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      await p
        .screenshot({
          path: path.join(process.env.SHOTS, `${name}-${String(steps.length - 1).padStart(3, "0")}.png`),
          fullPage: true,
          animations: "disabled",
          caret: "hide",
        })
        .catch(() => {});
    }
  };
  await p.goto(BASE + "/");
  await p.waitForTimeout(600);
  await step("chargement", async () => {});
  try {
    await body(p, step);
  } catch (e) {
    steps.push({ label: "FATAL", err: String(e.message) });
  }
  await ctx.close();
  return steps;
}

const click = (p, sel, o) => p.click(sel, { timeout: 2500, ...o });
// « ← Tournois » : sur PC ce bouton est masqué (la liste reste à gauche) ; on fait alors « retour » du navigateur.
async function backToList(p) {
  if (await p.isVisible("#tback")) return click(p, "#tback");
  await p.goBack();
  await p.waitForTimeout(300);
}
const pixel = devices["Pixel 7"],
  iphone = { ...devices["iPhone 13"], colorScheme: "dark" },
  pc = { viewport: { width: 1280, height: 800 } };

// --- parcours -------------------------------------------------------------------------------
const S = {};
S.calcul = async (p, step) => {
  await step("onglet calcul", () => click(p, "#t1"));
  for (const [i, sel] of [
    ["moi+", "#me button:nth-of-type(2)"],
    ["adv+", "#opp button:nth-of-type(2)"],
  ])
    await step(i, () => click(p, sel));
  const btns = await p.$$eval("#me button, #opp button", (b) => b.length);
  for (let i = 0; i < Math.min(btns, 8); i++)
    await step("bouton " + i, async () => {
      const b = (await p.$$("#me button, #opp button"))[i];
      await b.click({ timeout: 3000 });
    });
  await step("formule ouverte", () => click(p, "#v1 details summary"));
  const inputs = await p.$$("#cfg input");
  for (let i = 0; i < inputs.length; i++)
    await step("cfg " + i, async () => {
      await inputs[i].fill("77");
      await inputs[i].dispatchEvent("input");
      await inputs[i].dispatchEvent("change");
    });
  await step("onglet calcul rechargé", async () => {
    await p.reload();
    await p.waitForTimeout(300);
    await click(p, "#t1");
  });
};
S.joueur = async (p, step) => {
  await step("saisie", async () => {
    await p.fill("#tpl", "clev");
    await p.waitForTimeout(800);
  });
  await step("choix joueur", async () => {
    await click(p, ".sug button");
    await p.waitForTimeout(1200);
  });
  for (const f of ["venir", "passe", "cours"])
    await step("filtre " + f, async () => {
      await click(p, `#tchips [data-f=${f}]`);
    });
  for (const f of ["cours", "venir", "passe"]) {
    await step("filtre " + f + " (liste)", () => click(p, `#tchips [data-f=${f}]`));
    const n = await p.$$eval("#tcards .tcard", (x) => x.length).catch(() => 0);
    for (let i = 0; i < n; i++) {
      await step(`${f}: ouvre carte ${i}`, async () => {
        await p.click(`#tcards .tcard >> nth=${i}`, { timeout: 3000 });
        await p.waitForTimeout(900);
      });
      if (await p.$("#tres .chp.pool")) {
        await step(`${f}: carte ${i} - poules`, () => click(p, "#tres .chp.pool"));
        await step(`${f}: carte ${i} - autre poule`, () => click(p, "#sheetbox .zpp >> nth=0"));
        await step(`${f}: carte ${i} - poules: joueur`, async () => {
          await click(p, "#sheetbox .zpl .tapn >> nth=0");
          await p.waitForTimeout(700);
        });
        await step(`${f}: carte ${i} - poules: retour à la liste`, async () => {
          await p.keyboard.press("Escape");
          await p.waitForTimeout(700);
        });
        await step(`${f}: carte ${i} - poules: joueur puis retour navigateur`, async () => {
          await click(p, "#sheetbox .zpl .tapn >> nth=0");
          await p.waitForTimeout(700);
          await p.goBack();
          await p.waitForTimeout(700);
        });
        await step(`${f}: carte ${i} - poules - Échap`, () => p.keyboard.press("Escape"));
      }
      await step(`${f}: carte ${i} - boutons internes`, async () => {
        const tg = await p.$$("#tres .tg");
        for (const t of tg) await t.click({ timeout: 1500 }).catch(() => {});
        const opp = await p.$$("#tres .rk, #tres .opp, #tres .mm");
        if (opp.length) {
          await opp[Math.min(1, opp.length - 1)].click({ timeout: 1500 }).catch(() => {});
          await p.waitForTimeout(300);
          await p.keyboard.press("Escape"); // un nom de joueur touché au passage ouvre sa fiche : on la referme
        }
      });
      // Les noms de joueurs (adversaires, partenaire, arbre) ouvrent la fiche joueur ; Échap la referme.
      for (const [label, sel] of [
        ["fiche adversaire", "#tres .pn2.tapn"],
        ["fiche partenaire", "#tres .duo .tapn"],
        ["fiche arbre", "#tres .tree .tapn"],
      ]) {
        await step(`${f}: carte ${i} - ${label}`, async () => {
          const tap = await p.$(sel);
          if (tap) {
            await tap.click({ timeout: 1500 }).catch(() => {});
            await p.waitForTimeout(500);
          }
        });
        if (label === "fiche adversaire")
          await step(`${f}: carte ${i} - ${label} - fiche complète`, async () => {
            if (await p.$("#sheet:not([hidden]) .sxi")) {
              await click(p, "#sheet:not([hidden]) .sxi >> nth=0");
              await p.waitForTimeout(300);
            }
          });
        if (label === "fiche adversaire")
          await step(`${f}: carte ${i} - ${label} - réduire`, async () => {
            if (await p.$("#sheet:not([hidden]) .sxi")) {
              await click(p, "#sheet:not([hidden]) .sxi >> nth=0");
              await p.waitForTimeout(200);
            }
          });
        await step(`${f}: carte ${i} - ${label} - Échap`, () => p.keyboard.press("Escape"));
      }
      await step(`${f}: retour ${i}`, () => backToList(p));
    }
  }
  await step("stats ouvre", () => click(p, "#pstbtn"));
  await step("onglet Points", () => click(p, "#sheetbox .ztb button >> nth=1"));
  if (await p.$("#sheetbox .zfold")) await step("évolution: afficher", () => click(p, "#sheetbox .zfold"));
  const bars = await p.$$eval("#sheetbox .zch g", (g) => g.length).catch(() => 0);
  for (const i of [0, 3, 3, 2, 5])
    if (bars) await step("barre " + i, () => click(p, `#sheetbox .zch g >> nth=${i % bars}`));
  await step("onglet Tournois", () => click(p, "#sheetbox .ztb button >> nth=0"));
  await step("matchs: voir les matchs", async () => {
    await click(p, "#sheetbox .zmm");
    await p.waitForTimeout(300);
  });
  await step("matchs: défaites", () => click(p, "#sheetbox .zmc button[data-f=d]"));
  await step("matchs: victoires", () => click(p, "#sheetbox .zmc button[data-f=v]"));
  await step("matchs: tous", () => click(p, "#sheetbox .zmc button[data-f=all]"));
  await step("matchs: groupe 0", () => click(p, "#sheetbox .zgh >> nth=0"));
  await step("matchs: groupe 1", () => click(p, "#sheetbox .zgh >> nth=1"));
  await step("matchs: masquer", () => click(p, "#sheetbox .zmm"));
  await step("stats retour navigateur", async () => {
    await p.goBack();
  });
  await step("stats rouvre + croix", async () => {
    await click(p, "#pstbtn");
    await p.waitForTimeout(200);
    await click(p, "#sheet .sx, #sheetbox .sx");
  });
  await step("stats rouvre + fond", async () => {
    await click(p, "#pstbtn");
    await p.waitForTimeout(200);
    await p.mouse.click(5, 5);
  });
  // « Chercher ce joueur » : depuis la fiche d'un autre joueur d'une poule, on arrive sur la liste des tournois de ce joueur
  await step("chercher: filtre en cours", () => click(p, "#tchips [data-f=cours]"));
  await step("chercher: ouvre un tournoi", async () => {
    await p.click("#tcards .tcard >> nth=0", { timeout: 3000 });
    await p.waitForTimeout(900);
  });
  await step("chercher: fiche d'un autre joueur", async () => {
    await p.waitForTimeout(1500);
    if (await p.$("#tres .mc .tapn")) {
      await click(p, "#tres .mc .tapn >> nth=0");
      await p.waitForTimeout(500);
    }
  });
  await step("chercher: bouton", async () => {
    if (await p.$("#sheet:not([hidden]) .sxi >> nth=1")) {
      await click(p, "#sheet:not([hidden]) .sxi >> nth=1");
      await p.waitForTimeout(1200);
    }
  });
  // « retour » après « Chercher ce joueur » : on retrouve le tournoi et le joueur d'avant (pas la page d'accueil)
  await step("chercher: retour navigateur", async () => {
    await p.goBack();
    await p.waitForTimeout(1500);
    const ok = await p.evaluate(
      () => !document.getElementById("tbar").hidden && /CLEVEN/i.test(document.getElementById("tpl").value)
    );
    if (!ok) throw new Error("retour : le tournoi du joueur de départ n'est pas revenu");
  });
  await step("chercher: retour à la liste", () => backToList(p));
  await step("favori +", () => click(p, "#mebtn"));
  await step("logo accueil", () => p.evaluate(() => document.querySelector("header h1").click()));
  await step("cartes favoris", async () => {});
  await step("clic favori", () => click(p, "#pfavs .fm"));
  await step("favori -", () => click(p, "#mebtn"));
  await step("recherche id", async () => {
    await p.evaluate(() => document.querySelector("header h1").click());
    await p.fill("#tpl", "warn");
    await p.waitForTimeout(800);
  });
  await step("choix 2e", async () => {
    await click(p, ".sug button >> nth=-1");
    await p.waitForTimeout(1000);
  });
  await step("recherche vide", async () => {
    await p.evaluate(() => document.querySelector("header h1").click());
    await p.fill("#tpl", "zzz");
    await p.waitForTimeout(800);
  });
  await step("retour navigateur", async () => {
    await p.goBack();
  });
};
S.joueurSansMatch = async (p, step) => {
  await step("recherche", async () => {
    await p.fill("#tpl", "clev");
    await p.waitForTimeout(700);
    await click(p, ".sug button");
    await p.waitForTimeout(900);
  });
  await step("stats", () => click(p, "#pstbtn"));
};
S.tournois = async (p, step) => {
  await step("onglet tournois", async () => {
    await click(p, "#t3");
    await p.waitForTimeout(1500);
  });
  for (const q of ["7", "30", "venir"]) await step("période " + q, () => click(p, `#qchips [data-q="${q}"]`));
  const lv = await p.$$eval("#qlv button", (b) => b.length);
  for (let i = 0; i < Math.min(lv, 4); i++) await step("niveau " + i, () => click(p, `#qlv button >> nth=${i}`));
  // favoris (étoile) et partage ; le message de confirmation est retiré à la main pour que les étapes restent identiques d'un lancement à l'autre
  const dropToast = () => p.evaluate(() => document.getElementById("zcal-toast")?.remove());
  await step("favori : sauvegarder", async () => {
    await click(p, "#qres .tstar >> nth=0");
    await dropToast();
  });
  await step("favori : liste Favoris", () => click(p, '#qchips [data-q="fav"]'));
  await step("favori : partager", async () => {
    await p.evaluate(() => {
      navigator.share = async (d) => {
        window.__shared = d;
      };
    });
    await click(p, "#qres .tshare >> nth=0");
    const t = await p.evaluate(() => (window.__shared || {}).text || "");
    if (!/TournamentDetail\/\d+/.test(t)) throw new Error("texte de partage sans lien : " + t);
  });
  await step("favori : retirer", async () => {
    await click(p, "#qres .tstar >> nth=0");
    await dropToast();
  });
  await step("favori : liste vide", () => p.waitForTimeout(200));
  await step("retour à venir", () => click(p, '#qchips [data-q="venir"]'));
  await step("recherche avancée", () => click(p, "#qadv summary"));
  await step("nom", async () => {
    await p.fill("#qn", "open");
    await p.waitForTimeout(500);
  });
  await step("cp", async () => {
    await p.fill("#qcp", "1380");
    await p.waitForTimeout(1500);
  });
  await step("km", async () => {
    await p.fill("#qkm", "30").catch(() => {});
    await p.waitForTimeout(800);
  });
  await step("liste visible", async () => {
    await p.waitForTimeout(300);
  });
  await step("onglet joueur", () => click(p, "#t2"));
};
S.reglages = async (p, step) => {
  await step("ouvre réglages", () => click(p, "#gear"));
  for (const sel of ["#setbox .seg button >> nth=1", "#setbox .seg button >> nth=0"])
    await step("thème " + sel, () => click(p, sel));
  const sw = await p.$$("#setbox .sw");
  for (let i = 0; i < sw.length; i++)
    await step("switch " + i, async () => {
      await (await p.$$("#setbox .sw"))[i].click();
    });
  await step("volume", async () => {
    const r = await p.$("#setbox input[type=range]");
    if (r) {
      await r.fill("30");
      await r.dispatchEvent("input");
    }
  });
  await step("copier code", () => click(p, "#setbox button:has-text('Copier')"));
  await step("restaurer invalide", async () => {
    await p.fill("#setbox input[type=text], #setbox input:not([type])", "nimportequoi");
    await click(p, "#setbox button:has-text('Restaurer')");
  });
  const code = await p.evaluate(() => window.__clip);
  await step("restaurer valide", async () => {
    await p.fill("#setbox input[type=text], #setbox input:not([type])", code || "");
    await click(p, "#setbox button:has-text('Restaurer')");
    await p.waitForTimeout(600);
  });
  await step("vider cache", async () => {
    if (!(await p.$("#set:not([hidden])"))) await click(p, "#gear");
    await click(p, "#setbox button:has-text('Vider')");
  });
  await step("lien fédération", async () => {});
  await step("ferme croix", async () => {
    if (!(await p.$("#set:not([hidden])"))) await click(p, "#gear");
    await click(p, "#setbox .sx");
  });
  await step("réouvre + retour navigateur", async () => {
    await click(p, "#gear");
    await p.goBack();
  });
  await step("réouvre + Échap", async () => {
    await click(p, "#gear");
    await p.keyboard.press("Escape");
  });
};
S.radio = async (p, step) => {
  await step("lecture", async () => {
    await click(p, "#radio .rb");
    await p.waitForTimeout(800);
  });
  await step("pause", async () => {
    await click(p, "#radio .rb");
    await p.waitForTimeout(500);
  });
  await step("double tape", async () => {
    await p.dblclick("#radio .rb");
    await p.waitForTimeout(800);
  });
  await step("panneau", async () => {
    await p.evaluate(() => document.querySelector("#radio").click());
  });
};
S.installAndroid = async (p, step) => {
  await step("beforeinstallprompt", async () => {
    await p.evaluate(() => {
      const e = new Event("beforeinstallprompt");
      e.prompt = async () => {};
      e.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(e);
    });
    await p.waitForTimeout(500);
  });
  await step("clic installer", async () => {
    await click(p, "#instbtn").catch(() => {});
  });
  await step("appinstalled", async () => {
    await p.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  });
};
S.installIphone = async (p, step) => {
  await step("clic installer (iOS)", async () => {
    await click(p, "#instbtn");
  });
  await step("aide", async () => {});
};
S.themeSauve = async (p, step) => {
  await step("thème sombre sauvegardé", async () => {});
};
S.majDispo = async (p, step) => {
  await p.waitForTimeout(4600);
  await step("bannière", async () => {});
  await step("clic fermer", async () => {
    await click(p, "#upd .x");
  });
};

const runs = [
  ["calcul-pixel", pixel, S.calcul],
  ["calcul-pc", pc, S.calcul],
  ["joueur-pixel", pixel, S.joueur],
  ["joueur-pc", pc, S.joueur],
  ["joueur-iphone-sombre", iphone, S.joueur],
  ["joueur-sans-match", pixel, S.joueurSansMatch, { variant: "nomatch" }],
  ["tournois-pixel", pixel, S.tournois],
  ["tournois-pc", pc, S.tournois],
  ["reglages-pixel", pixel, S.reglages],
  ["reglages-iphone", iphone, S.reglages],
  ["radio-pixel", pixel, S.radio],
  ["install-android", pixel, S.installAndroid],
  ["install-iphone", { ...iphone, userAgent: devices["iPhone 13"].userAgent }, S.installIphone],
  [
    "theme-sombre-sauve",
    { ...pixel },
    S.themeSauve,
    { pre: `try{localStorage.setItem("zwap_theme","dark")}catch(e){}` },
  ],
  ["maj-dispo", pixel, S.majDispo, { variant: "maj" }],
  ["petit-320", { viewport: { width: 320, height: 568 }, hasTouch: true }, S.joueur],
];
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const result = {};
for (const [name, opts, fn, extra] of runs) {
  if (only && !only.includes(name)) continue;
  result[name] = await scenario(browser, name, opts, fn, extra || {});
}
await browser.close();
srv.close();
result.__log = { requests: [...new Set(log.requests)].sort(), errors: [...new Set(log.errors)].sort() };
fs.writeFileSync(outFile, JSON.stringify(result, null, 1));
const nsteps = Object.values(result)
  .filter(Array.isArray)
  .reduce((a, s) => a + s.length, 0);
const nerr = Object.values(result)
  .filter(Array.isArray)
  .reduce((a, s) => a + s.filter((x) => x.err).length, 0);
console.log(`ok : ${nsteps} étapes, ${nerr} étapes en erreur, ${result.__log.errors.length} erreurs de page`);
