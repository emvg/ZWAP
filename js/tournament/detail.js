// Résultat d'un tournoi pour le joueur choisi : adversaires, poule, tableau, probabilités.
import { API_URL, api } from "../api.js";
import { app } from "../app-state.js";
import { cfg, compute, formatPts } from "../calc.js";
import { getPlayers } from "../player/data.js";
import { playerButton, playerLines } from "../player/fiche.js";
import { openPoolsSheet } from "./pools.js";
import { openPlayerSheet } from "../player/stats.js";
import { tournamentInfo, periodById, tournamentLabel, tournamentUrl } from "./info.js";
import { anyScore, bracketModel, flipScore, pairNames, pairKey, scoreWinner } from "./model.js";
import { tree } from "./tree.js";
import { addToCalendar } from "../util/calendar.js";
import { $, el } from "../util/dom.js";
import { formatDateRange, formatPercent, shortName } from "../util/format.js";
import { readJSON, writeJSON } from "../util/storage.js";

// ---- ajout à l'agenda du téléphone ----------------------------------------------------------------------------
// Un match de la paire (avec son horaire) -> événement d'agenda.
function matchEvent(m, myIds) {
  const id = app.tournamentResult.id,
    i = tournamentInfo[id] || {},
    isMe = (p) => !!p && p.joueurs.some((j) => myIds.has(String(j.id))),
    first = isMe(m.paire_1),
    opp = first ? m.paire_2 : m.paire_1;
  return {
    uid:
      id +
      "-" +
      (m.horaire || "").replace(/\D/g, "") +
      "-" +
      (opp ? pairNames(opp).replace(/\W/g, "").slice(0, 24) : "x"),
    title: "Padel \u00b7 " + (i.nom || "Tournoi") + (m.tour ? " (" + m.tour + ")" : ""),
    start: m.horaire,
    minutes: 90,
    place: i.club_nom || "",
    details: (opp ? "Contre " + pairNames(opp) + "\n" : "") + tournamentUrl(id),
  };
}

// Matchs à venir de la paire qui ont un horaire (poule + tableau).
function upcomingEvents(t) {
  const myIds = new Set(t.paire.joueurs.map((j) => String(j.id))),
    isMe = (p) => !!p && p.joueurs.some((j) => myIds.has(String(j.id))),
    all = [...((t.poule_info && t.poule_info.matchs) || [])];
  ((t.tableau_info && t.tableau_info.rounds) || []).forEach((r) => (r.matchs || []).forEach((m) => m && all.push(m)));
  return all
    .filter((m) => m.horaire && !m.score && (isMe(m.paire_1) || isMe(m.paire_2)))
    .map((m) => matchEvent(m, myIds));
}

// Bouton « 📅 12/12/2026 10:00 » sous un match : ajoute ce match à l'agenda.
function calendarButton(m, t) {
  const b = el("button", "calbtn", "\ud83d\udcc5 " + m.horaire + " \uff0b");
  b.type = "button";
  b.title = "Ajouter ce match à l'agenda";
  b.setAttribute("aria-label", "Ajouter ce match à l'agenda");
  b.onclick = (e) => {
    e.stopPropagation();
    addToCalendar("padel-match.ics", [matchEvent(m, new Set(t.paire.joueurs.map((j) => String(j.id))))]);
  };
  return b;
}

