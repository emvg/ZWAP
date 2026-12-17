// Noms de joueurs touchables (ils ouvrent la fiche joueur, voir stats.js) et fermeture des fenêtres.
import { app } from "../app-state.js";
import { $, el } from "../util/dom.js";
import { fullName, shortName } from "../util/format.js";

// Bouton « nom de joueur » : cls = classe de mise en forme, onPick(j) est appelé au toucher.
export function playerButton(cls, j, onPick) {
  const b = el("button", cls + " tapn");
  b.type = "button";
  b.setAttribute("aria-label", "Fiche de " + fullName(j.nom));
  b.onclick = () => onPick(j);
  return b;
}

// Les joueurs d'une paire, un par ligne (nom + niveau). Avec onPick, chaque nom ouvre la fiche du joueur.
export function playerLines(p, lv, onPick) {
  const w = el("div", "pls");
  (p && p.joueurs.length ? p.joueurs : [{ nom: "\u2014" }]).forEach((j) => {
    const l = onPick && j.id ? playerButton("pn2", j, onPick) : el("div", "pn2");
    l.append(el("span", "", shortName(j.nom)));
    const v = lv(j);
    if (v != null) l.append(el("b", "lv", String(v)));
    w.append(l);
  });
  return w;
}

// Une fenêtre ouverte depuis une autre (ex. un joueur touché dans la liste des poules) peut demander à rouvrir la précédente à sa fermeture.
let afterClose = null;
export function afterSheetClose(fn) {
  afterClose = fn || null;
}

// Le « retour » du navigateur ferme la fenêtre sans passer par closeSheet : il récupère lui-même la fenêtre à rouvrir.
export function takeAfterClose() {
  const fn = afterClose;
  afterClose = null;
  return fn;
}

export function closeSheet() {
  const was = !$("sheet").hidden,
    fn = was ? afterClose : null;
  afterClose = null;
  $("sheet").hidden = true;
  $("sheetbox").classList.remove("tall");
  const needBack = was && history.state && history.state.zst;
  if (needBack) {
    app.ignoreNextPop = true;
    try {
      history.back();
    } catch {
      app.ignoreNextPop = false;
    }
  }
  if (fn) afterPop(needBack, fn);
}

// Exécute fn une fois le « retour » de l'historique terminé (sinon les deux gestes d'historique se mélangent).
function afterPop(needBack, fn) {
  if (!needBack) return fn();
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", go);
    fn();
  };
  window.addEventListener("popstate", go);
  setTimeout(go, 400);
}

// Ferme la fenêtre puis exécute fn (la fenêtre précédente éventuelle n'est pas rouverte).
export function closeSheetThen(fn) {
  const needBack = !$("sheet").hidden && history.state && history.state.zst;
  afterClose = null;
  closeSheet();
  afterPop(needBack, fn);
}

export function init() {
  $("sbg").onclick = closeSheet;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheet();
  });
}
