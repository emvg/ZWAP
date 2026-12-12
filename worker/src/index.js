// Point d'entrée du Worker « zwap-api » : relais et mise en forme des données du site de la fédération.
// Structure : voir docs/ARCHITECTURE.md.
import { CACHE_VERSION, CORS } from "./config.js";
import { ApiError } from "./errors.js";
import { json } from "./response.js";
import { serveRadio } from "./radio.js";
import { ROUTES, TTL_DEFAULT } from "./routes.js";

export default {
  async fetch(request, env, ctx) {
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
    try {
      const route = Object.hasOwn(ROUTES, url.pathname) ? ROUTES[url.pathname] : null;
      if (!route) throw new ApiError(404, "Route inconnue.");
      const data = await route.handler(url);
      const ttl = route.ttl ?? TTL_DEFAULT;

      const res = json(data, 200, { "Cache-Control": `public, max-age=${ttl}` });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) {
      return json({ error: e.message || "Erreur interne." }, e.status || 500);
    }
  },
};
