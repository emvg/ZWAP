// Fiche joueur (fenêtre) en deux versions, même présentation :
// - complète (bouton « statistiques » du joueur cherché) : niveau, points, points par mois, bilan de la saison, matchs ;
// - aperçu (partenaire ou adversaire touché dans un tournoi) : niveau, club, points, bilan de la saison.
// Les éléments sont construits ici puis affichés dans #sheetbox.
import { api } from "../api.js";
import { app } from "../app-state.js";
import { tournamentInfo } from "../tournament/info.js";
import { getPlayer } from "./data.js";
import { closeSheet } from "./fiche.js";
import { $, el } from "../util/dom.js";
import { clubName, formatDayMonth, fullName } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

const NS = "http://www.w3.org/2000/svg";
const MONTHS_LONG = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
const MONTHS_SHORT = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];

// Historique local du niveau (on ne peut le suivre que depuis l’installation : le site ne donne que le niveau actuel).
const LVH_KEY = "zwap_lvh";

export function recordLevel(id, v) {
  if (v == null) return;
  const m = readJSON(LVH_KEY, {}) || {},
    a = m[id] || [],
    l = a[a.length - 1];
  if (l && l[1] === v) return;
  a.push([Date.now(), v]);
  m[id] = a.slice(-30);
  writeJSON(LVH_KEY, m);
}

// ---- matchs (victoires / défaites) : lus à la demande, gardés 3 h ----------------------------------
const CURVE_MONTHS = 6; // mois affichés sur la courbe de points
const MATCHES_KEY = "zwap_pm";
const MATCHES_TTL = 3 * 3600e3;
const MATCHES_KEPT = 30; // joueurs gardés en réserve (au-delà, on supprime les plus anciens)

const cachedMatches = (id) => (readJSON(MATCHES_KEY, {}) || {})[id];

async function fetchMatches(id) {
  const m = await api("/api/player-matches?id=" + encodeURIComponent(id));
  if (m) {
    const c = readJSON(MATCHES_KEY, {}) || {};
    c[id] = { ts: Date.now(), m };
    const ks = Object.keys(c);
    if (ks.length > MATCHES_KEPT)
      ks.sort((a, b) => c[a].ts - c[b].ts)
        .slice(0, ks.length - MATCHES_KEPT + 10)
        .forEach((k) => delete c[k]);
    writeJSON(MATCHES_KEY, c);
  }
  return m;
}

// Matchs d'un joueur : réserve de moins de 3 h, sinon chargés (en cas d'échec, une réserve plus ancienne vaut mieux que rien).
async function loadMatches(id) {
  const pm = cachedMatches(id);
  if (pm && pm.m && Date.now() - pm.ts < MATCHES_TTL) return pm.m;
  try {
    return await fetchMatches(id);
  } catch (e) {
    if (pm && pm.m) return pm.m;
    throw e;
  }
}

// ---- blocs de la fiche -------------------------------------------------------------------------------
const spaced = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// Une section de la fiche : petit titre en capitales, filet au-dessus.
function section(title, ...nodes) {
  const w = el("section", "zsec");
  w.append(el("h4", "zst", title), ...nodes);
  return w;
}

// Points MD, rang, et (sauf en version compacte) répartition tournois / interclubs.
function pointsBlock(P, compact) {
  const pb = el("div", "zpb"),
    top = el("div", "sl");
  if (P.md) {
    const big = el("span", "zbig");
    big.append(el("b", "", spaced(P.md.pts)), document.createTextNode(" pts"));
    top.append(big);
    if (P.md.rang) top.append(el("span", "zrk", "#" + P.md.rang));
  }
  if (top.childNodes.length) pb.append(top);
  const T = P.tournois || 0,
    I = P.interclubs || 0,
    tot = T + I;
  if (tot > 0 && !compact) {
    const bar = el("div", "zstk"),
      a1 = el("i", "zA"),
      a2 = el("i", "zB");
    a1.style.width = (T / tot) * 100 + "%";
    a2.style.width = (I / tot) * 100 + "%";
    bar.append(a1, a2);
    const lg = el("div", "zlg"),
      k1 = el("span", "sm"),
      k2 = el("span", "sm");
    k1.append(el("u", "zA"), document.createTextNode(" Tournois "), el("b", "", spaced(T)));
    k2.append(el("u", "zB"), document.createTextNode(" Interclubs "), el("b", "", spaced(I)));
    lg.append(k1, k2);
    pb.append(bar, lg);
  }
  return pb.childNodes.length ? section("Points MD", pb) : null;
}

