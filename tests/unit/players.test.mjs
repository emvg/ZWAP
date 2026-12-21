import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Faux stockage local et faux Worker (aucun réseau).
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
let calls = [];
let behaviour = {};
globalThis.fetch = async (url) => {
  const u = new URL(url);
  calls.push(u.pathname + u.search);
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  if (u.pathname === "/api/players") {
    if (behaviour.batchDown) return reply(500, { error: "KO" });
    const ids = u.searchParams.get("ids").split(",");
    return reply(200, {
      joueurs: Object.fromEntries(
        ids.map((i) => [
          i,
          behaviour.nullFor === i
            ? null
            : behaviour.oldWorker || u.searchParams.get("lite") !== "1"
              ? { id: i, valeur_double: Number(i) / 10, points: { md: 1 } }
              : { id: i, valeur_double: Number(i) / 10 },
        ])
      ),
    });
  }
  if (u.pathname === "/api/player") {
    const i = u.searchParams.get("id");
    return reply(200, { id: i, valeur_double: Number(i) / 10, points: { md: 1 } });
  }
  return reply(404, { error: "?" });
};

const { app } = await import("../../js/app-state.js");
const { getPlayer, getPlayers } = await import("../../js/player/data.js");

beforeEach(() => {
  store.clear();
  app.playerCache = null;
  calls = [];
  behaviour = {};
});

const ids = (n) => Array.from({ length: n }, (_, i) => String(1000 + i));

test("getPlayers : 25 joueurs inconnus = 3 requêtes groupées (10 + 10 + 5), aucune requête individuelle", async () => {
  const list = ids(25);
  const r = await getPlayers(list);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.startsWith("/api/players?ids=")));
  assert.deepEqual(
    calls.map((c) => c.split("=")[1].split(",").length).sort((a, b) => b - a),
    [10, 10, 5]
  );
  assert.equal(Object.keys(r).length, 25);
  assert.equal(r["1003"].valeur_double, 100.3);
});

test("getPlayers : les fiches déjà connues ne sont plus demandées", async () => {
  await getPlayers(ids(12));
  calls = [];
  await getPlayers(ids(12));
  assert.equal(calls.length, 0);
  await getPlayers(ids(14));
  assert.equal(calls.length, 1);
  assert.equal(calls[0], "/api/players?ids=1012,1013&lite=1");
});

test("getPlayers : une fiche manquante dans le lot est redemandée seule", async () => {
  behaviour = { nullFor: "1002" };
  const r = await getPlayers(ids(5));
  assert.deepEqual(
    calls.filter((c) => c.startsWith("/api/player?")),
    ["/api/player?id=1002"]
  );
  assert.equal(r["1002"].valeur_double, 100.2);
});

test("getPlayers : si la route groupée est en panne, retour aux requêtes une par une", async () => {
  behaviour = { batchDown: true };
  const r = await getPlayers(ids(3));
  assert.equal(calls.filter((c) => c.startsWith("/api/player?")).length, 3);
  assert.equal(Object.keys(r).length, 3);
});

test("getPlayers : liste vide", async () => {
  assert.deepEqual(await getPlayers([]), {});
  assert.equal(calls.length, 0);
});

test("getPlayers : fiches demandées sans les points (lite) ; la fiche d'un joueur est ensuite lue en entier", async () => {
  const r = await getPlayers(ids(3));
  assert.ok(calls.every((c) => c.endsWith("&lite=1")));
  assert.equal(r["1001"].valeur_double, 100.1);
  calls = [];
  const full = await getPlayer("1001");
  assert.deepEqual(calls, ["/api/player?id=1001"], "fiche lite : pas utilisée pour afficher la fiche");
  assert.deepEqual(full.points, { md: 1 });
  calls = [];
  await getPlayer("1001");
  await getPlayers(["1001"]);
  assert.equal(calls.length, 0, "fiche complète gardée et réutilisée pour le niveau");
});

test("getPlayers : un Worker plus ancien renvoie la fiche complète, elle est gardée comme complète", async () => {
  behaviour = { oldWorker: true };
  await getPlayers(ids(2));
  calls = [];
  const full = await getPlayer("1000");
  assert.equal(calls.length, 0);
  assert.deepEqual(full.points, { md: 1 });
});
