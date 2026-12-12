// Radio : sert les mp3 stockés dans Workers KV, avec lecture par morceaux (en-tête Range).
import { CORS } from "./config.js";

// Radio : les mp3 sont stockes dans Workers KV (gratuit, sans carte), servis avec lecture par morceaux.
export async function serveRadio(request, env, name) {
  const nf = () => new Response("Not found", { status: 404, headers: CORS });
  if (!env.RADIO) return nf();
  let key;
  try {
    key = decodeURIComponent(name);
  } catch {
    return nf();
  }
  const buf = await env.RADIO.get(key, { type: "arrayBuffer" });
  if (!buf) return nf();
  const size = buf.byteLength;
  const h = new Headers(CORS);
  h.set("Accept-Ranges", "bytes");
  h.set("Access-Control-Expose-Headers", "Content-Range, Content-Length");
  h.set("Content-Type", key.endsWith(".json") ? "application/json" : "audio/mpeg");
  h.set("Cache-Control", key === "tracks.json" ? "public, max-age=300" : "public, max-age=86400");
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (m && (m[1] || m[2])) {
    let start, end;
    if (m[1] === "") {
      start = Math.max(0, size - parseInt(m[2], 10));
      end = size - 1;
    } else {
      start = parseInt(m[1], 10);
      end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
    }
    if (start >= size || start > end) {
      h.set("Content-Range", "bytes */" + size);
      return new Response(null, { status: 416, headers: h });
    }
    h.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
    h.set("Content-Length", String(end - start + 1));
    return new Response(request.method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers: h });
  }
  h.set("Content-Length", String(size));
  return new Response(request.method === "HEAD" ? null : buf, { status: 200, headers: h });
}
