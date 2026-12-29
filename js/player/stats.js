// Fiche joueur (fenêtre) en deux versions, même présentation :
// - complète (bouton « statistiques » du joueur cherché) : niveau, points, points par mois, bilan de la saison, matchs ;
// - aperçu (partenaire ou adversaire touché dans un tournoi) : niveau, club, points, bilan de la saison.
// Les éléments sont construits ici puis affichés dans #sheetbox.
import { api } from "../api.js";
import { app } from "../app-state.js";
import { tournamentInfo } from "../tournament/info.js";
import { getPlayer } from "./data.js";
import { afterSheetClose, closeSheet, closeSheetThen, pushSheetState } from "./fiche.js";
import { pickPlayer } from "./search.js";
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

// En-tête commun à l'aperçu et à la fiche complète : deux tuiles côte à côte, « Points MD » (points + rang)
// et « Saison » (anneau du pourcentage de victoires + V / D).
function ring(V, D) {
  const n = V + D,
    R = 28,
    C = 2 * Math.PI * R,
    svg = document.createElementNS(NS, "svg"),
    mk = (cls, extra) => {
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", 35);
      c.setAttribute("cy", 35);
      c.setAttribute("r", R);
      c.setAttribute("class", cls);
      for (const k in extra) c.setAttribute(k, extra[k]);
      return c;
    };
  svg.setAttribute("viewBox", "0 0 70 70");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", Math.round((V / n) * 100) + " % de victoires");
  svg.append(mk("zrl", {}), mk("zrw", { "stroke-dasharray": (C * V) / n + " " + C, transform: "rotate(-90 35 35)" }));
  const w = el("div", "zring");
  w.append(svg, el("span", "", Math.round((V / n) * 100) + " %"));
  return w;
}

// Tuile de gauche : les Points PWB (niveau) avec la progression vers la catégorie suivante ;
// à défaut (fiche app-padel illisible), les points du classement MD comme avant.
export function headTiles(P, r, hasPoints) {
  const g = el("div", "zhead"),
    pwb = r.points_pwb;
  if (pwb && pwb.points >= 0) {
    const t = el("div", "ztile"),
      big = el("span", "zbig");
    big.append(el("b", "", spaced(pwb.points)), document.createTextNode(" pts"));
    t.append(el("div", "zlab", "Points PWB"), big, pwbProgress(pwb));
    g.append(t);
  } else if (hasPoints && P.md) g.append(rankingTile(P.md));
  const V = r.doubles ? r.doubles[0] : 0,
    D = r.doubles ? r.doubles[1] : 0;
  if (V + D > 0) {
    const t = el("div", "ztile"),
      vd = el("div", "sm");
    vd.append(el("b", "zv", V + "V"), " ", el("b", "zd", D + "D"));
    t.append(el("div", "zlab", "Saison " + (r.saison || "en cours")), ring(V, D), vd);
    g.append(t);
  }
  if (g.children.length === 1) g.classList.add("zone");
  return g.children.length ? g : null;
}

function rankingTile(md) {
  const t = el("div", "ztile"),
    big = el("span", "zbig");
  big.append(el("b", "", spaced(md.pts)), document.createTextNode(" pts"));
  t.append(el("div", "zlab", "Classement MD"), big);
  if (md.rang) t.append(el("span", "zrk", "#" + md.rang));
  return t;
}

// « Classement MD : 4 025 pts #15 » dans l'onglet Points, quand la tuile du haut montre les Points PWB.
function rankingLine(md) {
  const w = el("div", "zrkl"),
    big = el("span", "zbig");
  big.append(el("b", "", spaced(md.pts)), document.createTextNode(" pts"));
  w.append(big);
  if (md.rang) w.append(el("span", "zrk", "#" + md.rang));
  return section("Classement MD", w);
}

// Répartition des points : tournois / interclubs (fiche complète seulement).
function splitBlock(P) {
  const T = P.tournois || 0,
    I = P.interclubs || 0,
    tot = T + I;
  if (!(tot > 0)) return null;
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
  return section("Répartition des points", bar, lg);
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
  // Repliée par défaut : on touche le titre pour l'afficher.
  const sec = el("section", "zsec"),
    tg = el("button", "zst zfold", "Évolution des points");
  tg.type = "button";
  tg.setAttribute("aria-expanded", "false");
  w.hidden = true;
  tg.onclick = () => {
    w.hidden = !w.hidden;
    tg.setAttribute("aria-expanded", String(!w.hidden));
  };
  sec.append(tg, w);
  return sec;
}

// Barre de progression des Points PWB vers la catégorie suivante (plages de 100 points), dans la tuile du haut.
const PWB_STEP = 100;

