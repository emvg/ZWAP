// Fenêtre « Fiche adverse » (et fermeture des fenêtres).
import { app } from "../app-state.js";
import { cfg, compute } from "../calc.js";
import { getPlayer } from "./data.js";
import { pairKey } from "../tournament/model.js";
import { $, el } from "../util/dom.js";
import { fullName, shortName } from "../util/format.js";

export function playerLines(p, lv) {
  const w = el("div", "pls");
  (p && p.joueurs.length ? p.joueurs : [{ nom: "\u2014" }]).forEach((j) => {
    const l = el("div", "pn2");
    l.append(el("span", "", shortName(j.nom)));
    const v = lv(j);
    if (v != null) l.append(el("b", "lv", String(v)));
    w.append(l);
  });
  return w;
}

export function closeSheet() {
  const was = !$("sheet").hidden;
  $("sheet").hidden = true;
  $("sheetbox").classList.remove("tall");
  if (was && history.state && history.state.zst) {
    app.ignoreNextPop = true;
    try {
      history.back();
    } catch {
      app.ignoreNextPop = false;
    }
  }
}

export function openOpponentSheet(opp, x) {
  const box = $("sheetbox");
  box.replaceChildren();
  box.classList.remove("tall");
  const cl = el("button", "sx", "\u00d7");
  cl.type = "button";
  cl.setAttribute("aria-label", "Fermer");
  cl.onclick = closeSheet;
  box.append(cl, el("h3", "", "Fiche adverse"));
  opp.joueurs.forEach((j) => {
    const c = el("div", "fp"),
      top = el("div", "fpt");
    top.append(el("span", "", fullName(j.nom)));
    const rt = el("div", "fpr"),
      v = x.lv(j);
    if (v != null) rt.append(el("b", "lv", String(v)));
    if (j.id) {
      const lk = el("a", "", "\u2197");
      lk.href = "https://player-padel.tppwb.be/Players/Detail/" + j.id;
      lk.target = "_blank";
      lk.rel = "noopener";
      lk.title = "Ouvrir la fiche du joueur";
      lk.setAttribute("aria-label", "Ouvrir la fiche du joueur");
      rt.append(lk);
    }
    top.append(rt);
    const sub = el("div", "fps");
    sub.textContent = j.id ? "Chargement\u2026" : "";
    c.append(top, sub);
    box.append(c);
    if (!j.id) return;
    getPlayer(j.id)
      .then((r) => {
        const L = [];
        if (r.club && r.club.nom) L.push(r.club.nom);
        const aff = r.premiere_affiliation || r.actif_depuis;
        if (aff) L.push("Affilié depuis le " + aff);
        if (r.doubles) {
          const sv = el("div", "");
          sv.append("Saison " + (r.saison || "en cours") + " ");
          const TH = {
            up: "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
            down: "M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z",
          };
          const ic = (cls, lab, n) => {
            const NS = "http://www.w3.org/2000/svg",
              i = document.createElementNS(NS, "svg");
            i.setAttribute("viewBox", "0 0 24 24");
            i.setAttribute("role", "img");
            i.setAttribute("aria-label", lab);
            const t = document.createElementNS(NS, "title");
            t.textContent = lab;
            const pa = document.createElementNS(NS, "path");
            pa.setAttribute("d", TH[cls.replace("fa-thumbs-", "")]);
            i.append(t, pa);
            const w = el("span", "ic");
            w.append(i, String(n));
            return w;
          };
          sv.append(ic("fa-thumbs-up", "Victoires", r.doubles[0]), ic("fa-thumbs-down", "Défaites", r.doubles[1]));
          L.push(sv);
        }
        sub.replaceChildren(...L.map((x) => (typeof x === "string" ? el("div", "", x) : x)));
      })
      .catch(() => {
        sub.textContent = "";
      });
  });
  const g = el("div", "kvs"),
    kv = (a, b) => {
      const r = el("div", "kv");
      r.append(el("span", "", a), el("b", "", b));
      g.append(r);
    };
  const ro = x.R(opp),
    mine = x.mine;
  if (mine != null && ro != null) kv("Chances de gagner", Math.round(compute(mine, ro, cfg).E * 100) + "%");
  const st = (x.teams.find((e) => pairKey(e) === pairKey(opp)) || {}).statistiques || {};
  if (+st.J > 0) {
    kv("Poule : victoires \u2013 d\u00e9faites", (st.V || 0) + " \u2013 " + (st.D || 0));
    kv("Sets", (st.SG || 0) + " \u2013 " + (st.SP || 0));
    kv("Jeux", (st.JG || 0) + " \u2013 " + (st.JP || 0));
  }
  box.append(g);
  $("sheet").hidden = false;
}

export function init() {
  $("sbg").onclick = closeSheet;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheet();
  });
}