// Détail d'un mois : touché sur le graphique. g = null pour effacer la sélection.
function monthDetail(det, svg, g, e) {
  svg.querySelectorAll("circle").forEach((r) => r.classList.remove("zsel"));
  if (!g) return det.replaceChildren();
  g.querySelector("circle").classList.add("zsel");
  const h = el("div", "");
  h.append(
    el(
      "b",
      "",
      MONTHS_LONG[+e.k.slice(5) - 1] +
        " " +
        e.k.slice(0, 4) +
        " : " +
        (e.T + e.I) +
        " pts (total " +
        spaced(e.cum) +
        ")"
    )
  );
  const rows = [h];
  if (!e.items.length) rows.push(el("div", "", "Aucun résultat ce mois-là."));
  e.items.forEach((x) => {
    const r = el("div", "zit");
    r.append(
      el("b", "", x.pts + " pts"),
      document.createTextNode(
        " · " +
          x.date.slice(8, 10) +
          "/" +
          x.date.slice(5, 7) +
          " · " +
          x.nom +
          " · " +
          (x.t === "I" ? "interclubs " : "") +
          x.cat +
          (x.res ? " · " + x.res : "")
      )
    );
    rows.push(r);
  });
  det.replaceChildren(...rows);
}

// Courbe compacte du total de points, mois après mois (le total actuel est affiché au-dessus).
// Toucher un mois en montre les résultats.
function pointsCurve(P) {
  const ev = (P.events || []).filter((e) => e && e.pts > 0 && /^\d{4}-\d{2}/.test(e.date));
  if (!ev.length) return null;
  const by = {};
  ev.forEach((e) => {
    const k = e.date.slice(0, 7);
    (by[k] = by[k] || []).push(e);
  });
  const keys = Object.keys(by).sort();
  let [y, m] = keys[0].split("-").map(Number);
  const [y2, m2] = keys[keys.length - 1].split("-").map(Number);
  const months = [];
  while (y < y2 || (y === y2 && m <= m2)) {
    months.push(y + "-" + String(m).padStart(2, "0"));
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  // On n'affiche que les derniers mois ; la courbe démarre au total atteint juste avant (elle finit donc au total actuel).
  const shown = months.slice(-CURVE_MONTHS);
  let run = months
    .slice(0, months.length - shown.length)
    .reduce((a, k) => a + (by[k] || []).reduce((b, e) => b + e.pts, 0), 0);
  const data = shown.map((k) => {
    const it = by[k] || [],
      T = it.filter((e) => e.t !== "I").reduce((a, e) => a + e.pts, 0),
      I = it.filter((e) => e.t === "I").reduce((a, e) => a + e.pts, 0);
    run += T + I;
    return { k: k, items: it, T: T, I: I, cum: run };
  });
  const n = data.length,
    total = run,
    W = 330,
    H = 84,
    padL = 38,
    padR = 14,
    top = 10,
    base = 58,
    // graduations « rondes » : environ 3 repères, le dernier au-dessus du total
    step = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000].find((s) => total / s <= 3) || 10000,
    yMax = Math.max(step, Math.ceil(total / step) * step),
    slot = n > 1 ? (W - padL - padR) / (n - 1) : W,
    xAt = (i) => (n > 1 ? padL + i * slot : (padL + W - padR) / 2),
    yAt = (v) => base - (v / yMax) * (base - top),
    every = n > 18 ? 3 : n > 12 ? 2 : 1; // un nom de mois sur 1, 2 ou 3
  const w = el("div", "zch"),
    det = el("div", "sm zdet"),
    svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Évolution des points, mois après mois");
  const mk = (name, attrs) => {
    const x = document.createElementNS(NS, name);
    for (const k in attrs) x.setAttribute(k, attrs[k]);
    return x;
  };
  const pts = data.map((o, i) => xAt(i) + "," + yAt(o.cum));
  // axe vertical : repères de points (0, step, 2×step…) avec lignes de repère
  for (let v = 0; v <= yMax; v += step) {
    const y = yAt(v),
      t = mk("text", {
        x: padL - 8,
        y: y + 3,
        "text-anchor": "end",
        "font-size": 9.5,
        fill: "currentColor",
        "fill-opacity": ".7",
      });
    t.textContent = String(v).replace(/\B(?=(\d{3})+$)/g, "\u202f");
    svg.append(
      mk("line", {
        x1: padL - 4,
        x2: W - padR + 6,
        y1: y,
        y2: y,
        stroke: "currentColor",
        "stroke-opacity": v ? ".1" : ".25",
      }),
      t
    );
  }
  svg.append(
    mk("path", {
      d: "M" + xAt(0) + "," + base + " L" + pts.join(" L") + " L" + xAt(n - 1) + "," + base + "Z",
      class: "zar",
    }),
    mk("polyline", { points: pts.join(" "), class: "zln", fill: "none" })
  );
  data.forEach((o, i) => {
    const g = mk("g", { style: "cursor:pointer" }),
      lab = mk("text", {
        x: xAt(i),
        y: base + 14,
        "text-anchor": "middle",
        "font-size": 9.5,
        fill: "currentColor",
        "fill-opacity": ".7",
      });
    // l\u2019ann\u00e9e n\u2019est \u00e9crite que si le graphique couvre plus d\u2019un an
    lab.textContent =
      MONTHS_SHORT[+o.k.slice(5) - 1] + (n > 12 && (+o.k.slice(5) === 1 || i === 0) ? " " + o.k.slice(2, 4) : "");
    g.append(
      mk("rect", { x: xAt(i) - slot / 2, y: 0, width: slot, height: H, fill: "transparent" }),
      mk("circle", { cx: xAt(i), cy: yAt(o.cum), r: o.T + o.I ? 3.2 : 2, class: "zdt" })
    );
    if ((n - 1 - i) % every === 0) g.append(lab);
    g.onclick = () => monthDetail(det, svg, g.querySelector("circle.zsel") ? null : g, o);
    svg.append(g);
  });
  w.append(svg, det);
  return section("Évolution des points", w);
}

