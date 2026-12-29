// Liste des tournois du joueur choisi : cartes, filtres, ouverture d'un tournoi, bouton retour.
import { app } from "../app-state.js";
import { goHome } from "./favs.js";
import { takeAfterClose } from "./fiche.js";
import { playerMatchGroups } from "./stats.js";
import { pickPlayer } from "./search.js";
import { loadTournament } from "../tournament/detail.js";
import { tournamentInfo, tournamentLabel, periodById, tournamentUrl } from "../tournament/info.js";
import { $, el } from "../util/dom.js";
import { dateNumber, formatDateRange, shortName } from "../util/format.js";

// Grand écran (PC) : la liste des tournois reste à gauche et le tournoi ouvert s'affiche à droite (voir css/layout.css).
const WIDE = "(min-width: 1000px)";
const isWide = () => typeof matchMedia === "function" && matchMedia(WIDE).matches;
let openId = null; // tournoi ouvert (pour le marquer dans la liste)

function markOpen() {
  document
    .querySelectorAll("#tcards .tcard")
    .forEach((c) =>
      c.dataset.id === String(openId) ? c.setAttribute("aria-current", "true") : c.removeAttribute("aria-current")
    );
}

// Sur PC, la liste reste visible pendant qu'un tournoi est ouvert ; sur téléphone, le tournoi la remplace.
function placeList() {
  const open = !$("tbar").hidden;
  $("pcard").hidden = open && !isWide();
  $("tcards").hidden = open && !isWide();
}

// ---- page du joueur : onglets Aperçu / Tournois / Points -----------------------------------------------------
// L'onglet affiché est noté sur #v2 (data-ptab) ; la feuille de style montre ou cache les blocs en conséquence
// (voir css/player.css), sans toucher aux attributs « hidden » gérés ailleurs.
export function setPTab(t) {
  const v = $("v2");
  if (!t) delete v.dataset.ptab;
  else v.dataset.ptab = t;
  document
    .querySelectorAll("#ptabs button")
    .forEach((b) => b.setAttribute("aria-selected", String(!!t && b.dataset.t === t)));
}

// ---- liste des tournois du joueur : en cours, à venir, puis passés (une seule liste, sans filtre) --------------
const PAST_SHOWN = 10; // tournois passés montrés d'abord (« Plus de tournois » pour le reste)
let showAllPast = false;
let dots = { pid: null, groups: null }; // résultats du joueur, pour les points victoire / défaite

function card(id, live) {
  const i = tournamentInfo[id] || {},
    c = el("button", "team tcard" + (live ? " tlive" : "")),
    l = el("div", ""),
    d = formatDateRange(i.debut, i.fin);
  c.type = "button";
  c.dataset.id = String(id);
  if (live) l.append(el("span", "ttag", "En cours"));
  l.append(el("div", "", tournamentLabel(id)));
  if (d) l.append(el("small", "", d));
  c.append(l, el("span", "tdots"), el("span", "tgo", "\u203a"));
  c.onclick = () => openT(id);
  return c;
}

