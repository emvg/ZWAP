// Onglet Calcul : formule des points, choix des niveaux et affichage du résultat.
import { drawTournament } from "./tournament/detail.js";

const LADDER = [50, 100, 200, 300, 400, 500, 700, 1000];

export const cfg = {
  K: 40,
  bonus: 0,
  scale: 400,
  pts: { 50: 200, 100: 325, 200: 650, 300: 1050, 400: 1500, 500: 2000, 700: 2700, 1000: 3500 },
};

const state = { me: [100, 100], opp: [100, 100] };

// Pour changer de système de points, ne modifier que cette fonction.
export function compute(myR, oppR, c) {
  const E = 1 / (1 + Math.pow(10, (oppR - myR) / c.scale));
  return { E: E, win: c.K * (1 - E) + c.bonus, loss: c.K * (0 - E) };
}

function team(id, arr) {
  const el = document.getElementById(id);
  el.innerHTML = "";
  arr.forEach((lv, i) => {
    const idx = LADDER.indexOf(lv);
    const row = document.createElement("div");
    row.className = "p";
    row.innerHTML =
      "<small>Joueur " +
      (i + 1) +
      '</small><div class="st"><button aria-label="Baisser le niveau"' +
      (idx === 0 ? " disabled" : "") +
      '>−</button><span class="lvl">P' +
      lv +
      '</span><button aria-label="Monter le niveau"' +
      (idx === LADDER.length - 1 ? " disabled" : "") +
      ">+</button></div>";
    const b = row.querySelectorAll("button");
    b[0].onclick = () => {
      arr[i] = LADDER[idx - 1];
      render();
    };
    b[1].onclick = () => {
      arr[i] = LADDER[idx + 1];
      render();
    };
    el.appendChild(row);
  });
}

const avg = (a) => a.reduce((s, l) => s + cfg.pts[l], 0) / a.length;

export const formatPts = (n) => (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(1).replace(".", ",");

function render() {
  team("me", state.me);
  team("opp", state.opp);
  const r = compute(avg(state.me), avg(state.opp), cfg);
  document.getElementById("prob").textContent = Math.round(r.E * 100) + "%";
  document.getElementById("barfill").style.width = r.E * 100 + "%";
  document.getElementById("win").textContent = formatPts(r.win);
  document.getElementById("loss").textContent = formatPts(r.loss);
  drawTournament();
}

export function init() {
  render();
}
