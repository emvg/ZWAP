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
    fs.writeFileSync(BASELINE, JSON.stringify(now, null, 1));
    return console.log("baseline.json mise à jour");
  }
  const ref = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
  // un message par route qui diffère, pour trouver vite le problème
  for (const k of Object.keys(ref.routes)) assert.deepEqual(now.routes[k], ref.routes[k], `route ${k}`);
  for (const k of Object.keys(ref.fn)) assert.deepEqual(now.fn[k], ref.fn[k], `fonction ${k}`);
  assert.deepEqual(now.calls, ref.calls, "appels envoyés au site de la fédération");
  assert.deepEqual(now, ref);
});