export function drawTournament() {
  const out = $("tres");
  if (!app.tournamentResult) return;
  out.replaceChildren();
  const t = app.tournamentResult.t,
    R = app.tournamentResult.R,
    mine = R(t.paire);
  const head = el("div", "team me");
  const i = tournamentInfo[app.tournamentResult.id] || {},
    dr = formatDateRange(i.debut, i.fin),
    chips = el("div", "chips2");
  const chip = (x, c) => chips.append(el("span", "chp" + (c ? " " + c : ""), x));
  chip(t.categorie.nom, "cat");
  // S'il y a plusieurs poules, la pastille de ma poule ouvre une fenêtre pour consulter les autres (rien de plus sur l'écran).
  const pools = (t.poules || []).filter((q) => q.equipes && q.equipes.length);
  if (pools.length > 1) {
    const pb = el("button", "chp pool", t.poule + " \u25be"),
      ids = new Set(t.paire.joueurs.map((j) => String(j.id)));
    pb.type = "button";
    pb.title = "Voir les autres poules";
    pb.setAttribute("aria-label", "Voir les autres poules");
    pb.onclick = () =>
      openPoolsSheet(
        pools,
        (p) => !!p && p.joueurs.some((j) => ids.has(String(j.id))),
        (j) => (typeof j.valeur === "number" ? j.valeur : (app.tournamentResult.vals || {})[j.id]),
        app.tournamentResult.id
      );
    chips.append(pb);
  } else chip(t.poule);
  if (dr && app.tournamentResult.mode !== "passe") {
    // Toucher les dates : ajoute à l'agenda les matchs à venir qui ont un horaire, sinon la période du tournoi.
    const cb = el("button", "chp cal", "📅 " + dr + " \uff0b");
    cb.type = "button";
    cb.title = "Ajouter à l'agenda";
    cb.setAttribute("aria-label", "Ajouter à l'agenda");
    cb.onclick = () => {
      const ev = upcomingEvents(t);
      addToCalendar(
        "padel-tournoi.ics",
        ev.length
          ? ev
          : [
              {
                uid: app.tournamentResult.id + "-" + i.debut,
                title: "Padel \u00b7 " + tournamentLabel(app.tournamentResult.id).replace(/ \(\d+\)$/, ""),
                day: [i.debut, i.fin],
                place: i.club_nom || "",
                details: tournamentUrl(app.tournamentResult.id),
              },
            ]
      );
    };
    chips.append(cb);
  } else if (dr) chip("📅 " + dr);
  const duo = el("div", "duo");
  t.paire.joueurs.forEach((j) => {
    const v = typeof j.valeur === "number" ? j.valeur : (app.tournamentResult.vals || {})[j.id],
      c = j.id
        ? playerButton("pl2", j, (x) =>
            openPlayerSheet({ id: x.id, nom: x.nom }, { preview: true, tournament: app.tournamentResult.id })
          )
        : el("div", "pl2");
    c.append(el("span", "", shortName(j.nom)));
    if (v != null) c.append(el("b", "", String(v)));
    duo.append(c);
  });
  app.tournamentResult.chips = chips;
  if (!(app.tournamentResult.mode !== "passe" && t.poule_info)) {
    head.append(chips, duo);
    out.append(head);
  }
  if (t.poule_info || t.tableau_info) {
    drawProgress(out, t, R);
    return;
  }
  out.append(el("p", "", t.poule + " \u2013 adversaires"));
  let sep = false;
  const anyDirect = t.adversaires.some((p) => p.direct);
  t.adversaires.forEach((p) => {
    if (anyDirect && !p.direct && !sep) {
      sep = true;
      out.append(el("p", "", "Autres paires du tableau"));
    }
    const r = R(p),
      card = el("div", "team opp"),
      left = el("div");
    left.append(
      el("div", "", pairNames(p)),
      el(
        "small",
        "",
        (r == null ? "Niveau indisponible" : Math.round(r) + " pts") + (p.direct && p.tour ? " – " + p.tour : "")
      )
    );
    card.append(left);
    if (mine != null && r != null) {
      const c = compute(mine, r, cfg),
        right = el("div"),
        s = el("div", "mini");
      right.style.textAlign = "right";
      s.append(el("span", "w", formatPts(c.win)), " / ", el("span", "l", formatPts(c.loss)));
      right.append(el("b", "", Math.round(c.E * 100) + "%"), s);
      card.append(right);
    }
    out.append(card);
  });
}

export const showMessage = (m) => {
  app.tournamentResult = null;
  $("tres").replaceChildren(el("p", "", m));
};

export function showLoading(m) {
  app.tournamentResult = null;
  const w = el("div", "load"),
    c = el("div", "hop");
  c.append(el("i", "bounce"));
  w.append(c, el("p", "", m));
  $("tres").replaceChildren(w);
}

