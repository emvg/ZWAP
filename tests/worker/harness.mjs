// Banc d'essai du Worker : le site de la fédération est SIMULÉ (pages HTML de synthèse), puis toutes les routes
// et les fonctions de lecture (parseurs) sont appelées. Le résultat est comparé à baseline.json.
// baseline.json a été produit avec le Worker d'origine (fichier unique) : il prouve que la restructuration ne change rien.
import fs from "fs";
import { pathToFileURL } from "url";

export async function run(entry) {
  const calls = [];
  let currentRoute = "";

  // ---- faux site fédéral -----------------------------------------------------------------------
  const playerPage = (
    id
  ) => `<html><body><div class="title"><h1>Fiche</h1></div><h2>CLEVEN Hamilton (${id})</h2><i data-icon="mars"></i>
<dl><dt>Club</dt><dd><a target="__blank" href="/Clubs/Detail/1915-Tero%20Padel%20Waterloo">Tero Padel Waterloo (1915)</a></dd></dl>
<div>Valeur double 500 Valeur simple 300</div><div class="season-wrapper">Saison 2027 Doubles 14 4</div>
<p>Première affiliation 19/01/2024 Actif depuis le 19/01/2024</p>
<a href="/Competitions/TournamentDraw?idTournoi=101">Open Knockout</a>
<a data-url="/x?idTournoi=102">Tournoi à poules</a><a href="/Competitions/TournamentDraw?idTournoi=101">doublon</a>
<a href="/Competitions/TournamentDraw?idTournoi=103"></a></body></html>`;
  const rankingPage = `<div>MD : 3 325 pts #36 Tournois : 2745 pts Tero Padel Waterloo 06/12/2026 MD 700 Finaliste 630 pts ROCH4PADEL CLUB 05/12/2026 MD 700 Vainqueur 900 pts High 5 Padel &amp; Co 04/10/2026 MD 500 1/2 Finaliste 405 pts
Interclubs : 580 pts Tero A vs Mokko B 11/04/2026 Open 500 1 2 125 pts Tero A vs Zed 20/09/2026 Open 500 2 1 90 pts</div>`;
  const vdPage = `<div>Toutes les compétitions Tournois Interclubs Période courante - depuis le 22/06/2026 Victoires
Tournoi ROCH4PADEL CLUB le 05/12/2026 MD700 Masters Avec DELVAUX Jordan (P1000) 1500 pts Contre MYLONAS Adonis (P700) / CLAERHOUDT Maxime (P700) 1400 pts 6/4-6/0 Voir tableau
Tournoi High 5 Padel le 04/10/2026 MD500 Avec CASTERMANS Cyril (P500) 1000 pts Contre Edelsztein Ariel (P500) / Motté Alec (P400) 900 pts 0/0 WO Exc. Voir tableau
Interclubs Tero vs Mokko le 11/04/2026 Open 500 Avec X Y (P500) 1000 pts Contre A B (P500) / C D (P400) 900 pts 6/3-6/3 Voir tableau
Défaites Tournoi LA CASA le 02/12/2026 MD700 Avec X Y (P1000) 1500 pts Contre NEEF DE SAINVAL Quentin (P700) / AKSOYEK Tom (P500) 1200 pts 3/6-6/3 Voir tableau</div>`;
  const listPage = (n) => `<html><body><ul>
<li><a href="/Competitions/TournamentDetail/10${n}">Open ${n}</a> Du 01/12/2026 au 03/12/2026</li>
<li><a href="/Competitions/TournamentDetail/20${n}">Voir</a> 05/01/2027 - 06/01/2027</li>
<tr><td>Padel Cup</td><td><a href="/Competitions/TournamentDraw?idTournoi=30${n}">3${n}</a></td><td>10/02/2027 au 11/02/2027</td></tr>
</ul>${n === 1 ? '<a href="/Competitions/Tournaments?page=2">2</a><a href="#">x</a><a href="javascript:void(0)">y</a><a href="/Competitions/Tournaments?page=1">1</a>' : ""}</body></html>`;
  const homePage = `<html><body><h3><a href="/Competitions/TournamentDetail/101">OPEN DE LA CASA</a></h3><h3><a href="/Competitions/TournamentDetail/102">Voir</a></h3></body></html>`;
  const header = (id) =>
    ({
      101: `101 [3 - PADEL LIMELETTE] - Du 01/11/2026 au 03/11/2026 - OPEN KNOCKOUT`,
      102: `102 [1915 - Tero Padel Waterloo] - Du 10/12/2026 au 14/12/2026 - TOURNOI À POULES`,
      103: `103 [Roch4Padel] - Du 20/12/2026 au 21/12/2026`,
      104: `Titre sans id`,
    })[id];
  const drawPage = (id) => {
    const h = header(Number(id));
    if (id === "999") return "<html><body>rien</body></html>";
    if (id === "500") throw Object.assign(new Error("net"), {});
    return `<html><body><h1>${h || ""}</h1><select id="drawCategory">
 <option value="111|SA,SB,Series">MD P500 Messieurs</option><option value="112|F,C01,Series">DD P300 Dames</option><option value="113|F,Classement">Mixte P700</option><option value="nopipe">ignore</option></select></body></html>`;
  };
  const ent = (n, nb, a, b, extra = {}) => ({
    name: n,
    id: a,
    nameB: nb,
    idB: b,
    PlayerDoubleValue1: "500",
    PlayerDoubleValue2: "700",
    urlPlayerDrawDetail: "/x?PlayerClubName=Club%20X",
    ...extra,
  });
  const serieContent = (code) => {
    const rows = (
      code === "SA"
        ? [
            ["CLEVEN Hamilton", 1113717, "DELVAUX Jordan", 2],
            ["MARTIN Paul", 11, "DUPONT Luc", 12],
            ["LEROY Marc", 13, "SIMON Tom", 14],
          ]
        : [
            ["PETIT Jean", 15, "MOREAU Eric", 16],
            ["ROUX Alain", 17, "FABRE Yves", 18],
          ]
    )
      .map(
        ([a, ia, b, ib], i) =>
          `<tr class="rgRow"><td>${i + 1}</td>${["3", "2", "1", "4", "2", "30", "20", "0"].map((v) => `<td>${v}</td>`).join("")}<td class="playerContainer"><a data-url="/p?PlayerAffiliationNumber=${ia}&PlayerAffiliationNumber2=${ib}&PlayerClubName=Club%20${i}">${a}</a><a data-url="/p?x=1">${b}</a></td></tr>`
      )
      .join("");
    const m = (x, y, s1, s2, w) => [
      ent(x[0], x[1], x[2], x[3], { score: s1, statusWin: w === 1 ? "V" : "", matchScheduled: "12/12/2026 10:00" }),
      ent(y[0], y[1], y[2], y[3], { score: s2, statusWin: w === 2 ? "V" : "" }),
    ];
    const draw =
      code === "SA"
        ? [
            m(
              ["CLEVEN Hamilton", "DELVAUX Jordan", "1113717", "2"],
              ["MARTIN Paul", "DUPONT Luc", "11", "12"],
              "6-3-6-4",
              "3-6",
              1
            ),
            m(
              ["LEROY Marc", "SIMON Tom", "13", "14"],
              ["CLEVEN Hamilton", "DELVAUX Jordan", "1113717", "2"],
              "",
              "",
              0
            ),
            m(["A", "B", "1", "2"], ["C", "D", "3", "4"], "6-0", "0-6", 1),
          ]
        : [];
    return `<html><body><table class="serieTable"><tbody>${rows}<tr class="rgRow"><td>x</td></tr></tbody></table><script>var drawData = ${JSON.stringify(draw)}; var html = "";</script></body></html>`;
  };
  const drawTypes = (cat) =>
    `<select id="drawType">${cat === "111" ? '<option value="SA">Poule A</option><option value="SB">Poule B</option><option value="F">Phase finale</option><option value="Series">Séries</option>' : cat === "112" ? '<option value="F">Phase finale</option><option value="C01">Consolante</option>' : '<option value="Classement">Classement</option>'}</select>`;
  const mkEntry = (a, b, ia, ib, sc, win, pos = 1) =>
    ent(a, b, ia, ib, { score: sc, statusWin: win ? "V" : "", drawPosition: pos });
  const knockout = (code) => {
    if (code === "C01") return { drawData: "not json", roundNames: "[]" };
    const rounds = [
      [
        [
          mkEntry("CLEVEN Hamilton", "DELVAUX Jordan", "1113717", "2", "6-4-6-3", true),
          mkEntry("MARTIN Paul", "DUPONT Luc", "11", "12", "4-3", false),
        ],
        [
          mkEntry("LEROY Marc", "SIMON Tom", "13", "14", "0", false),
          mkEntry("PETIT Jean", "MOREAU Eric", "15", "16", "6", true),
        ],
        [mkEntry("", "", "", "", "", false, 0), mkEntry("A", "B", "1", "2", "", false)],
        "bad",
      ],
      [
        [
          mkEntry("CLEVEN Hamilton", "DELVAUX Jordan", "1113717", "2", "7-6-6-3", true),
          mkEntry("PETIT Jean", "MOREAU Eric", "15", "16", "6-4", false),
        ],
      ],
      [[mkEntry("CLEVEN Hamilton", "DELVAUX Jordan", "1113717", "2", "", false), mkEntry("-", "-", "", "", "", false)]],
    ];
    return { drawData: JSON.stringify(rounds), roundNames: JSON.stringify(["1/4 FINALE", "1/2 FINALE", "VAINQUEUR"]) };
  };
  const detailPage = (id) =>
    id === "301"
      ? "boom"
      : `<html><body><div class="title"><h1>${id === "104" ? "Tournoi détail ${id}" : "OPEN DETAIL " + id}</h1><span>Du 01/12/2026 au 02/12/2026</span></div>
 <p>Code tournoi : ${id} Open détail ${id} Contact x</p><p>MD 500</p><p>DD300 </p><p>MX 700 Cat</p><a href="/Clubs/Detail/3-Padel">Club</a></body></html>`;
  const clubPage = (id) =>
    id === "3"
      ? `<dl><dt>Adresse </dt><dd>Rue du Padel 12<br>1380 Lasne</dd> Téléphone 02</dl>`
      : id === "7"
        ? `<div>x</div><ul><li>Adresse</li><li>Rue 5</li><li>1000 Bruxelles</li><li>Téléphone</li></ul>`
        : `<p>sans adresse</p>`;

  async function upstream(url, init = {}) {
    const u = new URL(typeof url === "string" ? url : url.href);
    const body = init.body ? String(init.body) : "";
    calls.push(
      `${currentRoute} :: ${init.method || "GET"} ${u.hostname}${u.pathname}${u.search}${body ? " " + body : ""}`
    );
    const text = (s, status = 200) => new Response(s, { status });
    const p = u.pathname;
    const form = Object.fromEntries(new URLSearchParams(body));
    if (u.hostname === "padel.tppwb.be") return text(homePage);
    if (p === "/Players/GetPlayersAutocomplete") {
      if (form.text === "bad") return text("<html>");
      if (form.text === "down") return text("err", 500);
      return text(
        JSON.stringify([
          { NumFed: 1113717, Nom: "CLEVEN", Prenom: "Hamilton" },
          { NumFed: 0, Nom: "X", Prenom: "Y" },
          ...Array.from({ length: 9 }, (_, i) => ({ NumFed: 200 + i, Nom: "N" + i, Prenom: "P" + i })),
        ])
      );
    }
    if (u.hostname === "app-padel.tppwb.be" && p.startsWith("/Players/Detail/")) {
      const id = p.split("/").pop();
      if (id === "7777777") return text("x", 500);
      return text(id === "1113717" ? "<dt>Points PWB</dt><dd>1&nbsp;035 au 22/12/2026</dd>" : "<p>rien</p>");
    }
    if (p.startsWith("/Players/Detail/")) {
      const id = p.split("/").pop();
      return id === "404404" ? text("nf", 404) : text(playerPage(id));
    }
    if (p === "/Players/Ranking")
      return u.searchParams.get("numFed") === "7777777"
        ? text("x", 500)
        : text(u.searchParams.get("numFed") === "6666666" ? "<p>rien</p>" : rankingPage);
    if (p === "/Players/VictoryDefeat")
      return text(u.searchParams.get("numFed") === "6666666" ? "<p>rien</p>" : vdPage);
    if (p === "/Competitions/Tournaments") return text(listPage(u.searchParams.get("page") === "2" ? 2 : 1));
    if (p === "/Competitions/TournamentDraw") {
      const id = u.searchParams.get("idTournoi");
      if (id === "500") return text("e", 500);
      return text(drawPage(id));
    }
    if (p === "/Competitions/GetDrawTypesDdl") return text(drawTypes(form.idCategory));
    if (p === "/Competitions/TournamentSerieContent")
      return form.drawType === "SB" ? text("e", 500) : text(serieContent(form.drawType));
    if (p === "/Competitions/GetTournamentDrawData")
      return text(form.drawType === "Series" ? "oops" : JSON.stringify(knockout(form.drawType)));
    if (p.startsWith("/Competitions/TournamentDetail/")) {
      const id = p.split("/").pop();
      return id === "301" ? text("e", 500) : text(detailPage(id));
    }
    if (p.startsWith("/Clubs/Detail/")) {
      const seg = decodeURIComponent(p.split("/").pop());
      const id = seg.split("-")[0];
      return text(clubPage(id));
    }
    return text("nf", 404);
  }
  globalThis.fetch = upstream;
  const store = new Map();
  globalThis.caches = {
    default: {
      match: async (k) => (store.has(k.url) ? store.get(k.url).clone() : undefined),
      put: async (k, v) => {
        store.set(k.url, v);
      },
    },
  };
  const ctx = { waitUntil: (p) => p };
  const KV = {
    get: async (k) =>
      k === "t.mp3"
        ? new Uint8Array(Array.from({ length: 100 }, (_, i) => i)).buffer
        : k === "tracks.json"
          ? new TextEncoder().encode('[{"f":"t.mp3"}]').buffer
          : null,
  };

  // Fonctions pures testées directement : celles que l'ancien fichier unique exportait.
  const PUBLIC =
    "collectTitles,default,detailCategories,detailHeading,detailTitle,extractMatches,extractTeams,findInMatches,knockoutRounds,matches,parseClubAddress,parseKnockout,parseMatches,parsePlayer,parsePlayerTournaments,parsePoolMatches,parseRanking,parseTournamentHeader,parseTournamentList,rankCategories,tidy".split(
      ","
    );
  const walk = (d) =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(d + "/" + e.name) : e.name.endsWith(".js") ? [d + "/" + e.name] : []));
  const mod = await import(pathToFileURL(entry).href);
  const merged = { default: mod.default };
  for (const f of PUBLIC.length ? walk(entry.replace(/\/[^/]+$/, "")) : []) {
    const m = await import(pathToFileURL(f).href);
    for (const k of PUBLIC) if (k !== "default" && k in m) merged[k] = m[k];
  }
  Object.assign(mod === merged ? {} : {}, {});
  const out = { routes: {}, fn: {}, exports: Object.keys(merged).sort() };

  // ---- routes ----------------------------------------------------------------------------------
  const routes = [
    "/api/search?q=cle",
    "/api/search?q=c",
    "/api/search?q=bad",
    "/api/search?q=down",
    "/api/search",
    "/api/player?id=1113717",
    "/api/player?id=1113717&debug=1",
    "/api/player?id=12",
    "/api/player?id=404404",
    "/api/player?id=7777777",
    "/api/player?id=6666666",
    "/api/player-matches?id=1113717",
    "/api/player-matches?id=1113717&debug=1",
    "/api/player-matches?id=6666666",
    "/api/player-matches?id=6666666&debug=1",
    "/api/player-matches?id=x",
    "/api/player-tournaments?id=1113717",
    "/api/player-tournaments?id=abc",
    "/api/tournaments",
    "/api/tournaments-brief?ids=101,102,103,104,999,500,301",
    "/api/tournaments-brief?ids=101&debug=1",
    "/api/tournaments-brief?ids=zz",
    "/api/tournaments-brief",
    "/api/clubs?ids=3~Padel%20Limelette,7~Roch,9,1915",
    "/api/clubs?ids=",
    "/api/club-debug?id=101",
    "/api/club-debug?id=zz",
    "/api/tournament-info?id=101",
    "/api/tournament-info?id=102&debug=1",
    "/api/tournament-info?id=104",
    "/api/tournament-info?id=x",
    "/api/tournament?id=101&player=1113717",
    "/api/tournament?id=101&player=CLEVEN%20hamilton",
    "/api/tournament?id=101&player=1113717&debug=1",
    "/api/tournament?id=101&player=PETIT",
    "/api/tournament?id=101&player=inconnu",
    "/api/tournament?id=999&player=1113717",
    "/api/tournament?id=500&player=1113717",
    "/api/tournament?id=101",
    "/api/tournament?id=zz&player=1",
    "/api/inconnue",
    "/",
  ];
  for (const r of routes) {
    currentRoute = r;
    store.clear();
    const res = await mod.default.fetch(new Request("https://w.example" + r), { RADIO: KV }, ctx);
    out.routes[r] = {
      status: res.status,
      headers: Object.fromEntries([...res.headers].sort()),
      body: await res.text(),
    };
  }
  // cache : 2e appel identique -> pas de nouvel appel amont
  currentRoute = "cache";
  {
    store.clear();
    const u = "https://w.example/api/player?id=1113717";
    const before = calls.length;
    await mod.default.fetch(new Request(u), {}, ctx);
    const mid = calls.length;
    const second = await mod.default.fetch(new Request(u), {}, ctx);
    out.routes.__cache = { appels1: mid - before, appels2: calls.length - mid, status: second.status };
  }
  {
    const o = await mod.default.fetch(new Request("https://w.example/api/search?q=ab", { method: "OPTIONS" }), {}, ctx);
    out.routes.__options = { status: o.status, headers: Object.fromEntries([...o.headers].sort()) };
  }
  // radio
  for (const [name, hdr] of [
    ["t.mp3", {}],
    ["t.mp3", { range: "bytes=10-19" }],
    ["t.mp3", { range: "bytes=90-" }],
    ["t.mp3", { range: "bytes=-5" }],
    ["t.mp3", { range: "bytes=500-600" }],
    ["t.mp3", { range: "bytes=5-2" }],
    ["tracks.json", {}],
    ["nope.mp3", {}],
    ["%E0%A4%A", {}],
  ]) {
    const res = await mod.default.fetch(
      new Request("https://w.example/radio/" + name, { headers: hdr }),
      { RADIO: KV },
      ctx
    );
    const b = new Uint8Array(await res.arrayBuffer());
    out.routes["radio " + name + " " + JSON.stringify(hdr)] = {
      status: res.status,
      headers: Object.fromEntries([...res.headers].sort()),
      len: b.length,
      head: [...b.slice(0, 6)],
    };
  }
  {
    const res = await mod.default.fetch(new Request("https://w.example/radio/t.mp3"), {}, ctx);
    out.routes["radio sans KV"] = { status: res.status };
    const head = await mod.default.fetch(
      new Request("https://w.example/radio/t.mp3", { method: "HEAD" }),
      { RADIO: KV },
      ctx
    );
    out.routes["radio HEAD"] = { status: head.status, headers: Object.fromEntries([...head.headers].sort()) };
  }

  // ---- fonctions exportées ---------------------------------------------------------------------
  const call = (name, ...args) => {
    try {
      const r = merged[name]?.(...args);
      out.fn[name + " " + JSON.stringify(args).slice(0, 80)] = r instanceof Map ? [...r] : r;
    } catch (e) {
      out.fn[name + " " + JSON.stringify(args).slice(0, 80)] = "THROW " + e.message;
    }
  };
  const html = {
    team: serieContent("SA"),
    pool: serieContent("SA"),
    empty: "<html></html>",
    player: playerPage(1113717),
    rank: rankingPage,
    vd: vdPage,
    list: listPage(1),
    home: homePage,
    head: drawPage("101"),
    detail: detailPage("101"),
    club3: clubPage("3"),
    club7: clubPage("7"),
    club9: clubPage("9"),
  };
  for (const [k, v] of Object.entries(html)) {
    call("extractTeams", v);
    call("extractMatches", v);
    call("parsePoolMatches", v);
    call("parsePlayer", v, 1113717);
    call("parseMatches", v);
    call("parseMatches", v, true);
    call("parseRanking", v);
    call("parsePlayerTournaments", v);
    call("parseTournamentHeader", v, 101);
    call("detailHeading", v);
    call("detailTitle", v, 101);
    call("detailCategories", v);
    call("parseClubAddress", v);
    try {
      const m = new Map();
      out.fn["collectTitles " + k] = [...merged.collectTitles(m, v, "a")];
    } catch (e) {
      out.fn["collectTitles " + k] = "THROW " + e.message;
    }
    try {
      const m = new Map();
      merged.parseTournamentList?.(v, m);
      out.fn["parseTournamentList " + k] = [...m];
    } catch (e) {
      out.fn["parseTournamentList " + k] = "THROW " + e.message;
    }
  }
  for (const t of [
    "",
    "  - Open DE la casa -",
    "ALL CAPS BY THE BBC",
    "LLN open de lasne",
    "déjà Vu",
    "x",
    null,
    "A-B C'D (e)",
  ])
    call("tidy", t);
  for (const [p, q] of [
    [{ id: "5", nom: "A B" }, "5"],
    [{ id: null, nom: "Alice Martin" }, "martin alice"],
    [{ nom: "Alice" }, ""],
    [{ nom: null }, "x"],
  ])
    call("matches", p, q);
  const cats = [
    { nom: "DD P300 Dames" },
    { nom: "MD P500 Messieurs" },
    { nom: "Mixte P700" },
    { nom: "Open" },
    { nom: "MD P5000" },
  ];
  for (const prof of [null, { valeur: 2000, sexe: "M" }, { valeur: 650, sexe: "F" }, { valeur: null, sexe: null }])
    call("rankCategories", cats, prof);
  const pay = knockout("F");
  call("parseKnockout", pay);
  call("knockoutRounds", pay);
  call("parseKnockout", { drawData: "bad" });
  call("knockoutRounds", { drawData: "bad" });
  call("parseKnockout", {});
  call("knockoutRounds", {});
  const ms = merged.parseKnockout ? merged.parseKnockout(pay) : [];
  for (const pl of ["1113717", "martin", "PETIT jean", "zzz", ""]) call("findInMatches", ms, pl);
  call("findInMatches", [], "x");
  const baselineCalls = calls.slice().sort();

  // Routes ajoutées après la restructuration (hors référence d'origine) : testées à part, dans « added ».
  const added = {};
  for (const r of [
    "/api/players?ids=1113717,404404,1113718",
    "/api/players?ids=1113717,1113717",
    "/api/players?ids=abc,12",
    "/api/players",
    "/api/players?ids=" + Array.from({ length: 14 }, (_, i) => 1000000 + i).join(","),
    "/api/players?ids=1113717,1113718&lite=1",
    "/api/players?ids=" + Array.from({ length: 14 }, (_, i) => 1000000 + i).join(",") + "&lite=1",
    "/api/tournament?id=101&player=1113717&cat=111",
    "/api/tournament?id=101&player=1113717&cat=113",
    "/api/tournament?id=101&player=1113717&cat=999",
    "/api/tournament?id=101&player=1113717&cat=abc",
    "/api/tournament?id=101&player=inconnu&cat=112",
  ]) {
    currentRoute = r;
    store.clear();
    const before = calls.length;
    const res = await mod.default.fetch(new Request("https://w.example" + r), { RADIO: KV }, ctx);
    const mine = calls.slice(before).map(String);
    added[r] = {
      status: res.status,
      body: await res.json(),
      appelsFederation: calls.length - before,
      // catégories parcourues, dans l'ordre (pour vérifier que la catégorie indiquée passe en premier)
      categories: mine.map((c) => (c.match(/GetDrawTypesDdl idCategory=(\d+)/) || [])[1]).filter(Boolean),
    };
  }
  // Même tournoi pour deux joueurs à la suite : le 2e réutilise les pages du tournoi déjà lues (cache partagé).
  {
    store.clear();
    const seq = [];
    for (const r of [
      "/api/tournament?id=101&player=1113717",
      "/api/tournament?id=101&player=inconnu",
      "/api/tournament?id=101&player=1113718",
    ]) {
      currentRoute = "partage " + r;
      const before = calls.length;
      const res = await mod.default.fetch(new Request("https://w.example" + r), { RADIO: KV }, ctx);
      seq.push({ status: res.status, body: await res.json(), appelsFederation: calls.length - before });
    }
    added.partage = seq;
    store.clear();
  }
  for (const r of ["/api/tournament?id=101&player=1113717", "/api/tournament?id=101&player=inconnu"])
    added["ref " + r] = JSON.parse(out.routes[r].body);

  // Accès réservé à nos sites (en-tête Origin) et mémorisation courte de « introuvable ».
  const req = async (path, headers = {}, method = "GET") => {
    const before = calls.length;
    const res = await mod.default.fetch(
      new Request("https://w.example" + path, { method, headers }),
      { RADIO: KV },
      ctx
    );
    return { status: res.status, appels: calls.length - before };
  };
  currentRoute = "origin";
  store.clear();
  added.origin = {
    github: await req("/api/player?id=1113717", { Origin: "https://emvg.github.io" }),
    local: await req("/api/player?id=1113718", { Origin: "http://localhost:8080" }),
    sansOrigin: await req("/api/player?id=1113719"),
    autreSite: await req("/api/player?id=1113720", { Origin: "https://evil.example" }),
    autreSiteOptions: await req("/api/player?id=1113720", { Origin: "https://evil.example" }, "OPTIONS"),
    autreSiteRadio: await req("/radio/t.mp3", { Origin: "https://evil.example" }),
    autreSiteCache: await req("/api/player?id=1113717", { Origin: "https://evil.example" }),
    githubOptions: await req("/api/player?id=1113717", { Origin: "https://emvg.github.io" }, "OPTIONS"),
  };
  currentRoute = "introuvable";
  store.clear();
  added.introuvable = {
    premier: await req("/api/tournament?id=999&player=1113717"),
    second: await req("/api/tournament?id=999&player=1113717"),
    erreurFederation1: await req("/api/tournament?id=500&player=1113717"),
    erreurFederation2: await req("/api/tournament?id=500&player=1113717"),
    requeteInvalide1: await req("/api/player?id=12"),
    requeteInvalide2: await req("/api/player?id=12"),
    routeInconnue1: await req("/api/inconnue"),
    routeInconnue2: await req("/api/inconnue"),
  };
  return JSON.parse(JSON.stringify({ ...out, added, calls: baselineCalls }));
}