function pwbProgress(pwb) {
  if (!pwb || !(pwb.points >= 0)) return null;
  const p = pwb.points,
    lo = Math.floor(p / PWB_STEP) * PWB_STEP,
    hi = lo + PWB_STEP,
    w = el("div", "zlvl"),
    bar = el("div", "zprg"),
    fill = el("i", ""),
    ends = el("div", "zlve");
  fill.style.width = ((p - lo) / PWB_STEP) * 100 + "%";
  bar.append(fill);
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", lo);
  bar.setAttribute("aria-valuemax", hi);
  bar.setAttribute("aria-valuenow", p);
  bar.setAttribute("aria-label", "Progression vers " + hi + " points");
  ends.append(el("span", "", spaced(lo)), el("span", "", spaced(hi)));
  w.title = "au " + formatDayMonth(Date.parse(pwb.date)) + " · encore " + (hi - p) + " pts pour " + hi;
  w.append(bar, ends, el("div", "zlvn", "encore " + (hi - p) + " pts · au " + formatDayMonth(Date.parse(pwb.date))));
  return w;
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
function allMatches(MT) {
  return [...(MT.v || []).map((x) => ({ ...x, w: 1 })), ...(MT.d || []).map((x) => ({ ...x, w: 0 }))].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
}

// Résultats du joueur regroupés par tournoi (pour les petits points victoire / défaite des cartes de tournoi).
export async function playerMatchGroups(id) {
  return groupMatches(allMatches(await loadMatches(id)));
}

function matchSection(MT, onHide) {
  const all = allMatches(MT);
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

// Les derniers tournois s'affichent tout de suite (chargés à l'ouverture de la fiche complète) ;
// « Voir tous les tournois » déplie la liste complète avec ses filtres.
const RECENT = 3;
// Fiche complète : si l'onglet « Points » est plus haut que la liste, la fiche garde cette hauteur (voir tabsBlock) ;
// on ajoute alors des tournois tant qu'ils tiennent dans cet espace, au lieu de laisser un vide.
function fillSpace(w, box, more, rest) {
  const pane = w.closest(".ztp"),
    other = pane && [...pane.parentNode.children].find((x) => x !== pane);
  if (!other || !other.offsetHeight) return;
  let n = 0;
  while (n < rest.length) {
    const g = matchGroup(rest[n]);
    box.insertBefore(g, more);
    if (pane.offsetHeight > other.offsetHeight) {
      g.remove();
      break;
    }
    n++;
  }
  if (n === rest.length) more.remove(); // tout tient : plus besoin du bouton
}

function matchesBlock(id) {
  const w = el("div", "zmw");
  w.append(el("div", "sm", "Chargement\u2026"));
  const recent = (MT) => {
    const G = groupMatches(allMatches(MT));
    if (!G.length) return w.replaceChildren(el("div", "sm", "Aucun match enregistr\u00e9."));
    const box = el("div", "zml");
    G.slice(0, RECENT).forEach((g) => box.append(matchGroup(g)));
    let more = null;
    if (G.length > RECENT) {
      more = el("button", "zmm", "Voir tous les tournois");
      more.type = "button";
      more.onclick = () => w.replaceChildren(matchSection(MT, () => recent(MT)));
      box.append(more);
    }
    w.replaceChildren(box);
    if (more) fillSpace(w, box, more, G.slice(RECENT));
  };
  const load = () =>
    loadMatches(id).then(recent, () => {
      const retry = el("button", "zmm", "Chargement impossible : r\u00e9essayer");
      retry.type = "button";
      retry.onclick = () => {
        w.replaceChildren(el("div", "sm", "Chargement\u2026"));
        load();
      };
      w.replaceChildren(retry);
    });
  load();
  return w;
}

// Fiche complète : deux onglets sous l'en-tête, « Tournois » (par défaut) et « Points » (évolution + répartition).
function tabsBlock(tournois, points) {
  const w = el("div", "ztabs"),
    bar = el("div", "ztb"),
    panels = [tournois, points],
    btns = ["Tournois", "Points"].map((t, i) => {
      const b = el("button", "", t);
      b.type = "button";
      b.onclick = () => show(i);
      bar.append(b);
      return b;
    });
  // Les deux onglets sont superposés au même endroit (la zone prend la hauteur du plus grand) : passer de l'un à l'autre
  // ne change pas la taille de la fiche. L'onglet caché est invisible et inactif.
  const show = (i) => {
    btns.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    panels.forEach((x, k) => {
      x.classList.toggle("ztoff", k !== i);
      x.inert = k !== i;
      x.setAttribute("aria-hidden", String(k !== i));
    });
  };
  const stack = el("div", "ztps");
  tournois.classList.add("ztp");
  points.classList.add("ztp");
  stack.append(tournois, points);
  w.append(bar, stack);
  show(0);
  return w;
}

// ---- la fenêtre -------------------------------------------------------------------------------------------
let current = null; // fiche affichée (sert à ignorer les réponses qui arrivent après la fermeture ou un autre joueur)

// Ouvre la fiche d'un joueur : player = { id, nom }. Options : preview = aperçu au lieu de la fiche complète ;
// context = lignes [titre, valeur] propres à un tournoi (par exemple « Poule : victoires – défaites »), affichées au-dessus ;
// tournament = numéro du tournoi d'où on vient (sert à relire la fiche si ce tournoi est en cours).
export function openPlayerSheet(player, { preview = false, context = [], tournament = null, back = null } = {}) {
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
  const h3 = el("h3", "", name);
  h3.title = name;
  hd.append(h3);
  // Petits boutons à côté du « × » : agrandir / réduire la fiche, et chercher ce joueur (ses tournois) en un geste.
  const icon = (d) =>
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    d +
    "</svg>";
  const tool = (html, label, right) => {
    const b = el("button", "sx sxi");
    b.type = "button";
    b.innerHTML = html;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.style.right = right + "px";
    return b;
  };
  const exp = tool(icon('<path d="M6 15l6-6 6 6"/>'), "Agrandir la fiche", 54),
    tools = [exp];
  exp.disabled = true;
  if (!(app.player && String(app.player.id) === String(player.id))) {
    const go = tool(icon('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'), "Chercher ce joueur", 96);
    go.onclick = () => closeSheetThen(() => pickPlayer({ id: player.id, nom: player.nom }, { force: true }));
    tools.push(go);
  }
  hd.style.marginRight = sub.style.marginRight = 44 + 42 * tools.length + "px";
  body.id = "pstats2";
  body.append(el("div", "sm", "Chargement…"));
  box.replaceChildren(cl, ...tools, hd, sub);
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
  box.setAttribute("aria-label", "Fiche joueur");
  afterSheetClose(back);
  box.classList.add("tall");
  $("sheet").hidden = false;
  pushSheetState();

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
      sub.textContent = r.club ? clubName(r.club.nom) : "";
      const P = r.points,
        hasPoints = P && (P.md || P.tournois != null || P.interclubs != null);
      // Aperçu (depuis un tournoi) ou fiche complète : la flèche à côté du « × » passe de l'un à l'autre.
      const paint = (compact) => {
        const head = headTiles(P || {}, r, hasPoints);
        let blocks;
        if (compact) blocks = [head, fed()];
        else {
          const tournois = matchesBlock(player.id),
            pts = el("div", ""),
            pwbTop = r.points_pwb && r.points_pwb.points >= 0,
            pb = [
              pwbTop && hasPoints && P.md && rankingLine(P.md),
              hasPoints && splitBlock(P),
              hasPoints && pointsCurve(P),
            ].filter(Boolean);
          pts.append(...pb);
          blocks = [head, pb.length ? tabsBlock(tournois, pts) : section("Tournois", tournois), fed()];
        }
        body.replaceChildren(...blocks.filter(Boolean));
        exp.innerHTML = icon(compact ? '<path d="M6 15l6-6 6 6"/>' : '<path d="M6 9l6 6 6-6"/>');
        exp.title = compact ? "Agrandir la fiche" : "Réduire la fiche";
        exp.setAttribute("aria-label", exp.title);
        exp.onclick = () => paint(!compact);
        exp.disabled = false;
      };
      paint(preview);
    },
    () => {
      if (current === token) body.replaceChildren(el("div", "sm", "Fiche indisponible pour le moment."), fed());
    }
  );
}

