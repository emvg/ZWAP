import { test } from "node:test";
import assert from "node:assert/strict";
import { dateNumber, formatDateRange, formatPercent, fullName, shortName } from "../../js/util/format.js";

test("formatDateRange : un jour, même mois, même année, années différentes", () => {
  assert.equal(formatDateRange("05/12/2026", "05/12/2026"), "05/12/2026");
  assert.equal(formatDateRange("05/12/2026", "07/12/2026"), "05–07/12/2026");
  assert.equal(formatDateRange("30/11/2026", "02/12/2026"), "30/11–02/12/2026");
  assert.equal(formatDateRange("30/12/2026", "02/01/2027"), "30/12/2026–02/01/2027");
});

test("formatDateRange : date de début absente ou mal formée", () => {
  assert.equal(formatDateRange("", ""), "");
  assert.equal(formatDateRange(null, "05/12/2026"), "");
  assert.equal(formatDateRange("05/12/2026", ""), "05/12/2026");
});

test("dateNumber : JJ/MM/AAAA devient AAAAMMJJ (pour comparer)", () => {
  assert.equal(dateNumber("05/12/2026"), 20261205);
  assert.ok(dateNumber("31/12/2026") < dateNumber("01/01/2027"));
  assert.equal(dateNumber("2026-12-05"), null);
  assert.equal(dateNumber(undefined), null);
});

test("formatPercent", () => {
  assert.equal(formatPercent(0.5), "50%");
  assert.equal(formatPercent(0.846), "85%");
});

test("fullName : « NOM Prénom » devient « Prénom NOM »", () => {
  assert.equal(fullName("WARNY Jacques"), "Jacques WARNY");
  assert.equal(fullName("DE LA CRUZ Juan Carlos"), "Juan Carlos DE LA CRUZ");
  assert.equal(fullName("Jacques"), "Jacques");
  assert.equal(fullName(""), "");
  assert.equal(fullName(null), "");
});

test("shortName : initiale + nom", () => {
  assert.equal(shortName("WARNY Jacques"), "J. WARNY");
  assert.equal(shortName("Jacques Warny"), "J. WARNY");
  assert.equal(shortName(""), "?");
  assert.equal(shortName("Pelé"), "Pelé");
});
