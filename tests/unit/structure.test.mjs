// Vérifie la cohérence du projet : fichiers référencés, liste du service worker, numéro de version.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const list = (dir, ext) =>
  fs
    .readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? list(path.join(dir, e.name), ext)
        : e.name.endsWith(ext)
          ? [path.join(dir, e.name).split(path.sep).join("/")]
          : []
    );

test("index.html : chaque feuille de style et script local existe, et toutes les feuilles css/ sont chargées", () => {
  const html = read("index.html");
  const refs = [...html.matchAll(/(?:href|src)="((?:css|js)\/[^"]+)"/g)].map((m) => m[1]);
  for (const r of refs) assert.ok(fs.existsSync(path.join(ROOT, r)), `introuvable : ${r}`);
  assert.deepEqual(refs.filter((r) => r.startsWith("css/")).sort(), list("css", ".css").sort());
  assert.ok(refs.includes("js/main.js"));
});

test("service worker : FILES contient exactement les fichiers de l'app (hors-ligne complet)", () => {
  const sw = read("sw.js");
  const files = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const f of files)
    if (f !== "./") assert.ok(fs.existsSync(path.join(ROOT, f)), `FILES contient un fichier absent : ${f}`);
  const expected = [
    "index.html",
    "manifest.json",
    "icon-192.png",
    "icon-512.png",
    ...list("css", ".css"),
    ...list("js", ".js"),
    ...list("fonts", ".woff2"),
  ];
  assert.deepEqual(files.filter((f) => f !== "./").sort(), expected.sort());
});

test("version : meta zwap-build et repère de compatibilité identiques, au bon format", () => {
  const html = read("index.html");
  const meta = html.match(/<meta name="zwap-build" content="(\d{8}-\d{4})"/);
  const legacy = html.match(/ZBUILD="(\d{8}-\d{4})"/);
  assert.ok(meta, "meta zwap-build absente");
  assert.ok(legacy, "repère ZBUILD absent");
  assert.equal(meta[1], legacy[1]);
});

test("manifest : icônes présentes", () => {
  const m = JSON.parse(read("manifest.json"));
  for (const i of m.icons || []) assert.ok(fs.existsSync(path.join(ROOT, i.src.split("?")[0])), i.src);
});

test("les modules JS ne font rien à l'import (tout démarre dans main.js)", async () => {
  for (const f of list("js", ".js").filter((f) => f !== "js/main.js")) {
    await assert.doesNotReject(import(pathToFileURL(path.join(ROOT, f)).href), f);
  }
});

test("les modules JS n'importent que des fichiers qui existent", () => {
  for (const f of list("js", ".js")) {
    const src = read(f);
    for (const m of src.matchAll(/from "(\.[^"]+)"/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), m[1])), `${f} importe ${m[1]} (absent)`);
    }
  }
});

test("polices : hébergées ici, aucune requête vers Google, fichiers référencés présents", () => {
  const html = read("index.html");
  assert.ok(!/googleapis|gstatic/.test(html), "index.html appelle encore Google Fonts");
  assert.ok(html.includes('href="css/fonts.css"'), "css/fonts.css non chargé");
  const css = read("css/fonts.css");
  const urls = [...css.matchAll(/url\("\.\.\/([^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 3, "trois graisses (500, 700, 800)");
  for (const u of urls) assert.ok(fs.existsSync(path.join(ROOT, u)), `police absente : ${u}`);
  for (const m of html.matchAll(/rel="preload" href="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(ROOT, m[1])), m[1]);
});
