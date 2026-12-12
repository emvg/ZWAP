// Statistiques d'un joueur : points par mois, historique du niveau, matchs victoires / défaites.
import { api } from "../api.js";
import { app } from "../app-state.js";
import { getPlayer } from "./data.js";
import { closeSheet } from "./fiche.js";
import { $, el } from "../util/dom.js";
import { formatDayMonth, fullName } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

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

// Sélection d'une barre du graphique (les poignées d'événements ne survivent pas au clonage : délégation sur la fenêtre)
function statSel(svg, det, e, g) {
  const MNL = [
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
  svg.querySelectorAll("rect").forEach((r) => r.classList.remove("zsel"));
  if (g) g.querySelectorAll("rect.zbt,rect.zbi").forEach((r) => r.classList.add("zsel"));
  const tot = e.T + e.I,
    rows = [];
  const h = el("div", "");
  h.append(el("b", "", MNL[+e.k.slice(5) - 1] + " " + e.k.slice(0, 4) + " : " + tot + " pts"));
  rows.push(h);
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

function matchList(wrap) {
  let M;
  try {
    M = JSON.parse(wrap.dataset.m);
  } catch {
    return;
  }
  const f = wrap.dataset.f || "all",
    n = +(wrap.dataset.n || 6);
  const all = f === "v" ? M.filter((x) => x.w) : f === "d" ? M.filter((x) => !x.w) : M;
  const day = (d) => Date.parse(d + "T12:00:00Z") / 864e5;
  const G = [];
  all.forEach((x) => {
    const g = G.find(
      (h) => h.nom === x.nom && h.cat === x.cat && h.t === x.t && Math.abs(day(h.min) - day(x.date)) <= 7
    );
    if (g) {
      g.ms.push(x);
      if (x.date < g.min) g.min = x.date;
      if (x.date > g.max) g.max = x.date;
    } else G.push({ nom: x.nom, cat: x.cat, t: x.t, min: x.date, max: x.date, ms: [x] });
  });
  const dm = (d) => d.slice(8, 10) + "/" + d.slice(5, 7);
  const old = wrap.querySelector(".zml");
  if (old) old.remove();
  const box = el("div", "zml");
  G.slice(0, n).forEach((g) => {
    const ms = g.ms.slice().sort((a, b) => a.date.localeCompare(b.date)),
      V = ms.filter((x) => x.w).length,
      D = ms.length - V;
    const it = el("div", "zg"),
      hd = el("button", "zgh");
    hd.type = "button";
    hd.setAttribute("aria-expanded", "false");
    const b = el("span", "zmb");
    b.append(
      el("b", "", g.nom),
      document.createTextNode(" · " + (g.t === "I" ? "interclubs " : "") + g.cat),
      el("span", "zgd2", g.min === g.max ? dm(g.min) : dm(g.min) + " – " + dm(g.max))
    );
    const r = el("span", "zgr"),
      dots = el("span", "zdots");
    ms.forEach((x) => dots.append(el("i", x.w ? "" : "l")));
    const rs = el("span", "zrs");
    if (V) rs.append(el("b", "zv", V + "V"));
    if (V && D) rs.append(document.createTextNode(" "));
    if (D) rs.append(el("b", "zd", D + "D"));
    r.append(dots);
    hd.append(b, r);
    const dt = el("div", "zgd");
    dt.hidden = true;
    ms.slice()
      .reverse()
      .forEach((x) => {
        const row = el("div", "zmi" + (x.w ? "" : " zl")),
          bb = el("div", "zmb"),
          sc = el("div", "zms");
        bb.append(el("b", "", dm(x.date)), document.createTextNode(" · avec " + x.par.nom));
        bb.append(el("div", "", "contre " + x.adv[0].nom + " / " + x.adv[1].nom));
        const parts = String(x.score).split(/\s+/),
          sets = (parts[0] || "").split("-").map((q) => q.match(/^(\d+)\/(\d+)/)),
          ok = sets.length && sets.every(Boolean),
          rest = parts.slice(ok ? 1 : 0).join(" ");
        if (ok) {
          const g = el("div", "zsg");
          g.style.gridTemplateColumns = "repeat(" + sets.length + ",auto)";
          // Le site donne toujours d'abord les jeux de la paire du joueur.
          const im = 1,
            io = 2;
          [im, io].forEach((k) =>
            sets.forEach((m) => {
              const me = +m[im],
                ot = +m[io],
                v = k === im ? me : ot,
                w = k === im ? me > ot : ot > me;
              g.append(el("span", w ? "w" : "", String(v)));
            })
          );
          sc.append(g);
          if (rest) sc.append(el("small", "", rest));
        } else sc.append(document.createTextNode(x.score));
        sc.append(el("small", "", x.pts + " vs " + x.ptsAdv));
        row.append(bb, sc);
        dt.append(row);
      });
    it.append(hd, dt);
    box.append(it);
  });
  if (!G.length) box.append(el("div", "sm", "Aucun match."));
  if (G.length > n) {
    const m = el("button", "zmm", "Voir plus (" + (G.length - n) + ")");
    m.type = "button";
    m.dataset.more = "1";
    box.append(m);
  }
  wrap.append(box);
  wrap.querySelectorAll(".zmc button").forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.f === f)));
}

