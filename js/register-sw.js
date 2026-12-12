// Enregistrement du service worker (fonctionnement hors ligne).
export function init() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      try {
        navigator.serviceWorker.register("sw.js").catch(() => {});
      } catch {}
    });
  }
}