// Résultats d'un tournoi : les matchs du joueur joués pendant les jours du tournoi, hors interclubs ; si plusieurs
// groupes tombent sur ces jours, ceux dont le club porte le même nom. Un groupe de matchs ne sert qu'à un tournoi.
const iso = (n) => (n ? String(n).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") : "");
const norm = (x) =>
  String(x || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
function resultsFor(id, groups, used) {
  const i = tournamentInfo[id] || {},
    a = dateNumber(i.debut),
    b = dateNumber(i.fin) || a;
  if (!a) return [];
  const from = new Date(iso(a) + "T12:00:00Z").getTime(),
    to = new Date(iso(b) + "T12:00:00Z").getTime(),
    inside = groups.filter((g) => {
      if (g.t === "I" || used.has(g)) return false;
      const lo = Date.parse(g.min + "T12:00:00Z"),
        hi = Date.parse(g.max + "T12:00:00Z");
      return hi >= from && lo <= to;
    });
  const club = norm(i.club_nom),
    same = inside.filter((g) => club && (norm(g.nom).includes(club) || club.includes(norm(g.nom))));
  const pick = same.length ? same : inside.length === 1 ? inside : [];
  pick.forEach((g) => used.add(g));
  return pick.flatMap((g) => g.ms);
}

function paintDots() {
  if (!dots.groups || !app.player || dots.pid !== app.player.id) return;
  const used = new Set();
  document.querySelectorAll("#tcards .tcard[data-id]").forEach((c) => {
    const box = c.querySelector(".tdots");
    if (!box) return;
    box.replaceChildren();
    resultsFor(c.dataset.id, dots.groups, used)
      .slice()
      .sort((x, y) => x.date.localeCompare(y.date))
      .forEach((m) => box.append(el("i", m.w ? "" : "l")));
  });
}

function loadDots() {
  if (!app.player) return;
  const pid = app.player.id;
  if (dots.pid === pid) return paintDots();
  dots = { pid, groups: null };
  playerMatchGroups(pid)
    .then((G) => {
      if (dots.pid !== pid) return;
      dots.groups = G;
      paintDots();
    })
    .catch(() => {});
}

function drawCards() {
  const box = $("tcards");
  box.replaceChildren();
  const key = (t) => dateNumber((tournamentInfo[t.id] || {}).debut) || 0,
    of = (f) => app.playerTournaments.filter((t) => periodById[t.id] === f),
    cours = of("cours").sort((a, b) => key(a) - key(b)),
    venir = of("venir").sort((a, b) => key(a) - key(b)),
    passe = of("passe").sort((a, b) => key(b) - key(a));
  if (!cours.length && !venir.length && !passe.length) {
    if (app.playerTournaments.length) box.append(el("p", "", "Aucun tournoi pour le moment."));
    return;
  }
  cours.forEach((t) => box.append(card(t.id, true)));
  if (venir.length) {
    box.append(el("h4", "tsec", "\u00c0 venir"));
    venir.forEach((t) => box.append(card(t.id, false)));
  }
  if (passe.length) {
    box.append(el("h4", "tsec", "Pass\u00e9s"));
    (showAllPast ? passe : passe.slice(0, PAST_SHOWN)).forEach((t) => box.append(card(t.id, false)));
    if (!showAllPast && passe.length > PAST_SHOWN) {
      const more = el("button", "tg", "Plus de tournois (" + (passe.length - PAST_SHOWN) + ")");
      more.type = "button";
      more.onclick = () => {
        showAllPast = true;
        drawCards();
      };
      box.append(more);
    }
  }
  markOpen();
  loadDots();
}

export function setFilter(f) {
  app.period = f;
  document.querySelectorAll("#tchips button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.f === f));
  drawCards();
}

export function showTournamentList() {
  openId = null;
  markOpen();
  app.searchRun++;
  app.tournamentResult = null;
  $("tres").replaceChildren();
  $("pcard").hidden = false;
  $("tbar").hidden = true;
  $("tcards").hidden = false;
}

function openT(id, push = true) {
  $("tbar").hidden = false;
  placeList();
  openId = id;
  markOpen();
  // Titre du tournoi + petite flèche vers sa page sur le site de la fédération, juste à côté du nom.
  const lk = el("a", "tlk", "\u2197");
  lk.href = tournamentUrl(id);
  lk.target = "_blank";
  lk.rel = "noopener";
  lk.title = "Ouvrir la page du tournoi";
  lk.setAttribute("aria-label", "Ouvrir la page du tournoi");
  $("tbtitle").replaceChildren(document.createTextNode(tournamentLabel(id) + "\u00a0"), lk);
  $("tback").textContent = "\u2190 " + (app.player ? shortName(app.player.nom) : "Tournois");
  if (push) {
    try {
      history.pushState({ zt: id, pl: app.player ? { id: app.player.id, nom: app.player.nom } : null }, "");
    } catch {}
  }
  window.scrollTo(0, 0);
  loadTournament(id);
}

export function resetTournamentView() {
  openId = null;
  app.searchRun++;
  app.tournamentResult = null;
  app.playerTournaments = [];
  $("tres").replaceChildren();
  showAllPast = false;
  $("tsel-box").hidden = true;
  $("tcards").replaceChildren();
  $("tcards").hidden = false;
  $("pcard").hidden = false;
  $("tbar").hidden = true;
}

export function init() {
  document.querySelectorAll("#tchips button").forEach((b) => (b.onclick = () => setFilter(b.dataset.f)));
  document.querySelectorAll("#ptabs button").forEach((b) => (b.onclick = () => setPTab(b.dataset.t)));
  // fenêtre agrandie / rétrécie (PC) : on remet la liste ou on la cache, selon la place
  if (typeof matchMedia === "function") {
    const mq = matchMedia(WIDE);
    const onChange = () => {
      if (!$("tbar").hidden && $("pfiche").hidden) placeList();
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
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
