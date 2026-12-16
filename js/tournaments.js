// Onglet Tournois : liste filtrable (période, niveau, nom, code postal) et distances aux clubs.
import { API_URL, BRIEF_BATCH, api } from "./api.js";
import { app } from "./app-state.js";
import { briefGet, briefSave, tournamentUrl } from "./tournament/info.js";
import { $, el } from "./util/dom.js";
import { readJSON, writeJSON } from "./util/storage.js";
import { toast } from "./util/toast.js";
import { formatDateRange } from "./util/format.js";

let qf = "venir",
  qload = 0,
  qdone = 0;

const lvs = new Set(),
  lvOf = (c) => {
    const m = String(c).match(/\d+/g) || [];
    return Number(m.find((x) => [50, 100, 200, 300, 400, 500, 700, 1000].includes(Number(x))) || 0);
  };

const dts = (d) => {
  const m = (d || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
};

// ---- tournois sauvegardés (étoile) et partage ----------------------------------------------------------------
// On garde une copie des infos du tournoi (nom, dates, club, catégories) : la liste « Favoris » marche même quand le tournoi
// n'est plus dans la liste de la fédération. Les tournois terminés depuis plus de 60 jours sont retirés tout seuls.
const FAV_KEY = "zwap_tfav";

function loadSaved() {
  const all = readJSON(FAV_KEY, {}) || {},
    limit = Date.now() - 60 * 864e5;
  let changed = false;
  Object.keys(all).forEach((k) => {
    const e = dts(all[k].fin) || dts(all[k].debut);
    if (e && e.getTime() < limit) {
      delete all[k];
      changed = true;
    }
  });
  if (changed) writeJSON(FAV_KEY, all);
  return all;
}

function toggleSaved(t) {
  const all = loadSaved(),
    k = String(t.id);
  if (all[k]) delete all[k];
  else
    all[k] = {
      id: t.id,
      nom: t.nom,
      debut: t.debut,
      fin: t.fin,
      club: t.club,
      cid: t.cid,
      categories: t.categories,
    };
  writeJSON(FAV_KEY, all);
  return !!all[k];
}

// Texte envoyé à un ami pour lui proposer le tournoi (le lien mène à la page d'inscription de la fédération).
function shareText(t) {
  const d = formatDateRange(t.debut, t.fin),
    cats = [...new Set((t.categories || []).map((c) => String(c).trim()))].join(" \u00b7 ");
  const lines = ["Ça te dit de faire ce tournoi de padel ensemble ?", "", (t.nom || "Tournoi") + " (" + t.id + ")"];
  if (d) lines.push("\ud83d\udcc5 " + d);
  if (t.club) lines.push("\ud83d\udccd " + t.club);
  if (cats) lines.push("\ud83c\udfbe " + cats);
  lines.push("", tournamentUrl(t.id));
  return lines.join("\n");
}

async function shareTournament(t) {
  const text = shareText(t);
  if (navigator.share) {
    try {
      await navigator.share({ title: t.nom || "Tournoi de padel", text });
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return; // feuille de partage refermée
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Texte copié : collez-le dans un message à vos amis.");
  } catch {
    toast("Impossible de partager ce tournoi depuis ce navigateur.");
  }
}

const ICON_STAR =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z"/></svg>';
const ICON_SHARE =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg>';

function iconButton(cls, html, label) {
  const b = el("button", "ib " + cls);
  b.type = "button";
  b.innerHTML = html;
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
}

export async function loadTournamentsTab() {
  const out = $("qres");
  if (app.allTournaments) {
    drawQ();
    return;
  }
  if (!API_URL) {
    out.replaceChildren(el("p", "", "Le serveur n\u2019est pas encore configur\u00e9."));
    return;
  }
  out.replaceChildren(el("p", "", "Chargement\u2026"));
  try {
    app.allTournaments = (await api("/api/tournaments")).tournois;
  } catch (e) {
    out.replaceChildren(el("p", "", e.message));
    return;
  }
  // Détails déjà connus (gardés 6 h sur l'appareil) : on ne les redemande pas.
  const applyX = (t, x) => {
    t.nom = x.nom;
    t.debut = x.debut;
    t.fin = x.fin;
    const mm = String(x.club || "").match(/\((\d+)\)\s*$/);
    t.cid = x.club_id || (mm && mm[1]) || null;
    t.club = x.club ? String(x.club).replace(/\s*\(\d+\)\s*$/, "") : x.club;
    t.categories = x.categories;
  };
  app.allTournaments.forEach((t) => {
    const x = briefGet(t.id);
    if (x && x.nom) applyX(t, x);
  });
  drawQ();
  const todo = app.allTournaments.filter((t) => !t.nom).map((t) => t.id);
  qload = todo.length;
  qdone = 0;
  drawQ();
  const put = (r) => {
    (r || []).forEach((x) => {
      const t = app.allTournaments.find((y) => y.id === x.id);
      if (t && x.nom) applyX(t, x);
    });
    briefSave(r);
  };
  const groups = [];
  for (let i = 0; i < todo.length; i += BRIEF_BATCH) groups.push(todo.slice(i, i + BRIEF_BATCH));
  let nx = 0;
  const work = async () => {
    while (nx < groups.length) {
      const grp = groups[nx++];
      let r = null;
      try {
        r = (await api("/api/tournaments-brief?v=3&ids=" + grp.join(","))).tournois;
      } catch {}
      put(r);
      for (const id of grp) {
        const t = app.allTournaments.find((y) => y.id === id);
        if (t && !t.nom) {
          try {
            put((await api("/api/tournaments-brief?v=3&ids=" + id)).tournois);
          } catch {}
        }
      }
      qdone = Math.min(todo.length, qdone + grp.length);
      drawQ();
      if (pos && qdone % 20 === 0) ensureClubs();
    }
  };
  await Promise.all([work(), work(), work()]);
  qload = 0;
  drawQ();
  ensureClubs();
}

function drawQ() {
  const out = $("qres"),
    q = $("qn").value.trim().toLowerCase(),
    now = new Date();
  now.setHours(0, 0, 0, 0);
  const lim = qf === "venir" || qf === "fav" ? null : new Date(now.getTime() + Number(qf) * 864e5);
  const saved = loadSaved();
  // Mode « Favoris » : les tournois sauvegardés (infos à jour si le tournoi est dans la liste), à venir d'abord, puis terminés.
  const favList = Object.values(saved)
    .map((e) => {
      const live = (app.allTournaments || []).find((y) => String(y.id) === String(e.id));
      return live && live.nom ? live : e;
    })
    .filter(
      (t) =>
        !q ||
        String(t.nom || "")
          .toLowerCase()
          .includes(q) ||
        String(t.id).includes(q)
    )
    .sort((x, y) => {
      const ex = (dts(x.fin) || dts(x.debut) || now) < now ? 1 : 0,
        ey = (dts(y.fin) || dts(y.debut) || now) < now ? 1 : 0;
      return ex - ey || (dts(x.debut) || 0) - (dts(y.debut) || 0);
    });
  const list = (qf === "fav" ? favList : app.allTournaments || [])
    .filter((t) => {
      if (qf === "fav") return true;
      if (/^\d{3,9}$/.test(q) && String(t.id).includes(q)) return true;
      const a = dts(t.debut),
        b = dts(t.fin) || a;
      if (b && b < now) return false;
      if (lim && a && a > lim) return false;
      if (lvs.size && t.categories && t.categories.length && !t.categories.some((c) => lvs.has(lvOf(c)))) return false;
      if (pos) {
        const k = km(t);
        t.km = k;
        if (k == null || k > Number($("qkm").value)) return false;
      } else t.km = null;
      return (
        !q ||
        String(t.nom || "")
          .toLowerCase()
          .includes(q)
      );
    })
    .sort((x, y) => {
      if (pos) {
        const kx = x.km == null ? 1e9 : x.km,
          ky = y.km == null ? 1e9 : y.km;
        if (kx !== ky) return kx - ky;
      }
      return (dts(x.debut) || 0) - (dts(y.debut) || 0);
    });
  out.replaceChildren();
  if (qload) out.append(el("p", "", "Chargement des d\u00e9tails\u2026 " + qdone + "/" + qload));
  if (!list.length) {
    out.append(
      el(
        "p",
        "",
        qf === "fav"
          ? "Aucun tournoi sauvegard\u00e9. Touche l\u2019\u00e9toile d\u2019un tournoi pour le garder ici."
          : pos && clubBusy
            ? "Localisation des clubs\u2026"
            : "Aucun tournoi trouv\u00e9."
      )
    );
    return;
  }
  out.append(el("div", "qh", list.length + (list.length > 1 ? " tournois" : " tournoi")));
  list.slice(0, 60).forEach((t) => {
    const c = el("div", "team opp"),
      l = el("div"),
      d = formatDateRange(t.debut, t.fin);
    const ti = el("a", "", (t.nom || "Tournoi") + " (" + t.id + ")");
    ti.href = tournamentUrl(t.id);
    ti.target = "_blank";
    ti.rel = "noopener";
    ti.style.cssText = "display:block;color:inherit;text-decoration:none;font-weight:600";
    l.append(ti);
    if (d || t.km != null)
      l.append(
        el(
          "small",
          "",
          (d || "") +
            (t.km != null ? (d ? " \u00b7 " : "") + (t.km < 1 ? "< 1 km" : "\u2248 " + Math.round(t.km) + " km") : "")
        )
      );
    const gp = {};
    (t.categories || []).forEach((c) => {
      const m = String(c)
        .trim()
        .match(/^([A-Za-z]+)\s*(.*)$/);
      const k = m ? m[1].toUpperCase() : "";
      const v = m ? m[2] : c;
      (gp[k] = gp[k] || []).push(v);
    });
    let gridEl = null;
    const ks = Object.keys(gp);
    if (ks.length) {
      const lv = [...new Set(ks.flatMap((k) => gp[k]))].sort((x, y) => (parseInt(x) || 0) - (parseInt(y) || 0));
      const g = el("div", "");
      g.style.cssText = "margin-top:6px;display:flex;flex-direction:column;gap:6px";
      const row = (arr, cls) => {
        const r = el("div", "");
        r.style.cssText = "display:flex;flex-wrap:nowrap;gap:3px";
        arr.forEach((v) => {
          const x = el("span", cls, v);
          x.style.cssText = "font-size:12px;padding:2px 7px;flex:0 1 auto;min-width:0;white-space:nowrap";
          r.append(x);
        });
        return r;
      };
      g.append(
        row(
          ks.map((k) => k || "\u2014"),
          "chp cat"
        ),
        row(lv, "chp")
      );
      gridEl = g;
    }
    const top = el("div", "");
    top.style.cssText = "display:flex;align-items:flex-start;gap:10px";
    l.style.flex = "1";
    top.append(l);
    const star = iconButton("tstar", ICON_STAR, "Sauvegarder ce tournoi"),
      share = iconButton("tshare", ICON_SHARE, "Proposer ce tournoi à des amis");
    star.setAttribute("aria-pressed", String(!!saved[String(t.id)]));
    star.onclick = () => {
      const on = toggleSaved(t);
      star.setAttribute("aria-pressed", String(on));
      toast(on ? "Tournoi sauvegardé dans Favoris." : "Tournoi retiré des favoris.");
      if (qf === "fav") drawQ();
    };
    share.onclick = () => shareTournament(t);
    top.append(star, share);
    c.style.display = "block";
    c.append(top);
    if (gridEl) c.append(gridEl);
    out.append(c);
  });
  if (list.length > 60) out.append(el("p", "", list.length - 60 + " autres tournois : affine ta recherche."));
}

let qtm = null;

let pos = null,
  clubBusy = false;

const jget = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k)) || {};
  } catch {
    return {};
  }
};