function matchSection(MT) {
  if (!MT) return null;
  const all = [...(MT.v || []).map((x) => ({ ...x, w: 1 })), ...(MT.d || []).map((x) => ({ ...x, w: 0 }))].sort(
    (a, b) => b.date.localeCompare(a.date)
  );
  if (!all.length) return null;
  const w = el("div", "zmw");
  w.dataset.m = JSON.stringify(all);
  w.dataset.f = "all";
  w.dataset.n = "6";
  const h = el("div", "zmh"),
    c = el("div", "zmc");
  h.append(el("span", "sm", "Matchs"));
  [
    ["all", "Tous"],
    ["v", "Victoires"],
    ["d", "Défaites"],
  ].forEach(([k, t]) => {
    const b = el("button", "", t);
    b.type = "button";
    b.dataset.f = k;
    c.append(b);
  });
  h.append(c);
  w.append(h);
  matchList(w);
  return w;
}

function openStats() {
  const src = $("pstats");
  if (!src.firstChild || !app.player) return;
  const box = $("sheetbox");
  box.replaceChildren();
  const cl = el("button", "sx", "\u00d7");
  cl.type = "button";
  cl.setAttribute("aria-label", "Fermer");
  cl.onclick = closeSheet;
  const nm = fullName(String(app.player.nom).replace(/\s*\(\d+\)\s*$/, ""));
  const c = el("div", "");
  c.id = "pstats2";
  [...src.childNodes].forEach((n) => c.append(n.cloneNode(true)));
  const lp = c.querySelector(".lvp"),
    hd = el("div", "shd"),
    h3 = el("h3", "", nm);
  hd.append(h3);
  if (lp) {
    lp.remove();
    hd.append(lp);
  }
  box.classList.add("tall");
  box.append(cl, hd, c);
  $("sheet").hidden = false;
  try {
    history.pushState({ zst: 1 }, "");
  } catch {}
  const sc = c.querySelector(".zsc");
  if (sc) sc.scrollLeft = sc.scrollWidth;
}

