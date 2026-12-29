// Profils enregistrés, barre du joueur, fiche d'un profil et retour à l'accueil.
import { app } from "../app-state.js";
import { getPlayerSummary, loadPlayerSummary } from "./data.js";
import { closeSheet } from "./fiche.js";
import { hideSuggestions, pickPlayer } from "./search.js";
import { showTournamentList, resetTournamentView, setPTab } from "./tournament-list.js";
import { $, el } from "../util/dom.js";
import { fullName } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

const FAV_KEY = "zwap_favs",
  LAST_KEY = "zwap_last",
  OLD_KEY = "zwap_me";

export const getFavs = () => readJSON(FAV_KEY, []);

export const setFavs = (a) => writeJSON(FAV_KEY, a);

const isFav = (id) => getFavs().some((f) => String(f.id) === String(id));

const getLast = () => readJSON(LAST_KEY, null);

export const setLast = (p) => {
  if (p && !/^\d+$/.test(p.nom || "")) writeJSON(LAST_KEY, { id: p.id, nom: p.nom });
};

export const renameFav = (p) => {
  const a = getFavs();
  a.forEach((f) => {
    if (String(f.id) === String(p.id)) f.nom = p.nom;
  });
  setFavs(a);
};

function showFiche(f) {
  $("pcard").hidden = true;
  $("tcards").hidden = true;
  $("tbar").hidden = true;
  $("tres").hidden = true;
  const box = $("pfiche");
  box.hidden = false;
  box.replaceChildren();
  const back = el("button", "tg", "\u2190 Profils");
  back.type = "button";
  back.style.cssText = "width:auto;margin:0 0 4px;padding:2px 0;text-align:left";
  back.onclick = () => {
    box.hidden = true;
    $("pcard").hidden = false;
    $("tcards").hidden = false;
    $("tres").hidden = false;
    if (app.player) showTournamentList();
    else drawFavs();
  };
  box.append(back, el("h2", "", fullName(f.nom)));
  const body = el("div", "");
  box.append(body);
  const draw = (d) => {
    body.replaceChildren();
    if (d.v != null) {
      const b = el("div", "fbig", "P" + d.v);
      body.append(b);
    }
    const rows = [
      ["Club", d.club || "\u2014"],
      ["Saison", d.saison || "\u2014"],
      ["Actif depuis", d.actif || "\u2014"],
      ["Premi\u00e8re affiliation", d.aff || "\u2014"],
      ["N\u00b0 f\u00e9d\u00e9ral", String(f.id)],
    ];
    rows.forEach((r) => {
      const k = el("div", "fk");
      k.append(el("span", "", r[0]), el("b", "", r[1]));
      body.append(k);
    });
    const go = el("button", "tg", "Voir ses tournois \u203a");
    go.type = "button";
    go.onclick = () => {
      box.hidden = true;
      $("pcard").hidden = false;
      $("tcards").hidden = false;
      $("tres").hidden = false;
      pickPlayer({ id: f.id, nom: f.nom });
    };
    body.append(go);
  };
  const c = getPlayerSummary(f.id);
  if (c) draw(c);
  else body.append(el("p", "note", "Chargement\u2026"));
  loadPlayerSummary(f.id)
    .then(draw)
    .catch(() => {
      if (!c) body.replaceChildren(el("p", "note", "Impossible de charger la fiche."));
    });
}

export function drawFavs() {
  const box = $("pfavs"),
    fs = getFavs();
  box.replaceChildren();
  box.hidden = !fs.length;
  if (!fs.length) return;
  box.append(el("small", "", "Profils enregistr\u00e9s"));
  fs.forEach((f) => {
    const row = el("div", "fr");
    const m = el("button", "fm");
    m.type = "button";
    const n = el("span", "n", fullName(f.nom));
    const lv = el("small", "", "");
    lv.hidden = true;
    m.append(n, lv);
    m.onclick = () => pickPlayer({ id: f.id, nom: f.nom });
    const i = el("button", "fi", "\u24d8");
    i.type = "button";
    i.title = i.ariaLabel = "Fiche du joueur";
    i.onclick = () => showFiche(f);
    row.append(m);
    box.append(row);
    const fill = (d) => {
      if (d && d.v != null) {
        lv.textContent = d.v;
        lv.hidden = false;
      }
    };
    fill(getPlayerSummary(f.id));
    loadPlayerSummary(f.id)
      .then(fill)
      .catch(() => {});
  });
}

export function updateProfileBar() {
  const shown = !!app.player && !/^\d+$/.test(app.player.nom || "");
  $("psearch").hidden = false; // la recherche reste en haut, au-dessus de la page du joueur
  $("pbar").hidden = !shown;
  if (!shown) $("pstbtn").hidden = true;
  if (!shown) {
    setPTab(null);
    drawFavs();
    return;
  }
  if (!$("v2").dataset.ptab) setPTab("tournois");
  const nm = fullName(String(app.player.nom).replace(/\s*\(\d+\)\s*$/, ""));
  {
    const t = $("ptitle");
    t.replaceChildren(el("b", "tn", nm));
    t.title = nm;
  }
  const fav = isFav(app.player.id),
    b = $("mebtn");
  b.setAttribute("aria-pressed", String(fav));
  b.title = b.ariaLabel = fav ? "Retirer des profils enregistr\u00e9s" : "Enregistrer ce profil";
  b.onclick = () => {
    const a = getFavs().filter((f) => String(f.id) !== String(app.player.id));
    if (!fav) a.push({ id: app.player.id, nom: app.player.nom });
    setFavs(a);
    updateProfileBar();
  };
}

export function goHome() {
  app.player = null;
  resetTournamentView();
  $("tpl").value = "";
  hideSuggestions();
  $("psearch").hidden = false;
  $("pbar").hidden = true;
  $("pstbtn").hidden = true;
  setPTab(null);
  app.statsPlayer = null;
  drawFavs();
}

export function init() {
  // ancien profil unique -> liste de profils
  const old = readJSON(OLD_KEY, null);
  if (old && !getFavs().length) setFavs([{ id: old.id, nom: old.nom }]);
  if (old && !getLast()) writeJSON(LAST_KEY, { id: old.id, nom: old.nom });

  // Le logo en haut à gauche ramène à l'accueil (onglet Joueur, page de recherche).

  const h = document.querySelector("header h1");
  h.setAttribute("role", "button");
  h.tabIndex = 0;
  h.setAttribute("aria-label", "ZWAP \u2013 retour \u00e0 l\u2019accueil");
  h.style.cursor = "pointer";
  const home = () => {
    closeSheet();
    if ($("t2").getAttribute("aria-selected") !== "true") $("t2").click();
    if (app.player || !$("tbar").hidden || !$("pfiche").hidden) {
      $("pfiche").hidden = true;
      $("tres").hidden = false;
      goHome();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  h.onclick = home;
  h.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      home();
    }
  };

  drawFavs();
}
