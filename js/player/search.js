// Recherche d'un joueur (suggestions) et choix d'un joueur.
import { api } from "../api.js";
import { app } from "../app-state.js";
import { getPlayer } from "./data.js";
import { renameFav, setLast, updateProfileBar } from "./favs.js";
import { drawStats } from "./stats.js";
import { resetTournamentView, setFilter, setPTab } from "./tournament-list.js";
import { showLoading, showMessage } from "../tournament/detail.js";
import {
  briefGet,
  loadInfos,
  periodOf,
  tournamentInfo,
  infoFromBrief,
  staleInfos,
  periodById,
} from "../tournament/info.js";
import { $, el } from "../util/dom.js";
import { fullName } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

let sugSeq = 0,
  sugTimer = null;

export function hideSuggestions() {
  $("tsug").hidden = true;
}

function showSug(items, msg) {
  const b = $("tsug");
  b.replaceChildren();
  if (msg) b.append(el("p", "", msg));
  items.forEach((p) => {
    const x = el("button", "", fullName(p.nom) + " (" + p.id + ")");
    x.type = "button";
    x.onclick = () => pickPlayer(p);
    b.append(x);
  });
  b.hidden = false;
}

// opts.force : nouvelle étape dans l'historique même depuis un tournoi ou un joueur déjà ouvert (bouton « Chercher ce joueur »),
// pour que « retour » ramène à la page d'où l'on vient. opts.noPush : on restaure une page déjà dans l'historique.
// L'état d'historique garde le joueur affiché (pl) : « retour » peut ainsi le remettre.
export async function pickPlayer(p, opts = {}) {
  if (!opts.noPush) {
    const st = history.state,
      state = { zp: 1, pl: { id: p.id, nom: p.nom } };
    try {
      if (opts.force || !(st && (st.zp || st.zt))) history.pushState(state, "");
      else if (st.zp) history.replaceState(state, "");
    } catch {}
  }
  app.player = p;
  $("tpl").value = ""; // le nom est déjà sur la fiche, juste en dessous : la recherche reste vide pour en chercher un autre
  hideSuggestions();
  resetTournamentView();
  setPTab("tournois"); // un nouveau joueur s'ouvre sur ses tournois
  if (/^\d+$/.test(p.nom || "")) {
    getPlayer(p.id)
      .then((x) => {
        if (x && x.nom && app.player === p) {
          p.nom = x.nom;
          setLast(p);
          renameFav(p);
          updateProfileBar();
        }
      })
      .catch(() => {});
  } else setLast(p);
  updateProfileBar();
  drawStats(p);
  const show = (keep, partial) => {
    app.playerTournaments.forEach((t) => {
      // liste partielle : un tournoi dont on n'a pas encore les dates n'est pas encore classé
      if (partial && !tournamentInfo[t.id]) delete periodById[t.id];
      else periodById[t.id] = periodOf(tournamentInfo[t.id] || {}) || "passe";
    });
    const first =
      ["cours", "venir", "passe"].find((f) => app.playerTournaments.some((t) => periodById[t.id] === f)) || "cours";
    setFilter(keep && app.playerTournaments.some((t) => periodById[t.id] === app.period) ? app.period : first);
    // Si un tournoi est déjà ouvert (on a touché une carte pendant que la liste se mettait à jour en arrière-plan),
    // on ne vide pas la zone : elle contient le Z de chargement de ce tournoi.
    if ($("tbar").hidden) $("tres").replaceChildren();
    $("tsel-box").hidden = false;
  };
  // Liste déjà vue : on l'affiche tout de suite, puis on la met à jour en arrière-plan.
  let shown = false;
  const cl = (readJSON("zwap_ptl", {}) || {})[p.id];
  if (cl && cl.list && cl.list.length) {
    app.playerTournaments = cl.list.slice(0, 80);
    let all = true;
    app.playerTournaments.forEach((t) => {
      if (!tournamentInfo[t.id]) {
        const x = briefGet(t.id);
        if (x) tournamentInfo[t.id] = infoFromBrief(x);
        else {
          const y = briefGet(t.id, true);
          if (y) {
            tournamentInfo[t.id] = infoFromBrief(y);
            staleInfos[t.id] = 1;
          } else all = false;
        }
      }
    });
    if (all) {
      show(false);
      shown = true;
    }
  }
  if (!shown) showLoading("Je cherche les tournois\u2026");
  try {
    const r = await api("/api/player-tournaments?id=" + p.id);
    if (app.player !== p) return;
    if (!r.tournois.length) {
      if (!shown) showMessage("Aucun tournoi trouv\u00e9 pour ce joueur.");
      return;
    }
    {
      const m = readJSON("zwap_ptl", {}) || {};
      m[p.id] = { list: r.tournois.slice(0, 80), ts: Date.now() };
      const ks = Object.keys(m);
      if (ks.length > 30)
        ks.sort((a, b) => m[a].ts - m[b].ts)
          .slice(0, ks.length - 20)
          .forEach((k) => delete m[k]);
      writeJSON("zwap_ptl", m);
      if (drawStats.repaint) drawStats.repaint();
    }
    app.playerTournaments = r.tournois.slice(0, 80);
    // Les tournois dont on connaît déjà les dates s'affichent dès le premier lot lu ; la liste se complète ensuite.
    let picked = false;
    const mark = () => (picked = true); // la personne a choisi un filtre pendant le chargement : on le garde
    $("tchips").addEventListener("click", mark);
    const progress = (done, total) => {
      if (app.player !== p || shown || !$("tbar").hidden) return; // un tournoi est ouvert : on n'y touche pas
      show(picked, true);
      if (done < total) {
        const note = el("p", "", "Je charge les autres tournois\u2026 " + done + "/" + total);
        note.style.cssText = "text-align:center;opacity:.7;font-size:13px";
        $("tres").replaceChildren(note);
      }
    };
    try {
      await loadInfos(app.playerTournaments, p, shown, progress);
    } finally {
      $("tchips").removeEventListener("click", mark);
    }
    if (app.player !== p) return;
    show(shown || picked);
  } catch (e) {
    if (app.player === p && !shown) showMessage(e.message);
  }
}

