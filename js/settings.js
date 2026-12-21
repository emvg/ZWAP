// Panneau Réglages et aide : thème, radio, cache, à propos.
import { app } from "./app-state.js";
import { drawFavs, getFavs, setFavs } from "./player/favs.js";
import { $, el } from "./util/dom.js";

export function init() {
  const sheet = $("set"),
    box = $("setbox"),
    KEYS_CACHE = [
      "zwap_pl",
      "zwap_pl2",
      "zwap_tb2",
      "zwap_ptl",
      "zwap_pinfo",
      "zwap_pm",
      "zwap_cp2",
      "zwap_clubs2",
      "zwap_tcat",
    ];
  const getT = () => {
    try {
      const t = localStorage.getItem("zwap_theme");
      return t === "light" || t === "dark" ? t : "auto";
    } catch {
      return "auto";
    }
  };
  const applyT = (t) => {
    const r = document.documentElement;
    if (t === "light" || t === "dark") r.dataset.theme = t;
    else delete r.dataset.theme;
    try {
      localStorage.setItem("zwap_theme", t);
    } catch {}
  };
  const row = (label, node) => {
    const r = el("div", "setr");
    if (label) r.append(el("span", "l", label));
    r.append(node);
    return r;
  };
  const btn = (txt, f) => {
    const b = el("button", "btn", txt);
    b.type = "button";
    b.onclick = f;
    return b;
  };
  function build() {
    box.replaceChildren();
    const x = el("button", "sx", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Fermer");
    x.onclick = closeSet;
    box.append(x, el("h3", "", "Réglages"));

    const eff = () => {
      const t = getT();
      return t === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : t;
    };
    const seg = (opts, cur, on) => {
      const w = el("div", "seg");
      opts.forEach(([v, l]) => {
        const b = el("button", "", l);
        b.type = "button";
        b.setAttribute("aria-pressed", String(v === cur));
        b.onclick = () => {
          w.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", "false"));
          b.setAttribute("aria-pressed", "true");
          on(v);
        };
        w.append(b);
      });
      return w;
    };
    const sw = (on0, label, on) => {
      const b = el("button", "sw");
      b.type = "button";
      b.setAttribute("role", "switch");
      b.setAttribute("aria-label", label);
      b.setAttribute("aria-checked", String(on0));
      b.append(el("i", ""));
      b.onclick = () => {
        const v = b.getAttribute("aria-checked") !== "true";
        b.setAttribute("aria-checked", String(v));
        on(v);
      };
      return b;
    };
    box.append(
      row(
        "Apparence",
        seg(
          [
            ["light", "Clair"],
            ["dark", "Sombre"],
          ],
          eff(),
          applyT
        )
      )
    );
    box.append(
      row(
        "Radio NCS",
        sw(
          !!(app.radioControls && app.radioControls.shown()),
          "Afficher la radio NCS",
          (v) => app.radioControls && app.radioControls.show(v)
        )
      )
    );
    if (app.radioControls && app.radioControls.canVol) {
      const r = document.createElement("input");
      r.type = "range";
      r.min = 0;
      r.max = 100;
      r.value = Math.round(app.radioControls.vol() * 100);
      r.setAttribute("aria-label", "Volume de la radio");
      r.oninput = () => app.radioControls.setVol(r.value / 100);
      box.append(row("Volume", r));
    }
    let an = false;
    try {
      an = localStorage.getItem("zwap_anim") === "1";
    } catch {}
    const am = el("p", "msg", "");
    box.append(
      row(
        "Cercle animé (expérimental)",
        sw(an, "Cercle animé", (v) => {
          try {
            localStorage.setItem("zwap_anim", v ? "1" : "0");
          } catch {}
          am.textContent = "Pris en compte au prochain démarrage de l’app.";
        })
      )
    );
    box.append(am);

    box.append(el("h3", "", "Mes données"));
    const bi = document.createElement("input");
    bi.className = "bi";
    bi.placeholder = "Restaurer : coller le code";
    bi.setAttribute("aria-label", "Code de sauvegarde");
    const msg = el("p", "msg", "");
    const say = (m) => {
      msg.textContent = m;
    };
    const code = () => {
      try {
        return btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, favs: getFavs() }))));
      } catch {
        return "";
      }
    };
    const copy = btn("Copier le code", async () => {
      const c = code();
      try {
        await navigator.clipboard.writeText(c);
        say("Code copié. Garde-le (message à toi-même, notes…).");
      } catch {
        bi.value = c;
        bi.select();
        say("Copie ce code manuellement.");
      }
    });
    const rest = btn("Restaurer", () => {
      try {
        const j = JSON.parse(decodeURIComponent(escape(atob(bi.value.trim()))));
        const add = (j.favs || []).filter((f) => f && f.id && f.nom);
        const cur = getFavs();
        add.forEach((f) => {
          if (!cur.some((c) => String(c.id) === String(f.id))) cur.push({ id: f.id, nom: f.nom });
        });
        setFavs(cur);
        drawFavs();
        say(add.length + " profil(s) restauré(s).");
        bi.value = "";
      } catch {
        say("Ce code n’est pas valide.");
      }
    });
    const clr = btn("Vider", () => {
      KEYS_CACHE.forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch {}
      });
      app.playerCache = null;
      app.briefCache = null;
      app.allTournaments = null;
      say("Cache vidé. Tes profils enregistrés sont conservés.");
    });
    const d2 = el("div", "setr rs");
    d2.append(bi, rest);
    box.append(row("Sauvegarder mes profils", copy), d2, row("Vider le cache", clr), msg);

    box.append(el("h3", "", "Aide"));
    box.append(el("p", "", "ZWAP est une appli qui combine deux grands plaisirs de la vie : le Padel et les NCS."));
    box.append(el("p", "", "L’app est divisée en trois parties :"));
    const lt = (t, x) => {
      const l = el("li", "");
      l.append(el("b", "t", t), document.createTextNode(" : " + x));
      return l;
    };
    const ul = el("ul", "");
    ul.append(
      lt("Joueur", "cherche un joueur et consulte ses tournois."),
      lt("Tournois", "cherche les prochains tournois, sans passer par un joueur."),
      lt("Calcul", "estime les points gagnés ou perdus selon le niveau des paires.")
    );
    box.append(ul);
    const fn = el("p", "fine", "ZWAP est une application non officielle : les données viennent du ");
    const lk = el("a", "", "site fédéral de padel");
    lk.href = "https://padel.tppwb.be/";
    lk.target = "_blank";
    lk.rel = "noopener noreferrer";
    fn.append(lk, document.createTextNode("."));
    box.append(fn);
  }
  function openSet() {
    build();
    sheet.hidden = false;
    box.scrollTop = 0;
    try {
      history.pushState({ zs: 1 }, "");
    } catch {}
  }
  function hideSet() {
    sheet.hidden = true;
  }
  function closeSet() {
    if (history.state && history.state.zs) history.back();
    else hideSet();
  }
  $("gear").onclick = openSet;
  $("setbg").onclick = closeSet;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !sheet.hidden) closeSet();
  });
  window.addEventListener("popstate", () => {
    if (!sheet.hidden) hideSet();
  });
}