function drawProgress(out, t, R) {
  const mode = app.tournamentResult.mode,
    myIds = new Set(t.paire.joueurs.map((j) => String(j.id)));
  const isMe = (p) => !!p && p.joueurs.some((j) => myIds.has(String(j.id)));
  const card = (h) => {
    const c = el("div", "team");
    c.append(el("h2", "", h));
    out.append(c);
    return c;
  };
  const ti = t.tableau_info,
    pi = t.poule_info;
  const lv = (j) => (typeof j.valeur === "number" ? j.valeur : (app.tournamentResult.vals || {})[j.id]);
  // Toucher un joueur ouvre son aperçu (la fiche complète s'obtient avec la flèche de la fenêtre).
  const openFor = (j) =>
    openPlayerSheet({ id: j.id, nom: j.nom }, { preview: true, tournament: app.tournamentResult.id });
  const lines = (p) => playerLines(p, lv, openFor);

  let passeRes = null;
  if (mode === "passe") {
    const tourName = (s) => {
      const u = (s || "").toUpperCase().trim(),
        m = u.match(/^1\/(\d+)\s*FINALE$/);
      if (u === "FINALE") return "Finale";
      if (m) {
        const n = +m[1];
        return n === 2
          ? "Demi-finale"
          : n === 4
            ? "Quart de finale"
            : n === 8
              ? "Huiti\u00e8me de finale"
              : n === 16
                ? "Seizi\u00e8me de finale"
                : "1/" + n + " de finale";
      }
      return s || "";
    };
    const pools = t.poules && t.poules.length ? t.poules : pi ? [{ nom: pi.nom, equipes: pi.equipes }] : [];
    let res = "R\u00e9sultat indisponible";
    if (ti && ti.rounds.length) {
      const B = bracketModel(ti.rounds, R, pairKey(ti.paire)),
        done = B.path.filter((x) => x.played),
        todo = B.path.filter((x) => !x.played && x.reach > 0.001),
        lp = done[done.length - 1];
      res = !lp
        ? "Qualifi\u00e9 pour le tableau"
        : !lp.won
          ? /^FINALE$/i.test(lp.tour.trim())
            ? "Finaliste"
            : "\u00c9limin\u00e9 en " + tourName(lp.tour)
          : todo.length
            ? "Encore en lice \u2013 " + tourName(todo[0].tour)
            : "Vainqueur \ud83c\udfc6";
    } else {
      const q = pools.find((x) => x.equipes.some(isMe));
      if (q) {
        const i = q.equipes.findIndex(isMe);
        res = "\u00c9limin\u00e9 en poules \u2013 " + (i + 1) + (i ? "e" : "er") + " sur " + q.equipes.length;
      }
    }
    if (ti && ti.rounds.length) {
      const c = el("div", "team");
      c.append(el("div", "big", res), tree(ti.rounds, myIds, lv, openFor));
      out.append(c);
      return;
    }
    passeRes = res;
  }

  if (pi) {
    const c = card(pi.nom || "Poule");
    if (passeRes) c.append(el("div", "big", passeRes));
    const mm = pi.matchs.filter((m) => isMe(m.paire_1) || isMe(m.paire_2)),
      played = mm.filter((m) => m.score).length;
    if (app.tournamentResult.chips && mode !== "passe") {
      c.insertBefore(app.tournamentResult.chips, c.firstChild);
      const h2 = c.querySelector("h2");
      if (h2) h2.remove();
    }
    const collapse = mode !== "passe" && pi.equipes.length > 1,
      others = [];
    pi.equipes.forEach((e, i) => {
      const st = e.statistiques || {},
        r = el("div", "rk" + (isMe(e) ? " me" : ""));
      r.append(el("span", "n", String(i + 1)), lines(e), el("span", "vd", (st.V || 0) + " – " + (st.D || 0)));
      if (collapse && !isMe(e)) {
        r.hidden = true;
        others.push(r);
      }
      c.append(r);
    });
    if (collapse && others.length) {
      const tg = el("button", "tg", "Voir toute la poule (" + pi.equipes.length + " paires)");
      tg.type = "button";
      tg.setAttribute("aria-expanded", "false");
      tg.onclick = () => {
        const open = tg.getAttribute("aria-expanded") === "true";
        others.forEach((r) => (r.hidden = open));
        tg.setAttribute("aria-expanded", String(!open));
        tg.textContent = open ? "Voir toute la poule (" + pi.equipes.length + " paires)" : "Masquer les autres paires";
      };
      c.append(tg);
    }
    const mc2 = mm.length ? card("Mes matchs") : null;
    if (mc2) {
      mc2.firstChild.className = "pp";
      mc2.firstChild.append(el("span", "pill", played + "/" + mm.length + " joués"));
    }
    mm.forEach((m) => {
      const first = isMe(m.paire_1),
        opp = first ? m.paire_2 : m.paire_1;
      const w = m.score ? (m.vainqueur || scoreWinner(m.score)) === (first ? 1 : 2) : null;
      const card2 = el("div", "mc"),
        bar = el("i", "stp" + (w == null ? "" : w ? " win" : " loss")),
        body = el("div", "mb");
      body.append(lines(opp));
      if (m.horaire && !m.score) body.append(calendarButton(m, t));
      card2.append(bar, body);
      if (m.score) {
        const r = el("div", "res2" + (w ? " win" : " loss"), first ? m.score : flipScore(m.score));
        card2.append(r);
      }
      mc2.append(card2);
    });
  }

  if (ti && ti.rounds.length) {
    const B = bracketModel(ti.rounds, R, pairKey(ti.paire));
    const done = B.path.filter((x) => x.played),
      todo = B.path.filter((x) => !x.played && x.reach > 0.001),
      next = todo[0],
      lp = done[done.length - 1];
    const c = card("Tableau");
    const st =
      lp && !lp.won
        ? "Éliminé – " + lp.tour
        : lp && !todo.length
          ? "Vainqueur 🏆"
          : next
            ? "En lice – " + next.tour
            : "";
    if (st) c.append(el("div", "big", st));
    if (mode !== "passe" && next) {
      c.append(el("div", "sub", "Prochain match"));
      const o = next.opps[0],
        known = o && next.opps.length === 1 && o.p > 0.999;
      const mcard = el("div", "mc"),
        body = el("div", "mb");
      mcard.append(el("i", "stp"), body);
      if (!o) body.append(el("div", "pn2", "Adversaire \u00e0 d\u00e9terminer"));
      else if (known) body.append(lines(o.pair));
      else {
        body.append(el("small", "", "Adversaire probable"));
        next.opps.forEach((q) => {
          body.append(lines(q.pair));
          body.append(el("small", "", formatPercent(q.p / next.tot)));
        });
      }
      if (next.mt && next.mt.horaire) body.append(calendarButton(next.mt, t));
      c.append(mcard);
    }
    const tr = tree(ti.rounds, myIds, lv, openFor);
    if (mode === "passe") c.append(tr);
    else {
      tr.hidden = true;
      const tg = el("button", "tg", "Voir l\u2019arbre complet");
      tg.type = "button";
      tg.setAttribute("aria-expanded", "false");
      tg.onclick = () => {
        const o = tg.getAttribute("aria-expanded") === "true";
        tr.hidden = o;
        tg.setAttribute("aria-expanded", String(!o));
        tg.textContent = o ? "Voir l\u2019arbre complet" : "Masquer l\u2019arbre";
      };
      c.append(tg, tr);
    }
  } else if (mode === "passe") {
    if (!pi && passeRes) {
      const c = el("div", "team");
      c.append(el("div", "big", passeRes));
      out.append(c);
    }
  } else if (mode === "cours") {
    const g = card("Tableau final");
    g.classList.add("ghost");
    g.append(
      el("small", "", "Ta paire n’est pas (encore) dans le tableau final. Il apparaîtra ici dès qu’elle y sera placée.")
    );
  }
}

