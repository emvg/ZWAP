// Appel du site de la fédération (GET, ou POST avec formulaire).
import { BASE, HDR } from "./config.js";
import { ApiError } from "./errors.js";

export async function http(path, { params, form, referer } = {}) {
  const url = new URL(path, BASE);
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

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
  return res.text();
}
