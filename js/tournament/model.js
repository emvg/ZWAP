// Calculs sur les paires et les tableaux (clés de paires, vainqueur d'un score, probabilités sur l'arbre).
import { cfg, compute } from "../calc.js";

export const pairNames = (p) => p.joueurs.map((j) => j.nom).join(" / ");

export const pairKey = (p) =>
  p.joueurs
    .map((j) => j.id || j.nom)
    .sort()
    .join("|");

export const flipScore = (s) =>
  s
    .split(" ")
    .map((x) => x.split("-").reverse().join("-"))
    .join(" ");

export const scoreWinner = (s) => {
  let a = 0,
    b = 0;
  s.split(" ").forEach((x) => {
    const q = x.split("-").map(Number);
    if (q[0] > q[1]) a++;
    else if (q[1] > q[0]) b++;
  });
  return a > b ? 1 : b > a ? 2 : 0;
};

export const anyScore = (t) =>
  []
    .concat(
      t.poule_info ? t.poule_info.matchs : [],
      t.tableau_info ? t.tableau_info.rounds.flatMap((r) => r.matchs.filter(Boolean)) : []
    )
    .some((m) => m.score);

// Probabilités sur l’arbre : pour chaque case, la loi de la paire qui l’occupera (connue = 100 %,
// sinon vainqueur du match précédent, pondéré par les chances de chacun).
export function bracketModel(rounds, R, myKey) {
  const E = (a, b) => {
    const x = R(a),
      y = R(b);
    return x == null || y == null ? 0.5 : compute(x, y, cfg).E;
  };
  const memo = {};
  const put = (d, k, pair, p) => {
    const o = d.get(k);
    if (o) o.p += p;
    else d.set(k, { p: p, pair: pair });
  };
  const side = (r, m, s) => {
    const k = r + "." + m + "." + s;
    if (memo[k]) return memo[k];
    const mt = rounds[r].matchs[m],
      pr = mt && (s ? mt.paire_2 : mt.paire_1),
      d = new Map();
    if (pr && pr.joueurs.length) d.set(pairKey(pr), { p: 1, pair: pr });
    else if (r > 0) win(r - 1, 2 * m + s).forEach((v, k2) => d.set(k2, { p: v.p, pair: v.pair }));
    return (memo[k] = d);
  };
  const win = (r, m) => {
    const k = r + "." + m + "w";
    if (memo[k]) return memo[k];
    const mt = rounds[r].matchs[m],
      d = new Map();
    if (mt && mt.vainqueur) {
      const w = mt.vainqueur === 1 ? mt.paire_1 : mt.paire_2;
      if (w && w.joueurs.length) d.set(pairKey(w), { p: 1, pair: w });
      return (memo[k] = d);
    }
    side(r, m, 0).forEach((a, ka) =>
      side(r, m, 1).forEach((b, kb) => {
        const e = E(a.pair, b.pair),
          w = a.p * b.p;
        put(d, ka, a.pair, w * e);
        put(d, kb, b.pair, w * (1 - e));
      })
    );
    return (memo[k] = d);
  };
  const path = [];
  rounds.forEach((rd, r) =>
    rd.matchs.forEach((mt, m) =>
      [0, 1].forEach((s) => {
        const me = side(r, m, s).get(myKey);
        if (!me || me.p < 0.001) return;
        const opp = [...side(r, m, 1 - s).values()].sort((a, b) => b.p - a.p),
          tot = opp.reduce((a, o) => a + o.p, 0);
        const wc = tot ? opp.reduce((a, o) => a + o.p * E(me.pair, o.pair), 0) / tot : null;
        path.push({
          tour: rd.tour,
          mt: mt,
          reach: me.p,
          opps: opp.slice(0, 2),
          tot: tot,
          winChance: wc,
          played: !!(mt && mt.vainqueur),
          won: !!(mt && mt.vainqueur === s + 1),
        });
      })
    )
  );
  const fin = win(rounds.length - 1, 0).get(myKey);
  return { path: path, champ: fin ? fin.p : 0 };
}
