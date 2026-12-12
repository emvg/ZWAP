import { test } from "node:test";
import assert from "node:assert/strict";
import { cfg, compute, formatPts } from "../../js/calc.js";

const round1 = (x) => Math.round(x * 10) / 10;

test("deux paires du même niveau : 50 % de chances, +20 / −20", () => {
  const r = compute(1000, 1000, cfg);
  assert.equal(r.E, 0.5);
  assert.equal(r.win, 20);
  assert.equal(r.loss, -20);
});

test("exemple de l'aide : favori (C = 0,8) gagne 8 ou perd 32", () => {
  // C = 0,8 quand l'écart de niveau vaut 400·log10(4) ≈ 240,8 points
  const r = compute(240.82, 0, cfg);
  assert.equal(round1(r.E), 0.8);
  assert.equal(round1(r.win), 8);
  assert.equal(round1(r.loss), -32);
});

test("exemple de l'aide : outsider (C = 0,2) gagne 32 ou perd 8", () => {
  const r = compute(0, 240.82, cfg);
  assert.equal(round1(r.win), 32);
  assert.equal(round1(r.loss), -8);
});

test("gain + perte = S (40) quel que soit l'écart", () => {
  for (const [a, b] of [
    [200, 3500],
    [3500, 200],
    [1050, 1500],
    [650, 650],
  ]) {
    const r = compute(a, b, cfg);
    assert.ok(Math.abs(r.win - r.loss - cfg.K) < 1e-9);
  }
});

test("formatPts : signe, une décimale, virgule", () => {
  assert.equal(formatPts(8), "+8,0");
  assert.equal(formatPts(-32), "−32,0");
  assert.equal(formatPts(0), "+0,0");
  assert.equal(formatPts(12.345), "+12,3");
});
