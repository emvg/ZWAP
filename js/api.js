// Accès au Worker (zwap-api) : adresse et appel JSON.
export const API_URL = "https://zwap-api.emvg.workers.dev";

export async function api(path) {
  const r = await fetch(API_URL + path);
  if (!r.ok) {
    let m = "Erreur " + r.status;
    try {
      m = (await r.json()).error || m;
    } catch {}
    throw new Error(m);
  }
  return r.json();
}

// Nombre de tournois résumés par requête /api/tournaments-brief (1 à 2 appels à la fédération chacun ; limite : 50).
export const BRIEF_BATCH = 8;
