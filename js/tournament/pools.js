// Fenêtre « Poules du tournoi » : toucher la pastille de sa poule permet de voir le classement des autres poules.
import { $, el } from "../util/dom.js";
import { afterSheetClose, closeSheet, playerLines, pushSheetState } from "../player/fiche.js";
import { openPlayerSheet } from "../player/stats.js";

// pools = [{ nom, equipes }], isMe(paire) : la paire est la mienne, lv(joueur) : niveau affiché, tournament : numéro du tournoi,
// first : poule à afficher d'abord (par défaut la mienne). Toucher un joueur ouvre son aperçu ; en le fermant, on revient ici.
export function openPoolsSheet(pools, isMe, lv, tournament, first) {
  const box = $("sheetbox"),
    cl = el("button", "sx", "\u00d7"),
    list = el("div", "zpl"),
    chips = el("div", "zpc");
  let sel =
    first != null
      ? first
      : Math.max(
          0,
          pools.findIndex((q) => q.equipes.some(isMe))
        );
  // Le joueur remplace la liste dans la même fenêtre (sans la fermer) ; en le fermant on revient à la liste.
  const pick = (j) =>
    openPlayerSheet(
      { id: j.id, nom: j.nom },
      { preview: true, tournament, back: () => openPoolsSheet(pools, isMe, lv, tournament, sel) }
    );
  cl.type = "button";
  cl.setAttribute("aria-label", "Fermer");
  cl.onclick = closeSheet;
  const draw = () => {
    [...chips.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === sel)));
    const q = pools[sel],
      rows = q.equipes.map((e, i) => {
        const st = e.statistiques || {},
          r = el("div", "rk" + (isMe(e) ? " me" : ""));
        r.append(
          el("span", "n", String(i + 1)),
          playerLines(e, lv, pick),
          el("span", "vd", (st.V || 0) + " \u2013 " + (st.D || 0))
        );
        return r;
      });
    list.replaceChildren(...rows);
  };
  pools.forEach((q, i) => {
    const b = el("button", "zpp", (q.nom || "Poule " + (i + 1)) + (q.equipes.some(isMe) ? " \u00b7 moi" : ""));
    b.type = "button";
    b.onclick = () => {
      sel = i;
      draw();
    };
    chips.append(b);
  });
  box.setAttribute("aria-label", "Poules du tournoi");
  afterSheetClose(null);
  box.replaceChildren(cl, el("h3", "", "Poules du tournoi"), chips, list);
  box.classList.add("tall");
  $("sheet").hidden = false;
  pushSheetState();
  draw();
  const mine = chips.children[sel];
  if (mine && mine.scrollIntoView) mine.scrollIntoView({ inline: "center", block: "nearest" });
}
