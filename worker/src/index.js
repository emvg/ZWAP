// Point d'entrée du Worker « zwap-api » : relais et mise en forme des données du site de la fédération.
// Structure : voir docs/ARCHITECTURE.md.
import { ALLOWED_ORIGINS, CACHE_VERSION, CORS, TTL_NOT_FOUND } from "./config.js";
import { ApiError } from "./errors.js";
import { json } from "./response.js";
import { serveRadio } from "./radio.js";
import { ROUTES, TTL_DEFAULT } from "./routes.js";

export default {
  async fetch(request, env, ctx) {
    // Un autre site web qui appelle ce Worker est refusé avant tout travail (ni cache, ni appel à la fédération).
    const origin = request.headers.get("Origin");
    if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Origine non autorisée." }, 403);

    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    {
      const rp = new URL(request.url).pathname;
      if (rp.startsWith("/radio/")) return serveRadio(request, env, rp.slice(7));
    }

    const cache = caches.default;
    const key = new Request(request.url + (request.url.includes("?") ? "&" : "?") + "cv=" + CACHE_VERSION);
    const hit = await cache.match(key);
    if (hit) return hit;

    const url = new URL(request.url);
    const route = Object.hasOwn(ROUTES, url.pathname) ? ROUTES[url.pathname] : null;
    try {
      if (!route) throw new ApiError(404, "Route inconnue.");
      const data = await route.handler(url);
      const ttl = route.ttl ?? TTL_DEFAULT;

      const res = json(data, 200, { "Cache-Control": `public, max-age=${ttl}` });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) {
      const status = e.status || 500;
      const res = json({ error: e.message || "Erreur interne." }, status);
      // « Introuvable » (404 d'une vraie route) est retenu 60 s ; les erreurs de la fédération (502) ne le sont pas,
      // pour que le nouvel essai du site puisse réussir.
      if (route && status === 404) {
        const kept = json({ error: e.message }, status, { "Cache-Control": `public, max-age=${TTL_NOT_FOUND}` });
        ctx.waitUntil(cache.put(key, kept));
      }
      return res;
    }
  },
};
