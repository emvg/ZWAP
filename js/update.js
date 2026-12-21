// Bandeau « Nouvelle version » quand index.html change sur le serveur.
// Détection d'une nouvelle version : le numéro de build est dans <meta name="zwap-build"> de index.html.
// Toutes les 10 minutes au plus (et au retour sur l'app), on relit index.html sur le réseau ; s'il porte un autre numéro,
// on affiche le bandeau « Nouvelle version » et on demande au service worker (sw.js) d'installer la nouvelle version.
// Le bouton « Mettre à jour » attend la fin de cette installation avant de recharger (sinon on rechargerait l'ancienne version).
const REMOTE_BUILD = /<meta name="zwap-build" content="(\d{8}-\d{4})"/;

// Demande une vérification au service worker et attend (8 s au plus) que la nouvelle version soit prête.
async function installNewVersion() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (w && w.state !== "activated" && w.state !== "redundant")
      await new Promise((done) => {
        w.addEventListener("statechange", () => (w.state === "activated" || w.state === "redundant") && done());
        setTimeout(done, 8000);
      });
  } catch {}
}

export function init() {
  const BUILD = document.querySelector('meta[name="zwap-build"]')?.content;

  let last = 0,
    shown = false;
  const st = document.createElement("style");
  st.textContent =
    "#upd{position:fixed;left:12px;right:84px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2000;white-space:nowrap;justify-content:space-between;display:flex;align-items:center;gap:10px;background:#1F4E9C;color:#fff;border-radius:999px;padding:8px 8px 8px 16px;font-size:14px;box-shadow:0 6px 20px rgba(0,0,0,.3)}#upd button{border:0;font:inherit;font-weight:700;cursor:pointer;border-radius:999px;padding:7px 14px;background:#d9f23c;color:#102a55}#upd button.x{background:none;color:#fff;padding:7px 10px;font-size:16px;line-height:1}";
  document.head.append(st);
  const show = () => {
    if (shown) return;
    shown = true;
    const b = document.createElement("div");
    b.id = "upd";
    b.setAttribute("role", "status");
    const t = document.createElement("span");
    t.textContent = "Nouvelle version";
    const go = document.createElement("button");
    go.type = "button";
    go.textContent = "Mettre à jour";
    go.onclick = async () => {
      go.disabled = true;
      go.textContent = "Mise à jour\u2026";
      await installNewVersion();
      location.reload();
    };
    const x = document.createElement("button");
    x.type = "button";
    x.className = "x";
    x.setAttribute("aria-label", "Plus tard");
    x.textContent = "\u00d7";
    x.onclick = () => b.remove();
    b.append(t, go, x);
    document.body.append(b);
  };
  const check = async () => {
    if (shown || Date.now() - last < 10 * 60e3 || !/^https?:/.test(location.protocol)) return;
    last = Date.now();
    try {
      const r = await fetch(location.pathname, { cache: "no-store" });
      if (!r.ok) return;
      const m = (await r.text()).match(REMOTE_BUILD);
      if (m && BUILD && m[1] !== BUILD) {
        show();
        if ("serviceWorker" in navigator) installNewVersion(); // on prépare la mise à jour pendant que le bandeau est affiché
      }
    } catch {}
  };
  setTimeout(check, 4000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) check();
  });
}
