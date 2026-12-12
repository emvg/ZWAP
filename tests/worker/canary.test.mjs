// Vérifie le contrôle « canari » lui-même, sur le faux site de la fédération du banc d'essai :
// il doit réussir sur des pages normales et signaler précisément ce qui casse.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./harness.mjs";
import { runChecks } from "../../scripts/canary-checks.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
await run(path.resolve(here, "../../worker/src/index.js")); // installe le faux site (globalThis.fetch)
const fakeSite = globalThis.fetch;
const byName = (results) => Object.fromEntries(results.map((r) => [r.name, r.ok]));

test("canari : pages normales → tous les contrôles réussissent", async () => {
  globalThis.fetch = fakeSite;
  const results = await runChecks("1113717");
  const failed = results.filter((r) => !r.ok);
  assert.deepEqual(failed, [], "contrôles en échec : " + failed.map((r) => `${r.name} (${r.detail})`).join(" ; "));
  assert.ok(results.length >= 9);
});

test("canari : la fiche joueur change de forme → le contrôle de la fiche échoue, pas les autres", async () => {
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.pathname.startsWith("/Players/Detail/"))
      return new Response("<html><body><p>nouvelle mise en page</p></body></html>");
    return fakeSite(url, init);
  };
  const r = byName(await runChecks("1113717"));
  assert.equal(r["fiche joueur (nom, niveau, club, dates)"], false);
  assert.equal(r["liste des tournois à venir"], true);
});

test("canari : le site de la fédération est en panne → tout est signalé", async () => {
  globalThis.fetch = async () => new Response("erreur", { status: 500 });
  const results = await runChecks("1113717");
  assert.ok(
    results.every((r) => !r.ok),
    "tous les contrôles échouent"
  );
  globalThis.fetch = fakeSite;
});

test("canari : les victoires/défaites ne sont plus reconnues → signalé", async () => {
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.pathname === "/Players/VictoryDefeat") return new Response("<html><body>Rien ici</body></html>");
    return fakeSite(url, init);
  };
  const r = byName(await runChecks("1113717"));
  assert.equal(r["victoires et défaites (match par match)"], false);
  globalThis.fetch = fakeSite;
});
