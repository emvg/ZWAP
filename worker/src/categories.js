// Ordre dans lequel on parcourt les catégories d'un tournoi (par niveau et sexe du joueur).
// Ordre de recherche des catégories : on commence par celles qui ressemblent
// au joueur (même sexe, niveau proche). Cela ne sert qu'à trouver plus vite :
// aucune catégorie n'est écartée.
const LEVEL_PTS = { 50: 200, 100: 325, 200: 650, 300: 1050, 400: 1500, 500: 2000, 700: 2700, 1000: 3500 };

export function rankCategories(categories, prof) {
  if (!prof) return categories;
  const gender = (name) => {
    const n = name.toLowerCase();
    if (/mixte|mixed/.test(n)) return "X";
    if (/dame|femme|women|ladies|filles|girls/.test(n)) return "F";
    if (/messieur|homme|\bmen\b|gar[cç]on|boys/.test(n)) return "M";
    return null;
  };
  const score = (c) => {
    let s = 0;
    const g = gender(c.nom);
    if (g && g !== "X" && prof.sexe && g !== prof.sexe) s += 10000;
    const m = c.nom.match(/\bP\s?(\d{2,4})\b/i);
    if (!m) s += 1500;
    else if (prof.valeur != null) {
      const pts = LEVEL_PTS[Number(m[1])];
      s += pts != null ? Math.abs(pts - prof.valeur) : 1500;
    }
    return s;
  };
  return categories
    .map((c, i) => ({ c, i, s: score(c) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.c);
}