// Grand écran (PC) : la recherche de joueur est dans la barre du haut, toujours visible (voir css/layout.css).
const WIDE = "(min-width: 1000px)";
const isWide = () => typeof matchMedia === "function" && matchMedia(WIDE).matches;

function placeSearch() {
  const box = $("tpl").closest(".sug"),
    home = $("psearch").querySelector(".frm"),
    top = $("topsearch");
  if (!box || !home || !top) return;
  const dest = isWide() ? top : home;
  if (box.parentNode !== dest) dest.appendChild(box);
  $("tpl").placeholder = isWide() ? "Rechercher un joueur (nom ou n° d’affiliation)" : "nom ou n° d’affiliation";
}

export function init() {
  placeSearch();
  if (typeof matchMedia === "function") {
    const mq = matchMedia(WIDE);
    if (mq.addEventListener) mq.addEventListener("change", placeSearch);
    else if (mq.addListener) mq.addListener(placeSearch);
  }
  $("tpl").oninput = () => {
    // sur PC, le joueur affiché reste à l'écran pendant qu'on en cherche un autre (il est remplacé au choix)
    if (!isWide() || !app.player) {
      app.player = null;
      updateProfileBar();
      resetTournamentView();
    }
    clearTimeout(sugTimer);
    const q = $("tpl").value.trim();
    if (q.length < 3) {
      hideSuggestions();
      return;
    }
    sugTimer = setTimeout(async () => {
      if (/^\d{6,}$/.test(q)) {
        pickPlayer({ id: q, nom: q });
        return;
      }
      if (/^\d+$/.test(q)) return;
      const n = ++sugSeq;
      try {
        const r = await api("/api/search?q=" + encodeURIComponent(q));
        if (n !== sugSeq) return;
        showSug(r.joueurs, r.joueurs.length ? "" : "Aucun joueur trouvé");
      } catch {}
    }, 200);
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".sug")) hideSuggestions();
  });
}