const TCAT_KEY = "zwap_tcat";

export async function loadTournament(id) {
  const who = app.player,
    n = ++app.searchRun,
    ok = () => n === app.searchRun && app.player === who;
  if (!API_URL) {
    showMessage("Le serveur n’est pas encore configuré (API_URL).");
    return;
  }
  if (!who) {
    showMessage("Choisis d’abord un joueur.");
    return;
  }
  showLoading("Recherche en cours…");
  try {
    // Catégorie où ce joueur a été trouvé la dernière fois : le Worker la parcourt en premier (plus rapide).
    const key = id + ":" + who.id,
      cats = readJSON(TCAT_KEY, {}) || {},
      hint = /^\d+$/.test(String(cats[key] || "")) ? "&cat=" + cats[key] : "";
    const t = await api("/api/tournament?id=" + id + "&player=" + encodeURIComponent(who.id) + hint);
    if (!ok()) return;
    if (t.categorie && t.categorie.id != null && String(t.categorie.id) !== String(cats[key])) {
      cats[key] = t.categorie.id;
      const ks = Object.keys(cats);
      if (ks.length > 300) ks.slice(0, ks.length - 200).forEach((k) => delete cats[k]);
      writeJSON(TCAT_KEY, cats);
    }
    // tours sans nom sur le site : on les déduit du nombre de matchs (1 = finale, 2 = demi, 4 = quart…)
    if (t.tableau_info)
      t.tableau_info.rounds.forEach((rd) => {
        if (!String(rd.tour || "").trim()) {
          const n = rd.matchs.length;
          rd.tour = n === 1 ? "FINALE" : "1/" + 2 * n + " FINALE";
        }
      });
    if (!t.paire) {
      showMessage(
        t.disponible === false
          ? "Le tableau de ce tournoi n’est pas encore publié."
          : t.incomplet
            ? "Toutes les catégories n’ont pas pu être parcourues (tournoi trop grand)."
            : "Joueur introuvable dans ce tournoi."
      );
      return;
    }
    const mp = (m) => [m.paire_1, m.paire_2];
    const pairs = [t.paire].concat(
      t.adversaires,
      t.poule_info ? t.poule_info.matchs.flatMap(mp) : [],
      t.tableau_info ? t.tableau_info.rounds.flatMap((r) => r.matchs.filter(Boolean).flatMap(mp)) : []
    );
    const teams = [].concat(
      t.poule_info ? t.poule_info.equipes : [],
      (t.poules || []).flatMap((q) => q.equipes)
    );
    const known = {};
    pairs.forEach((p) =>
      p.joueurs.forEach((j) => {
        if (j.id && typeof j.valeur === "number") known[j.id] = j.valeur;
      })
    );
    teams.forEach((e) =>
      e.joueurs.forEach((j) => {
        if (typeof j.valeur !== "number" && known[j.id] != null) j.valeur = known[j.id];
      })
    );
    const ids = [
      ...new Set(
        pairs
          .concat(teams)
          .flatMap((p) => p.joueurs)
          .filter((j) => j.id && typeof j.valeur !== "number")
          .map((j) => j.id)
      ),
    ].slice(0, 60);
    const vals = {};
    const R = (p) => {
      const v = p.joueurs.map((j) => (typeof j.valeur === "number" ? j.valeur : vals[j.id]));
      return v.length === 2 && v.every((x) => typeof x === "number") ? (v[0] + v[1]) / 2 : null;
    };
    app.tournamentResult = {
      t: t,
      R: R,
      id: id,
      vals: vals,
      mode: periodById[id] || (anyScore(t) ? "cours" : "venir"),
    };
    // On affiche tout de suite ce qu'on a (paire, matchs, poules) ; les niveaux manquants sont lus ensuite, puis on redessine.
    drawTournament();
    if (ids.length) {
      const levels = await getPlayers(ids).catch(() => ({}));
      if (!ok()) return;
      ids.forEach((i) => {
        if (levels[i]) vals[i] = levels[i].valeur_double;
      });
      drawTournament();
    }
  } catch (e) {
    if (ok()) showMessage(e.message);
  }
}
