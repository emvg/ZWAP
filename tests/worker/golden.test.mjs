import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./harness.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const BASELINE = path.join(here, "baseline.json");
const ENTRY = path.resolve(here, "../../worker/src/index.js");

test("Worker : mêmes réponses que la référence (toutes les routes, cas d'erreur, cache, radio, parseurs)", async () => {
  const now = await run(ENTRY);
  if (process.env.UPDATE === "1") {
    const toSave = { ...now };
    delete toSave.added;
    fs.writeFileSync(BASELINE, JSON.stringify(toSave, null, 1));
    return console.log("baseline.json mise à jour");
  }
  const { added, ...baselineNow } = now;
  assertAddedRoutes(added);
  const ref = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
  // un message par route qui diffère, pour trouver vite le problème
  for (const k of Object.keys(ref.routes)) assert.deepEqual(baselineNow.routes[k], ref.routes[k], `route ${k}`);
  for (const k of Object.keys(ref.fn)) assert.deepEqual(baselineNow.fn[k], ref.fn[k], `fonction ${k}`);
  assert.deepEqual(baselineNow.calls, ref.calls, "appels envoyés au site de la fédération");
  assert.deepEqual(baselineNow, ref);
});

// Route /api/players (ajoutée après la restructuration) : plusieurs fiches en une seule requête.
function assertAddedRoutes(added) {
  const ok = added["/api/players?ids=1113717,404404,1113718"];
  assert.equal(ok.status, 200);
  assert.deepEqual(
    Object.keys(ok.body.joueurs).sort(),
    ["1113717", "1113718", "404404"],
    "un résultat par joueur demandé"
  );
  assert.equal(ok.body.joueurs["1113717"].id, 1113717, "fiche lue");
  assert.equal(ok.body.joueurs["404404"], null, "joueur introuvable : null, sans faire échouer le lot");
  assert.ok(ok.body.joueurs["1113718"], "les autres fiches sont bien renvoyées");

  const dup = added["/api/players?ids=1113717,1113717"];
  assert.deepEqual(Object.keys(dup.body.joueurs), ["1113717"], "doublons ignorés");
  assert.equal(dup.appelsFederation, 2, "une fiche = 2 appels à la fédération (fiche + ranking)");

  const bad = added["/api/players?ids=abc,12"];
  assert.equal(bad.status, 400, "identifiants invalides");
  assert.equal(added["/api/players"].status, 400, "aucun identifiant");

  const big = added["/api/players?ids=" + Array.from({ length: 14 }, (_, i) => 1000000 + i).join(",")];
  assert.equal(Object.keys(big.body.joueurs).length, 10, "10 fiches au maximum par requête");
  assert.ok(big.appelsFederation <= 20, "reste sous la limite de 50 appels par requête du plan gratuit");

  // lite=1 : fiche sans les points, un seul appel par joueur
  const lite = added["/api/players?ids=1113717,1113718&lite=1"];
  assert.equal(lite.status, 200);
  assert.equal(lite.appelsFederation, 2, "lite : 1 appel par joueur (fiche seule)");
  assert.equal(
    lite.body.joueurs["1113717"].valeur_double,
    ok.body.joueurs["1113717"].valeur_double,
    "lite : même niveau"
  );
  assert.ok(!("points" in lite.body.joueurs["1113717"]), "lite : pas de champ points");
  const full = { ...ok.body.joueurs["1113717"] };
  delete full.points;
  assert.deepEqual(lite.body.joueurs["1113717"], full, "lite : la fiche complète moins les points");
  const bigLite = added["/api/players?ids=" + Array.from({ length: 14 }, (_, i) => 1000000 + i).join(",") + "&lite=1"];
  assert.equal(Object.keys(bigLite.body.joueurs).length, 10, "lite : 10 fiches au maximum");
  assert.ok(bigLite.appelsFederation <= 10, "lite : 10 appels au plus");

  // cat= : catégorie connue essayée en premier ; la réponse est identique à celle sans indication
  const ref = added["ref /api/tournament?id=101&player=1113717"];
  for (const c of ["111", "113", "999", "abc"]) {
    const r = added["/api/tournament?id=101&player=1113717&cat=" + c];
    assert.equal(r.status, 200, "cat=" + c);
    assert.deepEqual(r.body, ref, "cat=" + c + " : même réponse que sans indication");
  }
  assert.deepEqual(
    added["/api/tournament?id=101&player=1113717&cat=111"].categories,
    ["111"],
    "bonne indication : 1 catégorie"
  );
  assert.deepEqual(
    added["/api/tournament?id=101&player=1113717&cat=113"].categories,
    ["113", "111"],
    "mauvaise indication : elle d'abord, puis l'ordre habituel"
  );
  assert.deepEqual(
    added["/api/tournament?id=101&player=1113717&cat=999"].categories,
    ["111"],
    "catégorie inexistante ignorée"
  );
  assert.deepEqual(added["/api/tournament?id=101&player=1113717&cat=abc"].categories, ["111"], "cat invalide ignorée");
  const lost = added["/api/tournament?id=101&player=inconnu&cat=112"];
  assert.deepEqual(lost.body, added["ref /api/tournament?id=101&player=inconnu"], "joueur absent : même réponse");
  assert.equal(lost.categories[0], "112", "joueur absent : catégorie indiquée d'abord");
  assert.deepEqual(
    [...lost.categories].sort(),
    ["111", "112", "113"],
    "joueur absent : chaque catégorie une seule fois"
  );

  // Cache partagé des pages de tournoi : même réponse, mais beaucoup moins d'appels pour le 2e joueur
  const [first, second, third] = added.partage;
  assert.equal(third.status, 200);
  assert.ok(
    third.appelsFederation <= 2,
    "partage : 3e joueur, pages du tournoi déjà en cache (" + third.appelsFederation + ")"
  );
  assert.deepEqual(first.body, ref, "partage : 1er joueur, même réponse");
  assert.deepEqual(
    second.body,
    added["ref /api/tournament?id=101&player=inconnu"],
    "partage : 2e joueur, même réponse"
  );
  assert.ok(
    second.appelsFederation < first.appelsFederation,
    `partage : le 2e joueur devrait faire moins d'appels (${second.appelsFederation} contre ${first.appelsFederation})`
  );

  // Accès réservé à nos sites
  const o = added.origin;
  assert.equal(o.github.status, 200, "emvg.github.io autorisé");
  assert.equal(o.local.status, 200, "localhost:8080 autorisé (développement)");
  assert.equal(o.sansOrigin.status, 200, "sans Origin (curl, tests) autorisé");
  assert.equal(o.githubOptions.status, 200, "pré-vérification CORS de notre site autorisée");
  for (const k of ["autreSite", "autreSiteOptions", "autreSiteRadio", "autreSiteCache"]) {
    assert.equal(o[k].status, 403, `autre site refusé : ${k}`);
    assert.equal(o[k].appels, 0, `autre site : aucun appel à la fédération : ${k}`);
  }

  // « Introuvable » retenu ; erreurs de la fédération, requêtes invalides et routes inconnues non retenues
  const n = added.introuvable;
  assert.equal(n.premier.status, 404);
  assert.ok(n.premier.appels > 0);
  assert.equal(n.second.status, 404);
  assert.equal(
    n.second.appels,
    0,
    "2e demande d'un tournoi introuvable : réponse retenue, la fédération n'est pas interrogée"
  );
  assert.equal(n.erreurFederation1.status, 502);
  assert.ok(
    n.erreurFederation2.appels > 0,
    "une erreur 502 de la fédération n'est pas retenue (le nouvel essai doit pouvoir réussir)"
  );
  assert.equal(n.requeteInvalide2.status, 400);
  assert.equal(n.routeInconnue2.status, 404);
}
