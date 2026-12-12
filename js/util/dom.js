// Raccourcis DOM : $ (par id) et el (créer un élément).
export const $ = (id) => document.getElementById(id);

export const el = (t, c, x) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (x != null) e.textContent = x;
  return e;
};
