// Empreinte des fichiers de l'app (ceux que le service worker met en cache). Sert à détecter qu'un fichier a changé sans que
// « npm run bump » ait été lancé : dans ce cas les téléphones ne recevraient pas la nouvelle version.
// Les fins de ligne (Windows / Linux) et le numéro de version d'index.html ne comptent pas.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function appFiles(root) {
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const list = sw.match(/const FILES = \[([\s\S]*?)\];/)[1];
  return [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((f) => f !== "./");
}

export function fingerprint(root) {
  const h = crypto.createHash("sha1");
  for (const f of appFiles(root).sort()) {
    let buf = fs.readFileSync(path.join(root, f));
    if (/\.(html|js|css|json)$/.test(f)) {
      let t = buf.toString("utf8").replace(/\r\n/g, "\n");
      if (f === "index.html") t = t.replace(/\d{8}-\d{4}/g, "BUILD");
      buf = Buffer.from(t);
    }
    h.update(f + "\0")
      .update(buf)
      .update("\0");
  }
  return h.digest("hex").slice(0, 12);
}
