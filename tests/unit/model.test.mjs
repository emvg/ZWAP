import { test } from "node:test";
import assert from "node:assert/strict";
import { anyScore, bracketModel, flipScore, pairKey, pairNames, scoreWinner } from "../../js/tournament/model.js";

const pair = (a, b) => ({
  joueurs: [
    { id: a, nom: "N" + a },
    { id: b, nom: "N" + b },
  ],
});

test("pairKey ne dépend pas de l'ordre des joueurs", () => {
  assert.equal(pairKey(pair("2", "1")), pairKey(pair("1", "2")));
  assert.equal(pairKey(pair("1", "2")), "1|2");
});

test("pairNames", () => assert.equal(pairNames(pair("1", "2")), "N1 / N2"));

test("scoreWinner : la paire qui gagne le plus de sets", () => {
  assert.equal(scoreWinner("6-4 3-6 6-2"), 1);
  assert.equal(scoreWinner("4-6 6-7"), 2);
  assert.equal(scoreWinner("6-4 4-6"), 0);
  assert.equal(scoreWinner(""), 0);
});

test("flipScore : on voit le score du point de vue de l'autre paire", () => {
  assert.equal(flipScore("6-4 3-6 7-5"), "4-6 6-3 5-7");
});

test("anyScore : vrai dès qu'un match a un score", () => {
  assert.equal(anyScore({}), false);
  assert.equal(anyScore({ poule_info: { matchs: [{ score: "" }] } }), false);
  assert.equal(anyScore({ poule_info: { matchs: [{ score: "6-0" }] } }), true);
  assert.equal(anyScore({ tableau_info: { rounds: [{ matchs: [null, { score: "6-1" }] }] } }), true);
});

test("bracketModel : demi-finale jouée → ma paire est en finale à 100 %", () => {
  const me = pair("1", "2"),
    other = pair("3", "4"),
    a = pair("5", "6"),
    b = pair("7", "8");
  const rounds = [
    {
      tour: "1/2 FINALE",
      matchs: [
        { paire_1: me, paire_2: other, vainqueur: 1 },
        { paire_1: a, paire_2: b, vainqueur: 0 },
      ],
    },
    { tour: "FINALE", matchs: [{ paire_1: { joueurs: [] }, paire_2: { joueurs: [] }, vainqueur: 0 }] },
  ];
  const R = () => 1000; // tout le monde au même niveau
  const m = bracketModel(rounds, R, pairKey(me));
  const finale = m.path.find((x) => x.tour === "FINALE");
  assert.equal(finale.reach, 1);
  assert.equal(finale.winChance, 0.5);
  assert.equal(m.champ, 0.5);
});
