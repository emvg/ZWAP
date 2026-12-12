// Petits outils de lecture HTML : texte d'un élément, nœuds texte, entités.
export const txt = (el) => el.text.replace(/\s+/g, " ").trim();

export const decodeEnt = (t) =>
  t
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ");

// Nom réel d'un tournoi : on cherche "Nom [id]" ou "id [Nom]" dans le texte de la page.
export function textNodes(root) {
  const out = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) {
        const t = c.text.replace(/\s+/g, " ").trim();
        if (t) out.push(t);
      } else walk(c);
    }
  };
  walk(root);
  return out;
}