// ---- page du joueur choisi (onglet Joueur) ---------------------------------------------------------------
// En-tête (club, niveau, tuiles Points PWB / Saison), onglet Points et « Derniers tournois » de l'Aperçu.
// Les mêmes morceaux que la fiche (openPlayerSheet), affichés directement dans la page.
function fedLink(id) {
  const a = el("a", "zfed", "Fiche sur le site de la f\u00e9d\u00e9ration \u2197");
  a.href = "https://player-padel.tppwb.be/Players/Detail/" + id;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

export async function drawStats(p) {
  app.statsPlayer = p;
  drawStats.repaint = null;
  $("pstbtn").hidden = true; // remplacé par la page du joueur
  $("plv").hidden = true;
  $("psub").textContent = "";
  $("ptiles").replaceChildren();
  $("ppts").replaceChildren(el("div", "sm", "Chargement\u2026"));
  let r;
  try {
    r = await getPlayer(p.id);
  } catch {
    if (app.statsPlayer === p)
      $("ppts").replaceChildren(el("div", "sm", "Fiche indisponible pour le moment."), fedLink(p.id));
    return;
  }
  recordLevel(p.id, r.valeur_double);
  if (app.statsPlayer !== p) return;
  if (r.valeur_double != null) {
    $("plv").textContent = String(r.valeur_double);
    $("plv").hidden = false;
  }
  $("psub").textContent = r.club ? clubName(r.club.nom) : "";
  const P = r.points,
    hasPoints = P && (P.md || P.tournois != null || P.interclubs != null),
    head = headTiles(P || {}, r, hasPoints);
  $("ptiles").replaceChildren(...(head ? [head] : []));
  const pwbTop = r.points_pwb && r.points_pwb.points >= 0,
    pb = [
      pwbTop && hasPoints && P.md && rankingLine(P.md),
      hasPoints && splitBlock(P),
      hasPoints && pointsCurve(P),
    ].filter(Boolean);
  $("ppts").replaceChildren(...(pb.length ? pb : [el("div", "sm", "Pas de points enregistr\u00e9s.")]), fedLink(p.id));
}

export function init() {
  $("pstbtn").onclick = () => {
    if (app.player) openPlayerSheet(app.player);
  };
}