// « Saison 2027 · 14V 4D · 78 % » + barre victoires / défaites.
function seasonBlock(r) {
  if (!r.doubles) return null;
  const V = r.doubles[0],
    D = r.doubles[1],
    n = V + D,
    w = el("div", ""),
    h = el("div", "sl"),
    lab = el("span", "sm");
  lab.append(el("b", "zv", V + "V"), " ", el("b", "zd", D + "D"));
  h.append(lab);
  if (n) h.append(el("span", "sm", Math.round((V / n) * 100) + " %"));
  w.append(h);
  if (n) {
    const b = el("div", "wl"),
      f = el("i");
    f.style.width = (V / n) * 100 + "%";
    b.append(f);
    w.append(b);
  }
  return section("Saison " + (r.saison || "en cours"), w);
}

// « affilié depuis le 19/01/2024 (2 ans) »
function affiliationText(r) {
  const aff = r.premiere_affiliation || r.actif_depuis;
  if (!aff) return "";
  const [dd, mm, yy] = aff.split("/").map(Number),
    now = new Date();
  // durée écoulée en mois entiers : « (2 ans) » à partir d'un an, « (3 mois) » avant, rien si moins d'un mois
  const months = yy ? (now.getFullYear() - yy) * 12 + (now.getMonth() + 1 - mm) - (now.getDate() < dd ? 1 : 0) : 0,
    ya = Math.floor(months / 12),
    dur = ya > 0 ? ya + " an" + (ya > 1 ? "s" : "") : months > 0 ? months + " mois" : "";
  return "affilié depuis le " + aff + (dur ? " (" + dur + ")" : "");
}

// « Niveau suivi depuis le 12/12 : 480 → 500 (+20) » (seulement pour les joueurs suivis depuis l'installation)
function levelTrackLine(id) {
  const hh = (readJSON(LVH_KEY, {}) || {})[id] || [];
  if (hh.length < 2) return null;
  const a = hh[0],
    b = hh[hh.length - 1],
    d = b[1] - a[1];
  return section(
    "Niveau",
    el(
      "div",
      "sm",
      "Suivi depuis le " +
        formatDayMonth(a[0]) +
        " : " +
        a[1] +
        " → " +
        b[1] +
        (d ? " (" + (d > 0 ? "+" : "") + d + ")" : "")
    )
  );
}

// ---- liste des tournois joués : sur demande (« Voir les tournois »), regroupés par tournoi ------------------------
const DAY = (d) => Date.parse(d + "T12:00:00Z") / 864e5;
const dayMonth = (d) => d.slice(8, 10) + "/" + d.slice(5, 7);

// Regroupe les matchs d'un même tournoi (à moins de 7 jours d'écart).
function groupMatches(list) {
  const G = [];
  list.forEach((x) => {
    const g = G.find(
      (h) => h.nom === x.nom && h.cat === x.cat && h.t === x.t && Math.abs(DAY(h.min) - DAY(x.date)) <= 7
    );
    if (g) {
      g.ms.push(x);
      if (x.date < g.min) g.min = x.date;
      if (x.date > g.max) g.max = x.date;
    } else G.push({ nom: x.nom, cat: x.cat, t: x.t, min: x.date, max: x.date, ms: [x] });
  });
  return G;
}

