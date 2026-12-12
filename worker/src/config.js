// Réglages communs : adresse de la fédération, version du cache, en-têtes.
export const BASE = "https://player-padel.tppwb.be";

export const CACHE_VERSION = "18"; // à incrémenter quand le format des réponses change

export const HDR = {
  "User-Agent": "Mozilla/5.0",
  "X-Requested-With": "XMLHttpRequest",
  Referer: BASE,
};

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
