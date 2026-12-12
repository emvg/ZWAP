// Crée (une fois) un faux dossier radio : tracks.json + un « mp3 » de silence (quelques images MPEG valides).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function makeRadioFixture() {
  const dir = path.join(os.tmpdir(), "zwap-radio-fixture");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "tracks.json"), JSON.stringify([{ t: "X", a: "Y", f: "mix.mp3" }]));
  // MPEG-1 couche III, 128 kb/s, 44,1 kHz : en-tête FF FB 90 00 + 413 octets nuls = 1 image de silence (417 octets)
  const frame = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]);
  fs.writeFileSync(path.join(dir, "mix.mp3"), Buffer.concat(Array.from({ length: 300 }, () => frame)));
  return dir;
}
