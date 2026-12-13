import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIcs, parseDateTime } from "../../js/util/calendar.js";

test("date avec heure lue, texte sans heure refusé", () => {
  assert.deepEqual(parseDateTime("12/12/2026 10:00"), { y: 2026, m: 12, d: 12, h: 10, mi: 0 });
  assert.equal(parseDateTime("12/12/2026"), null);
});

test("match : heure de début, fin 90 minutes plus tard (même à minuit passé), rappel 1 h avant", () => {
  const ics = buildIcs([
    { uid: "a", title: "Padel; test, ok", start: "31/12/2026 23:30", place: "Club", details: "a\nb" },
  ]);
  assert.match(ics, /DTSTART:20261231T233000\r\n/);
  assert.match(ics, /DTEND:20270101T010000\r\n/);
  assert.match(ics, /SUMMARY:Padel\\; test\\, ok\r\n/);
  assert.match(ics, /DESCRIPTION:a\\nb\r\n/);
  assert.match(ics, /TRIGGER:-PT1H/);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
});

test("tournoi : journées entières, fin exclue (le lendemain du dernier jour)", () => {
  const ics = buildIcs([{ uid: "b", title: "T", day: ["30/12/2026", "31/12/2026"] }]);
  assert.match(ics, /DTSTART;VALUE=DATE:20261230\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270101\r\n/);
  assert.doesNotMatch(ics, /VALARM/);
});

test("rien de valide : pas de fichier ; lignes longues coupées à 75 caractères", () => {
  assert.equal(buildIcs([{ uid: "c", title: "x", start: "n'importe quoi" }]), null);
  const ics = buildIcs([{ uid: "d", title: "x".repeat(200), start: "01/01/2026 10:00" }]);
  assert.ok(ics.split("\r\n").every((l) => l.length <= 75));
});
