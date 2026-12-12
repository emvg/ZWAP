// Dessin de l'arbre d'un tableau à élimination directe.
import { playerButton } from "../player/fiche.js";
import { el } from "../util/dom.js";
import { shortName } from "../util/format.js";

// Arbre aligné : chaque match est centré entre les deux matchs qui l’alimentent.
// onPick(joueur, paire), facultatif : appelé quand on touche un nom.
export function tree(rounds, myIds, lv, onPick) {
  rounds = rounds.filter((r) => r.matchs.length);
  const box = el("div", "tree");
  if (!rounds.length) return box;
  const W = 210,
    G = 30,
    CH = 84,
    SL = 94,
    TOP = 26,
    NS = "http://www.w3.org/2000/svg";
  const n0 = rounds[0].matchs.length,
    cy = (r, m) => TOP + (m + 0.5) * (n0 / rounds[r].matchs.length) * SL;
  const isMe = (p) => !!p && p.joueurs.some((j) => myIds.has(String(j.id)));
  const inner = el("div", "tin"),
    w = rounds.length * (W + G) - G,
    h = TOP + n0 * SL;
  inner.style.width = w + "px";
  inner.style.height = h + "px";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", w);
  svg.setAttribute("height", h);
  inner.append(svg);
  const block = (p, i, mt) => {
    const b = el("div", "pr" + (mt.vainqueur === i + 1 ? " win" : mt.vainqueur ? " out" : "") + (isMe(p) ? " me" : ""));
    const pn = el("div", "pn"),
      pv = el("div", "pv"),
      sc = el("div", "sc"),
      js = p && p.joueurs.length ? p.joueurs : [];
    if (!js.length) pn.append(el("div", "", "\u2014"));
    js.forEach((j) => {
      if (onPick && j.id) {
        const b = playerButton("pnb", j, (x) => onPick(x, p));
        b.textContent = shortName(j.nom);
        pn.append(b);
      } else pn.append(el("div", "", shortName(j.nom)));
      const v = lv(j);
      pv.append(el("div", "", v == null ? "" : String(v)));
    });
    const sets = mt.score ? mt.score.split(" ") : [];
    if (sets.length && sets.every((x) => /^\d+-\d+$/.test(x)))
      sc.textContent = sets.map((x) => x.split("-")[i]).join(" ");
    b.append(pn, pv, sc);
    return b;
  };
  rounds.forEach((rd, r) => {
    const x = r * (W + G),
      hd = el("div", "rh", rd.tour);
    hd.style.left = x + "px";
    inner.append(hd);
    rd.matchs.forEach((mt, m) => {
      if (!mt) return;
      const c = el("div", "mt");
      c.style.left = x + "px";
      c.style.top = cy(r, m) - CH / 2 + "px";
      c.append(block(mt.paire_1, 0, mt), block(mt.paire_2, 1, mt));
      inner.append(c);
      if (r < rounds.length - 1) {
        const x1 = x + W,
          y1 = cy(r, m),
          nx = Math.floor(m / 2),
          y2 = cy(r + 1, nx),
          x2 = (r + 1) * (W + G);
        const ln = document.createElementNS(NS, "path");
        ln.setAttribute("d", "M" + x1 + " " + y1 + "H" + (x1 + G / 2) + "V" + y2 + "H" + x2);
        ln.setAttribute(
          "class",
          "ln" + (mt.vainqueur && isMe(mt.vainqueur === 1 ? mt.paire_1 : mt.paire_2) ? " me" : "")
        );
        svg.append(ln);
      }
    });
  });
  box.append(inner);
  return box;
}
