// Réglages communs : adresse de la fédération, version du cache, en-têtes.
export const BASE = "https://player-padel.tppwb.be";
// Deuxième site de la fédération : c'est lui qui affiche les Points PWB.
export const APP_BASE = "https://app-padel.tppwb.be";

export const CACHE_VERSION = "19"; // à incrémenter quand le format des réponses change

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

// Sites autorisés à appeler le Worker depuis un navigateur (en-tête « Origin »).
// Les appels sans « Origin » (curl, tests, lecteur audio simple) restent possibles.
// Pour ajouter un domaine (par exemple le vôtre plus tard), ajoutez-le ici puis redéployez.
export const ALLOWED_ORIGINS = ["https://emvg.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];

// Durée (secondes) pendant laquelle « tournoi introuvable » est retenu, pour ne pas interroger la fédération à chaque essai.
export const TTL_NOT_FOUND = 60;
