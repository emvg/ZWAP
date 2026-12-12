// Mise en forme partagée : dates, pourcentages, noms de joueurs.
export const formatDateRange = (a, b) => {
  const A = (a || "").split("/"),
    B = (b || "").split("/");
  if (A.length !== 3) return "";
  if (B.length !== 3 || a === b) return a;
  if (A[2] === B[2] && A[1] === B[1]) return A[0] + "–" + B[0] + "/" + B[1] + "/" + B[2];
  if (A[2] === B[2]) return A[0] + "/" + A[1] + "–" + B[0] + "/" + B[1] + "/" + B[2];
  return a + "–" + b;
};

export const dateNumber = (d) => {
  const m = (d || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? +(m[3] + m[2] + m[1]) : null;
};

export const formatPercent = (x) => Math.round(x * 100) + "%";

// "WARNY Jacques" -> "Jacques WARNY" (affichage seulement ; les données gardent l’ordre du site)
export function fullName(n) {
  if (!n) return "";
  const t = String(n).trim().split(/\s+/),
    up = t.filter((w) => w === w.toUpperCase() && /\p{L}/u.test(w)),
    low = t.filter((w) => !up.includes(w));
  return up.length && low.length ? low.join(" ") + " " + up.join(" ") : String(n).trim();
}

export function shortName(n) {
  if (!n) return "?";
  const t = n.trim().split(/\s+/),
    up = t.filter((w) => w === w.toUpperCase() && /\p{L}/u.test(w)),
    low = t.filter((w) => !up.includes(w));
  if (up.length && low.length) return low[0][0].toUpperCase() + ". " + up.join(" ");
  if (!up.length && t.length > 1) return t[0][0].toUpperCase() + ". " + t.slice(1).join(" ").toUpperCase();
  return n;
}

export const formatDayMonth = (ts) => {
  const d = new Date(ts);
  return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
};

// Remplace les codes HTML restés dans un texte du site (« Tour&amp;Taxis » → « Tour&Taxis », « &#233; » → « é »).
// Lecture dans un <textarea> : le texte n'est jamais interprété comme du HTML.
export function decodeEntities(t) {
  if (!t || t.indexOf("&") < 0) return t || "";
  const a = document.createElement("textarea");
  a.innerHTML = t;
  return a.value;
}

// Nom de club propre : codes HTML décodés, et parenthèse refermée si le site l'a coupée (« Padel Ottignies Club (POC » → « … (POC) »).
export function clubName(t) {
  let n = decodeEntities(t).trim();
  const open = (n.match(/\(/g) || []).length,
    close = (n.match(/\)/g) || []).length;
  if (open > close) n += ")".repeat(open - close);
  return n;
}
