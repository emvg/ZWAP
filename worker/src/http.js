// Appel du site de la fédération (GET, ou POST avec formulaire).
import { BASE, HDR } from "./config.js";
import { ApiError } from "./errors.js";

// Pages des tournois gardées quelques instants (partagées entre joueurs) : ouvrir le même tournoi pour un 2e joueur
// réutilise la page du tournoi et le contenu des catégories déjà lus, au lieu de tout relire sur le site de la fédération.
const SHARED = /^\/Competitions\/(TournamentDraw|GetDrawTypesDdl|TournamentSerieContent|GetTournamentDrawData)$/;
const SHARED_TTL = 90; // secondes : les scores d'un tournoi en cours restent frais
const SHARED_VERSION = "1";

async function sharedGet(key) {
  try {
    const hit = await caches.default.match(key);
    return hit ? await hit.text() : null;
  } catch {
    return null;
  }
}

async function sharedPut(key, text) {
  try {
    await caches.default.put(
      key,
      new Response(text, {
        headers: { "Cache-Control": `public, max-age=${SHARED_TTL}`, "Content-Type": "text/plain" },
      })
    );
  } catch {}
}

export async function http(path, { params, form, referer } = {}) {
  const url = new URL(path, BASE);
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const shared = SHARED.test(url.pathname) && typeof caches !== "undefined";
  const key = shared
    ? new Request(
        "https://zwap-cache.invalid/f?v=" +
          SHARED_VERSION +
          "&u=" +
          encodeURIComponent(url.toString()) +
          "&b=" +
          encodeURIComponent(form ? new URLSearchParams(form).toString() : "")
      )
    : null;
  if (key) {
    const hit = await sharedGet(key);
    if (hit !== null) return hit;
  }

  const res = await fetch(
    url,
    form
      ? {
          method: "POST",
          headers: {
            ...HDR,
            ...(referer ? { Referer: BASE + referer } : {}),
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(form),
        }
      : { headers: HDR }
  );
  if (!res.ok) throw new ApiError(502, `Le site de la fédération a répondu ${res.status}.`);
  const text = await res.text();
  if (key) await sharedPut(key, text);
  return text;
}
