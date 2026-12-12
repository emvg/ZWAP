// Bouton « Installer l'app » (Android : installation directe ; iPhone : explications).
import { $, el } from "./util/dom.js";

export function init() {
  const box = $("inst"),
    btn = $("instbtn"),
    help = $("insthelp");
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let ev = null,
    shown = false;
  const sync = () => {
    box.hidden = shown || standalone() || !(ev || ios);
  };
  const idle = () => {
    btn.hidden = false;
    help.hidden = true;
    help.replaceChildren();
    sync();
  };
  const close = () => {
    const c = el("button", "tg", "Fermer");
    c.type = "button";
    c.onclick = idle;
    return c;
  };
  let wait = null,
    poll = null,
    verifying = false;
  const toast = (msg, ms, dots) => {
    const old = document.querySelector(".itoast");
    if (old) old.remove();
    const t = el("div", "itoast", msg);
    t.setAttribute("role", "status");
    if (dots) {
      const d = el("span", "dots");
      d.setAttribute("aria-hidden", "true");
      t.append(d);
      const x = el("button", "tx", "\u00d7");
      x.type = "button";
      x.setAttribute("aria-label", "Fermer");
      x.onclick = () => t.remove();
      t.append(x);
    }
    const off = () => {
      t.classList.add("out");
      setTimeout(() => t.remove(), 250);
    };
    if (ms) {
      t.dataset.exp = Date.now() + ms;
      setTimeout(off, ms);
    }
    document.body.append(t);
  };
  // Si l'onglet a été mis en pause pendant l'installation, on rattrape le retard au retour.
  const late = () => {
    const t = document.querySelector(".itoast");
    if (t && t.dataset.exp && Date.now() >= +t.dataset.exp) t.remove();
  };
  // L'app est-elle vraiment prête sur le téléphone ? true / false, ou null si le navigateur ne sait pas le dire.
  const exists = async () => {
    if (!navigator.getInstalledRelatedApps) return null;
    try {
      return (await navigator.getInstalledRelatedApps()).some((x) => x.platform === "webapp");
    } catch {
      return null;
    }
  };
  const ready = () => {
    if (shown) return;
    shown = true;
    clearTimeout(wait);
    clearInterval(poll);
    ev = null;
    box.hidden = true;
    const o = document.querySelector(".itoast");
    if (o) o.remove();
  };
  // Après l'accord, "ZWAP installé" s'affiche dès que l'un de ces signaux arrive :
  //  1) le téléphone confirme que l'app existe (getInstalledRelatedApps),
  //  2) 5 s après l'événement appinstalled (le temps que l'app soit utilisable),
  //  3) 25 s après l'accord, quoi qu'il arrive.
  let due = 0;
  const check = () => {
    late();
    if (verifying && !shown && Date.now() >= due) ready();
  };
  const verify = () => {
    if (shown || verifying) return;
    verifying = true;
    box.hidden = true;
    toast("Installation", 0, true);
    due = Date.now() + 15000;
    const tick = async () => {
      if (shown) return;
      check();
      if (shown) return;
      if (navigator.getInstalledRelatedApps && (await exists()) === true) ready();
    };
    tick();
    poll = setInterval(tick, 700);
  };
  ["visibilitychange", "focus", "pageshow", "resume"].forEach((n) => addEventListener(n, check));
  let grace = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    ev = e;
    sync();
  });
  window.addEventListener("appinstalled", () => {
    if (!shown && !grace) {
      if (!verifying) verify();
      due = Math.min(due, Date.now() + 4000);
      grace = 1;
    }
  });
  btn.onclick = async () => {
    if (ev) {
      const e0 = ev;
      ev = null;
      let ch = null;
      try {
        const r = e0.prompt();
        ch = await e0.userChoice;
        if (!ch && r && r.then) ch = await r;
      } catch {}
      if (ch && ch.outcome === "accepted") {
        verify();
      } else sync();
      return;
    }
    if (ios) {
      btn.hidden = true;
      help.hidden = false;
      help.replaceChildren();
      help.style.textAlign = "left";
      const ico = (d) => {
        const NS = "http://www.w3.org/2000/svg",
          v = document.createElementNS(NS, "svg");
        v.setAttribute("viewBox", "0 0 24 24");
        v.setAttribute("aria-hidden", "true");
        v.style.cssText =
          "width:20px;height:20px;vertical-align:-5px;margin:0 2px;fill:none;stroke:var(--court);stroke-width:2;stroke-linecap:round;stroke-linejoin:round";
        d.forEach((x) => {
          const e = document.createElementNS(NS, x[0]);
          for (const k in x[1]) e.setAttribute(k, x[1][k]);
          v.append(e);
        });
        return v;
      };
      const li = (...n) => {
        const x = el("li", "");
        x.append(...n);
        return x;
      };
      help.append(el("b", "", "Installer l\u2019app sur iPhone / iPad"));
      const ol = el("ol", "");
      ol.append(
        li(
          "Touche Partager ",
          ico([
            ["path", { d: "M12 15V3M8 7l4-4 4 4" }],
            ["path", { d: "M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" }],
          ]),
          " en bas de l\u2019\u00e9cran."
        ),
        li(
          "Choisis \u00ab\u00a0Sur l\u2019\u00e9cran d\u2019accueil\u00a0\u00bb ",
          ico([
            ["rect", { x: 3, y: 3, width: 18, height: 18, rx: 4 }],
            ["path", { d: "M12 8v8M8 12h8" }],
          ]),
          "."
        ),
        li("Touche \u00ab\u00a0Ajouter\u00a0\u00bb.")
      );
      help.append(ol);
      if (!/safari/i.test(navigator.userAgent) || /crios|fxios|instagram|fban|fbav/i.test(navigator.userAgent))
        help.append(el("p", "", "Si tu ne vois pas cette option, ouvre cette page dans Safari."));
      help.append(close());
    }
  };
  sync();
}