const jset = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

const cpLL = jget("zwap_cp2"),
  clubCp = jget("zwap_clubs2");

let osmLast = 0;

async function geoCp(cp) {
  if (cpLL[cp]) return cpLL[cp];
  const keep = (v) => {
    cpLL[cp] = v;
    jset("zwap_cp2", cpLL);
    return v;
  };
  try {
    const r = await fetch("https://api.zippopotam.us/be/" + cp);
    if (r.ok) {
      const pl = ((await r.json()).places || [])[0];
      if (pl) return keep([+pl.latitude, +pl.longitude]);
    }
  } catch {}
  try {
    const w = osmLast + 1100 - Date.now();
    if (w > 0) await new Promise((f) => setTimeout(f, w));
    osmLast = Date.now();
    const r = await fetch(
      "https://nominatim.openstreetmap.org/search?format=json&limit=1&country=be&postalcode=" + cp,
      { headers: { "Accept-Language": "fr" } }
    );
    if (r.ok) {
      const j = (await r.json())[0];
      if (j) return keep([+j.lat, +j.lon]);
    }
  } catch {}
  return null;
}

function dist(a, b) {
  const R = 6371,
    r = (x) => (x * Math.PI) / 180,
    dl = r(b[0] - a[0]),
    dn = r(b[1] - a[1]);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function km(t) {
  const cp = t.cid && clubCp[t.cid],
    ll = cp && cpLL[cp];
  return pos && ll ? dist(pos, ll) : null;
}

let clubAgain = false;

async function ensureClubs() {
  if (!pos || !app.allTournaments || !API_URL) return;
  if (clubBusy) {
    clubAgain = true;
    return;
  }
  clubBusy = true;
  clubAgain = false;
  const base = $("qgeo").textContent;
  try {
    const need = new Map();
    app.allTournaments.forEach((t) => {
      if (t.cid && !clubCp[t.cid]) need.set(t.cid, t.club || "");
    });
    const noCid = app.allTournaments.filter((t) => t.nom && !t.cid).length;
    const ids = [...need.keys()];
    let bad = 0;
    const fail = [];
    const cg = [];
    for (let i = 0; i < ids.length; i += 2) cg.push(ids.slice(i, i + 2));
    let cn = 0,
      cd = 0;
    const cw = async () => {
      while (cn < cg.length) {
        const grp = cg[cn++];
        try {
          const q = grp.map((id) => id + "~" + String(need.get(id)).replace(/[,~&#?%]/g, " ")).join(",");
          const r = (await api("/api/clubs?ids=" + encodeURIComponent(q))).clubs;
          r.forEach((c) => {
            if (c.cp) {
              clubCp[c.id] = c.cp;
            } else {
              bad++;
              fail.push(c.id);
            }
          });
          jset("zwap_clubs2", clubCp);
        } catch {
          bad += grp.length;
          fail.push(...grp);
        }
        cd += grp.length;
        geoMsg("Localisation des clubs\u2026 " + Math.min(cd, ids.length) + "/" + ids.length);
      }
    };
    await Promise.all([cw(), cw()]);
    const cps = [...new Set(Object.values(clubCp))].filter((c) => !cpLL[c]);
    let nogeo = 0;
    const lost = [];
    for (const c of cps) {
      if (!(await geoCp(c))) {
        nogeo++;
        lost.push(c);
      }
    }
    const known = app.allTournaments.filter((t) => km(t) != null).length;
    geoMsg(
      base +
        " \u00b7 " +
        known +
        " tournoi(s) localis\u00e9(s)" +
        (bad || nogeo || noCid
          ? " (" +
            (bad + nogeo + noCid) +
            " sans adresse" +
            (noCid ? ", " + noCid + " sans club" : "") +
            (fail.length ? ", clubs: " + fail.slice(0, 6).join(" ") : "") +
            (lost.length ? ", codes postaux introuvables: " + lost.slice(0, 6).join(" ") : "") +
            ")"
          : "")
    );
  } finally {
    clubBusy = false;
  }
  drawQ();
  if (clubAgain) ensureClubs();
}

function geoMsg(m) {
  const g = $("qgeo");
  g.textContent = m || "";
  g.hidden = !m;
}

export function init() {
  [50, 100, 200, 300, 400, 500, 700, 1000].forEach((n) => {
    const b = el("button", "", String(n));
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    b.onclick = () => {
      if (lvs.has(n)) lvs.delete(n);
      else lvs.add(n);
      b.setAttribute("aria-pressed", lvs.has(n));
      drawQ();
    };
    if (n >= 400) {
      b.hidden = true;
      b.dataset.hi = "1";
    }
    $("qlv").append(b);
  });

  const more = el("button", "more", "+");
  more.type = "button";
  more.setAttribute("aria-expanded", "false");
  more.setAttribute("aria-label", "Afficher les niveaux plus \u00e9lev\u00e9s");
  more.onclick = () => {
    const open = more.getAttribute("aria-expanded") !== "true";
    more.setAttribute("aria-expanded", open);
    more.textContent = open ? "\u2212" : "+";
    more.setAttribute(
      "aria-label",
      open ? "Masquer les niveaux plus \u00e9lev\u00e9s" : "Afficher les niveaux plus \u00e9lev\u00e9s"
    );
    let ch = false;
    $("qlv")
      .querySelectorAll("[data-hi]")
      .forEach((b) => {
        b.hidden = !open;
        if (!open && lvs.delete(Number(b.textContent))) {
          b.setAttribute("aria-pressed", "false");
          ch = true;
        }
      });
    if (ch) drawQ();
  };
  $("qlv").append(more);

  $("qcp").oninput = async () => {
    const v = $("qcp").value.replace(/\D/g, "");
    $("qcp").value = v;
    if (v.length === 4) {
      const ll = await geoCp(v);
      if (ll && $("qcp").value === v) {
        pos = ll;
        geoMsg("Autour de " + v + " · distance à vol d’oiseau");
        drawQ();
        ensureClubs();
      } else if (!ll) geoMsg("Code postal introuvable.");
    } else if (!v) {
      pos = null;
      geoMsg("");
      drawQ();
    }
  };
  $("qkm").onchange = () => drawQ();
  try {
    localStorage.removeItem("zwap_cpuser");
  } catch {}
  $("qn").oninput = () => {
    drawQ();
    clearTimeout(qtm);
    const q = $("qn").value.trim();
    if (!/^\d{5,9}$/.test(q) || !app.allTournaments || !API_URL) return;
    qtm = setTimeout(async () => {
      if (app.allTournaments.some((t) => String(t.id) === q)) return;
      try {
        const x = (await api("/api/tournaments-brief?v=3&ids=" + q)).tournois[0];
        if (x && x.nom && !app.allTournaments.some((t) => t.id === x.id)) {
          app.allTournaments.push(x);
          drawQ();
        }
      } catch {}
    }, 400);
  };
  document.querySelectorAll("#qchips button").forEach(
    (b) =>
      (b.onclick = () => {
        qf = b.dataset.q;
        document.querySelectorAll("#qchips button").forEach((x) => x.setAttribute("aria-pressed", x === b));
        drawQ();
      })
  );
}