// Score d'un match : jeux de la paire du joueur d'abord, un set par colonne (le site donne toujours ce sens).
function scoreCell(x) {
  const sc = el("div", "zms"),
    parts = String(x.score).split(/\s+/),
    sets = (parts[0] || "").split("-").map((q) => q.match(/^(\d+)\/(\d+)/)),
    ok = sets.length && sets.every(Boolean),
    rest = parts.slice(ok ? 1 : 0).join(" ");
  if (ok) {
    const g = el("div", "zsg");
    g.style.gridTemplateColumns = "repeat(" + sets.length + ",auto)";
    [1, 2].forEach((k) =>
      sets.forEach((m) => {
        const me = +m[1],
          ot = +m[2],
          v = k === 1 ? me : ot,
          w = k === 1 ? me > ot : ot > me;
        g.append(el("span", w ? "w" : "", String(v)));
      })
    );
    sc.append(g);
    if (rest) sc.append(el("small", "", rest));
  } else sc.append(document.createTextNode(x.score));
  sc.append(el("small", "", x.pts + " vs " + x.ptsAdv));
  return sc;
}

// Un tournoi : titre, dates, pastilles victoire/défaite ; touché, il montre ses matchs un par un.
function matchGroup(g) {
  const ms = g.ms.slice().sort((a, b) => a.date.localeCompare(b.date)),
    it = el("div", "zg"),
    hd = el("button", "zgh"),
    b = el("span", "zmb"),
    dots = el("span", "zdots"),
    dt = el("div", "zgd");
  hd.type = "button";
  hd.setAttribute("aria-expanded", "false");
  b.append(
    el("b", "", g.nom),
    document.createTextNode(" · " + (g.t === "I" ? "interclubs " : "") + g.cat),
    el("span", "zgd2", g.min === g.max ? dayMonth(g.min) : dayMonth(g.min) + " – " + dayMonth(g.max))
  );
  ms.forEach((x) => dots.append(el("i", x.w ? "" : "l")));
  const r = el("span", "zgr");
  r.append(dots);
  hd.append(b, r);
  dt.hidden = true;
  hd.onclick = () => {
    const open = hd.getAttribute("aria-expanded") === "true";
    hd.setAttribute("aria-expanded", String(!open));
    dt.hidden = open;
  };
  ms.slice()
    .reverse()
    .forEach((x) => {
      const row = el("div", "zmi" + (x.w ? "" : " zl")),
        bb = el("div", "zmb");
      bb.append(el("b", "", dayMonth(x.date)), document.createTextNode(" · avec " + x.par.nom));
      bb.append(el("div", "", "contre " + x.adv[0].nom + " / " + x.adv[1].nom));
      row.append(bb, scoreCell(x));
      dt.append(row);
    });
  it.append(hd, dt);
  return it;
}

// Liste complète des tournois joués (avec leurs matchs), avec les filtres Tous / Victoires / Défaites ; onHide la referme.
function matchSection(MT, onHide) {
  const all = [...(MT.v || []).map((x) => ({ ...x, w: 1 })), ...(MT.d || []).map((x) => ({ ...x, w: 0 }))].sort(
    (a, b) => b.date.localeCompare(a.date)
  );
  if (!all.length) return null;
  let filter = "all";
  const w = el("div", "zmw");
  const render = () => {
    const shown = filter === "v" ? all.filter((x) => x.w) : filter === "d" ? all.filter((x) => !x.w) : all,
      G = groupMatches(shown),
      h = el("div", "zmh"),
      c = el("div", "zmc"),
      box = el("div", "zml");
    h.append(c);
    [
      ["all", "Tous"],
      ["v", "Victoires"],
      ["d", "Défaites"],
    ].forEach(([k, t]) => {
      const b = el("button", "", t);
      b.type = "button";
      b.dataset.f = k;
      b.setAttribute("aria-pressed", String(filter === k));
      b.onclick = () => {
        filter = k;
        render();
      };
      c.append(b);
    });
    G.forEach((g) => box.append(matchGroup(g)));
    if (!G.length) box.append(el("div", "sm", "Aucun match."));
    const hide = el("button", "zmm", "Masquer les tournois");
    hide.type = "button";
    hide.onclick = onHide;
    box.append(hide);
    w.replaceChildren(h, box);
  };
  render();
  return w;
}

