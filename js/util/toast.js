// Petit message temporaire en bas de l'écran (confirmation d'un geste : agenda, partage, favori…).
export function toast(msg) {
  const old = document.getElementById("zcal-toast");
  if (old) old.remove();
  const t = document.createElement("div");
  t.id = "zcal-toast";
  t.setAttribute("role", "status");
  t.textContent = msg;
  t.style.cssText =
    "position:fixed;left:12px;right:12px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:3000;padding:12px 16px;border-radius:14px;background:#102a55;color:#fff;font-size:14px;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.3)";
  document.body.append(t);
  setTimeout(() => t.remove(), 4500);
}