export async function drawStats(p) {
  const box = $("pstats");
  app.statsPlayer = p;
  const paint = (r) => {
    if (app.statsPlayer !== p || !r) return;
    box.replaceChildren();
    const t = el("div", "sl");
    if (r.valeur_double != null) t.append(el("span", "lvp", String(r.valeur_double)));
    if (r.club && r.club.nom) t.append(el("span", "sm", r.club.nom));
    if (t.childNodes.length) box.append(t);
    const P = r.points,
      fm = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
    if (P && (P.md || P.tournois != null || P.interclubs != null)) {
      const pb = el("div", "zpb"),
        top = el("div", "sl");
      const big = el("span", "zbig");
      if (P.md) {
        big.append(el("b", "", fm(P.md.pts)), document.createTextNode(" pts"));
        top.append(big);
        if (P.md.rang) top.append(el("span", "zrk", "#" + P.md.rang));
      }
      if (top.childNodes.length) {
        const h = el("div", "sm", "Points MD");
        pb.append(h, top);
      }
      const T = P.tournois || 0,
        I = P.interclubs || 0,
        tot = T + I;
      if (tot > 0) {
        const bar = el("div", "zstk"),
          a1 = el("i", "zA"),
          a2 = el("i", "zB");
        a1.style.width = (T / tot) * 100 + "%";
        a2.style.width = (I / tot) * 100 + "%";
        bar.append(a1, a2);
        const lg = el("div", "zlg");
        const k1 = el("span", "sm");
        k1.append(
          el("u", "zA"),
          document.createTextNode(" Tournois : "),
          el("b", "", fm(T) + " pts"),
          document.createTextNode(" (" + Math.round((T / tot) * 100) + " %)")
        );
        const k2 = el("span", "sm");
        k2.append(
          el("u", "zB"),
          document.createTextNode(" Interclubs : "),
          el("b", "", fm(I) + " pts"),
          document.createTextNode(" (" + Math.round((I / tot) * 100) + " %)")
        );
        lg.append(k1, k2);
        pb.append(bar, lg);
      }
      if (pb.childNodes.length) box.append(pb);
      const ev = (P.events || []).filter((e) => e && e.pts > 0 && /^\d{4}-\d{2}/.test(e.date));
      if (ev.length) {
        // une barre par mois : tournois (bas) + interclubs (haut)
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
        const ms = months.slice(-24).map((k) => {
          const it = by[k] || [];
          return {
            k: k,
            items: it,
            T: it.filter((e) => e.t !== "I").reduce((a, e) => a + e.pts, 0),
            I: it.filter((e) => e.t === "I").reduce((a, e) => a + e.pts, 0),
          };
        });
        const MN = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
        const w = el("div", "zch");
        w.append(el("div", "sm", "Points par mois"));
        const NS = "http://www.w3.org/2000/svg",
          VIS = 6,
          SLOT = 53,
          W = Math.max(ms.length, VIS) * SLOT + 12,
          H = 150,
          base = 118,
          top = 26,
          mx = Math.max(...ms.map((x) => x.T + x.I));
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 " + W + " " + H);
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Points par mois");
        svg.style.width = (W / (VIS * SLOT + 12)) * 100 + "%";
        svg.style.maxWidth = "none";
        const sl = SLOT,
          bw = 30,
          det = el("div", "sm zdet");
        const mk = (n, at) => {
          const x = document.createElementNS(NS, n);
          for (const k in at) x.setAttribute(k, at[k]);
          return x;
        };
        svg.append(
          mk("line", { x1: 6, x2: W - 6, y1: base, y2: base, stroke: "currentColor", "stroke-opacity": ".25" })
        );
        let best = null;
        ms.forEach((o, i) => {
          const tot = o.T + o.I,
            x = 6 + sl * i + (sl - bw) / 2,
            g = mk("g", { style: "cursor:pointer" }),
            sc = (base - top) / mx;
          const hT = o.T ? Math.max(2, o.T * sc) : 0,
            hI = o.I ? Math.max(2, o.I * sc) : 0;
          const lab = MN[+o.k.slice(5) - 1] + (+o.k.slice(5) === 1 || i === 0 ? " " + o.k.slice(2, 4) : "");
          if (hT) g.append(mk("rect", { x: x, y: base - hT, width: bw, height: hT, rx: 2, class: "zbt" }));
          if (hI) g.append(mk("rect", { x: x, y: base - hT - hI, width: bw, height: hI, rx: 2, class: "zbi" }));
          if (!tot) g.append(mk("rect", { x: x, y: base - 2, width: bw, height: 2, class: "zbe" }));
          if (tot) {
            const v = mk("text", {
              x: x + bw / 2,
              y: base - hT - hI - 4,
              "text-anchor": "middle",
              "font-size": 11,
              "font-weight": 700,
              fill: "currentColor",
            });
            v.textContent = tot;
            g.append(v);
          }
          const d = mk("text", {
            x: x + bw / 2,
            y: base + 13,
            "text-anchor": "middle",
            "font-size": 10,
            fill: "currentColor",
            "fill-opacity": ".7",
          });
          d.textContent = lab;
          g.append(d);
          g.append(mk("rect", { x: 6 + sl * i, y: 0, width: sl, height: H, fill: "transparent" }));
          g.dataset.e = JSON.stringify({ k: o.k, T: o.T, I: o.I, items: o.items });
          svg.append(g);
          if (tot && (!best || tot >= best.tot)) best = { tot: tot, g: g, o: o };
        });
        const sc = el("div", "zsc");
        sc.append(svg);
        w.append(sc, det);
        box.append(w);
      }
    }
    if (r.doubles) {
      const V = r.doubles[0],
        D = r.doubles[1],
        n = V + D,
        w = el("div", "");
      const h = el("div", "sl");
      const lab = el("span", "sm");
      lab.append("Saison " + (r.saison || "en cours") + " : ");
      lab.append(
        el("b", "zv", V + " victoire" + (V > 1 ? "s" : "")),
        document.createTextNode(" · "),
        el("b", "zd", D + " défaite" + (D > 1 ? "s" : ""))
      );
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
      box.append(w);
    }
    const bits = [];
    const aff = r.premiere_affiliation || r.actif_depuis;
    if (aff) {
      const y = +(aff.split("/")[2] || 0),
        ya = y ? new Date().getFullYear() - y : 0;
      bits.push("affilié depuis le " + aff + (ya > 0 ? " (" + ya + " an" + (ya > 1 ? "s" : "") + ")" : ""));
    }
    if (bits.length) {
      const x = el("div", "sl");
      x.append(el("span", "sm", bits.join(" · ")));
      box.append(x);
    }
    const hh = (readJSON(LVH_KEY, {}) || {})[p.id] || [];
    if (hh.length > 1) {
      const a = hh[0],
        b = hh[hh.length - 1],
        d = b[1] - a[1];
      const x = el("div", "sl");
      x.append(
        el(
          "span",
          "sm",
          "Niveau suivi depuis le " +
            formatDayMonth(a[0]) +
            " : " +
            a[1] +
            " → " +
            b[1] +
            (d ? " (" + (d > 0 ? "+" : "") + d + ")" : "")
        )
      );
      box.append(x);
    }
    const ms = matchSection(MT);
    if (ms) box.append(ms);
    box.hidden = true;
    $("pstbtn").hidden = !box.firstChild || !app.player;
  };
  drawStats.repaint = null;
  let MT = null,
    R0;
  box.replaceChildren();
  box.hidden = true;
  $("pstbtn").hidden = true;
  try {
    const r = await getPlayer(p.id);
    R0 = r;
    recordLevel(p.id, r.valeur_double);
    const pm = (readJSON("zwap_pm", {}) || {})[p.id];
    if (pm && pm.m) MT = pm.m;
    paint(r);
    drawStats.repaint = () => {
      if (app.statsPlayer === p) paint(r);
    };
  } catch {
    return;
  }
  try {
    const pm = (readJSON("zwap_pm", {}) || {})[p.id];
    if (pm && Date.now() - pm.ts < 3 * 3600e3) return;
    const m = await api("/api/player-matches?id=" + encodeURIComponent(p.id));
    if (m) {
      const c = readJSON("zwap_pm", {}) || {};
      c[p.id] = { ts: Date.now(), m };
      writeJSON("zwap_pm", c);
      MT = m;
      if (app.statsPlayer === p) paint(R0);
    }
  } catch {}
}

export function init() {
  document.addEventListener("click", (ev) => {
    const g = ev.target.closest && ev.target.closest("#pstats2 .zch g");
    if (!g || !g.dataset.e) return;
    const w = g.closest(".zch");
    let e;
    try {
      e = JSON.parse(g.dataset.e);
    } catch {
      return;
    }
    const sv = w.querySelector("svg"),
      dt = w.querySelector(".zdet");
    if (g.querySelector("rect.zsel")) {
      sv.querySelectorAll("rect").forEach((r) => r.classList.remove("zsel"));
      dt.replaceChildren();
      return;
    }
    statSel(sv, dt, e, g);
  });
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest && ev.target.closest("#pstats2 .zmw button");
    if (!t) return;
    const w = t.closest(".zmw");
    if (t.classList.contains("zgh")) {
      const o = t.getAttribute("aria-expanded") === "true";
      t.setAttribute("aria-expanded", String(!o));
      t.nextElementSibling.hidden = o;
      return;
    }
    if (t.dataset.more) w.dataset.n = String(+w.dataset.n + 8);
    else {
      w.dataset.f = t.dataset.f;
      w.dataset.n = "6";
    }
    matchList(w);
  });
  $("pstbtn").onclick = openStats;
}
