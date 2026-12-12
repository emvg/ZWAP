// Barre d'onglets (Joueur / Tournois / Calcul).
import { loadTournamentsTab } from "./tournaments.js";

const tabs = [
  ["t2", "v2"],
  ["t3", "v3"],
  ["t1", "v1"],
];

export function init() {
  tabs.forEach(([t]) => {
    document.getElementById(t).onclick = () => {
      tabs.forEach(([a, b]) => {
        document.getElementById(a).setAttribute("aria-selected", a === t);
        document.getElementById(b).hidden = a !== t;
      });
      if (t === "t3") loadTournamentsTab();
    };
  });
}
