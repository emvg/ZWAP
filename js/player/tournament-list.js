// Liste des tournois du joueur choisi : cartes, filtres, ouverture d'un tournoi, bouton retour.
import { app } from "../app-state.js";
import { goHome } from "./favs.js";
import { takeAfterClose } from "./fiche.js";
import { pickPlayer } from "./search.js";
import { loadTournament } from "../tournament/detail.js";
import { tournamentInfo, tournamentLabel, periodById, tournamentUrl } from "../tournament/info.js";
import { $, el } from "../util/dom.js";
import { dateNumber, formatDateRange } from "../util/format.js";

function drawCards() {
  const box = $("tcards");
  box.replaceChildren();
  const key = (t) => dateNumber((tournamentInfo[t.id] || {}).debut) || 0;
  const shown = app.playerTournaments
    .filter((t) => periodById[t.id] === app.period)
    .sort((a, b) => (app.period === "passe" ? key(b) - key(a) : key(a) - key(b)));
  if (!shown.length) {
    box.append(el("p", "", "Aucun tournoi dans cette cat\u00e9gorie."));
    return;
  }
  shown.forEach((t) => {
    const i = tournamentInfo[t.id] || {},
      c = el("button", "team tcard"),
      l = el("div", ""),
      d = formatDateRange(i.debut, i.fin);
    c.type = "button";
    l.append(el("div", "", tournamentLabel(t.id)));
    if (d) l.append(el("small", "", d));
    c.append(l, el("span", "tgo", "\u203a"));
    c.onclick = () => openT(t.id);
    box.append(c);
  });
}

export function setFilter(f) {
  app.period = f;
  document.querySelectorAll("#tchips button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.f === f));
  drawCards();
}

export function showTournamentList() {
  app.searchRun++;
  app.tournamentResult = null;
  $("tres").replaceChildren();
  $("pcard").hidden = false;
  $("tbar").hidden = true;
  $("tcards").hidden = false;
}

function openT(id, push = true) {
  $("pcard").hidden = true;
  $("tcards").hidden = true;
  $("tbar").hidden = false;
  // Titre du tournoi + petite flèche vers sa page sur le site de la fédération, juste à côté du nom.
  const lk = el("a", "tlk", "\u2197");
  lk.href = tournamentUrl(id);
  lk.target = "_blank";
  lk.rel = "noopener";
  lk.title = "Ouvrir la page du tournoi";
  lk.setAttribute("aria-label", "Ouvrir la page du tournoi");
  $("tbtitle").replaceChildren(document.createTextNode(tournamentLabel(id) + "\u00a0"), lk);
  if (push) {
    try {
      history.pushState({ zt: id, pl: app.player ? { id: app.player.id, nom: app.player.nom } : null }, "");
    } catch {}
  }
  window.scrollTo(0, 0);
  loadTournament(id);
}

export function resetTournamentView() {
  app.searchRun++;
  app.tournamentResult = null;
  app.playerTournaments = [];
  $("tres").replaceChildren();
  $("tsel-box").hidden = true;
  $("tcards").replaceChildren();
  $("tcards").hidden = false;
  $("pcard").hidden = false;
  $("tbar").hidden = true;
}

export function init() {
  document.querySelectorAll("#tchips button").forEach((b) => (b.onclick = () => setFilter(b.dataset.f)));
  $("tback").onclick = () => {
    if (history.state && history.state.zt) history.back();
    else showTournamentList();
  };
  window.addEventListener("popstate", (e) => {
    if (app.ignoreNextPop) {
      app.ignoreNextPop = false;
      return;
    }
    if (!$("sheet").hidden) {
      $("sheet").hidden = true;
      $("sheetbox").classList.remove("tall");
      const back = takeAfterClose();
      if (back) back(); // ex. liste des poules ouverte avant la fiche d'un joueur
      return;
    }
    // « retour » après « Chercher ce joueur » : on remet le joueur qu'on regardait avant (pl), puis sa page (tournoi ou liste).
    const other = (pl) => pl && (!app.player || String(app.player.id) !== String(pl.id));
    if (e.state && e.state.zt) {
      if (other(e.state.pl)) pickPlayer(e.state.pl, { noPush: true });
      if (app.player && tournamentInfo[e.state.zt]) openT(e.state.zt, false);
    } else if (e.state && e.state.zp) {
      if (other(e.state.pl)) pickPlayer(e.state.pl, { noPush: true });
      else if (!$("tbar").hidden) showTournamentList();
    } else if (app.player) goHome();
  });
}