// Les matchs ne sont chargés (et affichés) que sur demande : la fiche s'ouvre d'un coup, sans se rallonger.
function matchesBlock(id) {
  const w = el("div", "zmw"),
    btn = el("button", "zmm", "Voir les tournois");
  btn.type = "button";
  const collapsed = () => {
    btn.disabled = false;
    btn.textContent = "Voir les tournois";
    w.replaceChildren(btn);
  };
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = "Chargement\u2026";
    try {
      const MT = await loadMatches(id),
        list = MT && matchSection(MT, collapsed);
      if (list) w.replaceChildren(list);
      else w.replaceChildren(el("div", "sm", "Aucun match enregistr\u00e9."));
    } catch {
      btn.disabled = false;
      btn.textContent = "Chargement impossible : r\u00e9essayer";
    }
  };
  w.append(btn);
  return section("Tournois", w);
}

// ---- la fenêtre -------------------------------------------------------------------------------------------
let current = null; // fiche affichée (sert à ignorer les réponses qui arrivent après la fermeture ou un autre joueur)

// Ouvre la fiche d'un joueur : player = { id, nom }. Options : preview = aperçu au lieu de la fiche complète ;
// context = lignes [titre, valeur] propres à un tournoi (par exemple « Poule : victoires – défaites »), affichées au-dessus ;
// tournament = numéro du tournoi d'où on vient (sert à relire la fiche si ce tournoi est en cours).
export function openPlayerSheet(player, { preview = false, context = [], tournament = null } = {}) {
  const token = (current = {}),
    box = $("sheetbox"),
    name = fullName(String(player.nom).replace(/\s*\(\d+\)\s*$/, "")),
    cl = el("button", "sx", "×"),
    hd = el("div", "shd"),
    sub = el("div", "sm shs"),
    body = el("div", "");
  cl.type = "button";
  cl.setAttribute("aria-label", "Fermer");
  cl.onclick = closeSheet;
  hd.append(el("h3", "", name));
  body.id = "pstats2";
  body.append(el("div", "sm", "Chargement…"));
  box.replaceChildren(cl, hd, sub);
  if (context.length) {
    const ctx = el("div", "kvs zctx");
    context.forEach(([a, b]) => {
      const r = el("div", "kv");
      r.append(el("span", "", a), el("b", "", b));
      ctx.append(r);
    });
    box.append(ctx);
  }
  box.append(body);
  box.classList.add("tall");
  $("sheet").hidden = false;
  try {
    history.pushState({ zst: 1 }, "");
  } catch {}

  const fed = () => {
    const a = el("a", "zfed", "Fiche sur le site de la fédération ↗");
    a.href = "https://player-padel.tppwb.be/Players/Detail/" + player.id;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };
  // Tournois à surveiller : celui d'où on vient, ou (fiche du joueur choisi) tous ses tournois connus.
  const watched = tournament
    ? [tournamentInfo[tournament]]
    : app.player && app.player.id === player.id
      ? app.playerTournaments.map((t) => tournamentInfo[t.id])
      : [];
  getPlayer(player.id, watched).then(
    (r) => {
      if (current !== token) return;
      if (r.valeur_double != null) hd.append(el("span", "lvp", String(r.valeur_double)));
      sub.textContent = [r.club && clubName(r.club.nom), affiliationText(r)].filter(Boolean).join(" · ");
      const P = r.points,
        hasPoints = P && (P.md || P.tournois != null || P.interclubs != null);
      const blocks = preview
        ? [hasPoints && pointsBlock(P, true), seasonBlock(r), fed()]
        : [
            hasPoints && pointsBlock(P),
            hasPoints && pointsCurve(P),
            seasonBlock(r),
            levelTrackLine(player.id),
            matchesBlock(player.id),
            fed(),
          ];
      body.replaceChildren(...blocks.filter(Boolean));
    },
    () => {
      if (current === token) body.replaceChildren(el("div", "sm", "Fiche indisponible pour le moment."), fed());
    }
  );
}

// ---- bouton « statistiques » de l'onglet Joueur ------------------------------------------------------------
// Prépare le bouton quand la fiche du joueur choisi est lue (et charge ses matchs en avance).
export async function drawStats(p) {
  app.statsPlayer = p;
  drawStats.repaint = null;
  $("pstbtn").hidden = true;
  try {
    const r = await getPlayer(p.id);
    recordLevel(p.id, r.valeur_double);
    if (app.statsPlayer !== p) return;
    $("pstbtn").hidden = !app.player;
    drawStats.repaint = () => {
      if (app.statsPlayer === p) $("pstbtn").hidden = !app.player;
    };
  } catch {
    return;
  }
  const pm = cachedMatches(p.id);
  if (pm && Date.now() - pm.ts < MATCHES_TTL) return;
  try {
    await fetchMatches(p.id);
  } catch {}
}

export function init() {
  $("pstbtn").onclick = () => {
    if (app.player) openPlayerSheet(app.player);
  };
}
