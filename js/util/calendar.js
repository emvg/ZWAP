// Ajout à l'agenda du téléphone : on fabrique un petit fichier .ics que le téléphone propose d'ouvrir dans son calendrier.
// Heures « flottantes » (sans fuseau) : l'événement tombe à l'heure affichée sur le site, dans le fuseau du téléphone.

const pad = (n) => String(n).padStart(2, "0");
const esc = (s) =>
  String(s || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

// Lignes de plus de 75 caractères : coupées, la suite commence par une espace (règle du format).
const fold = (l) => (l.length <= 74 ? l : l.slice(0, 74) + "\r\n" + fold(" " + l.slice(74)));

// « 12/12/2026 10:00 » -> { y, m, d, h, mi } (null si ce n'est pas une date avec heure)
export function parseDateTime(s) {
  const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
  return m ? { y: +m[3], m: +m[2], d: +m[1], h: +m[4], mi: +m[5] } : null;
}
const parseDay = (s) => {
  const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? { y: +m[3], m: +m[2], d: +m[1] } : null;
};
const dayStr = (o) => "" + o.y + pad(o.m) + pad(o.d);

// Événements : { uid, title, start: "jj/mm/aaaa hh:mm", minutes } ou { uid, title, day: ["jj/mm/aaaa", "jj/mm/aaaa"] } (journées entières),
// avec en plus place (lieu) et details (texte). Renvoie le texte du fichier .ics (null s'il n'y a aucun événement valide).
export function buildIcs(events) {
  const n = new Date(),
    stamp =
      "" +
      n.getUTCFullYear() +
      pad(n.getUTCMonth() + 1) +
      pad(n.getUTCDate()) +
      "T" +
      pad(n.getUTCHours()) +
      pad(n.getUTCMinutes()) +
      pad(n.getUTCSeconds()) +
      "Z";
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ZWAP//Padel//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  let count = 0;
  events.forEach((e) => {
    const lines = ["BEGIN:VEVENT", "UID:" + e.uid + "@zwap", "DTSTAMP:" + stamp, "SUMMARY:" + esc(e.title)];
    if (e.start) {
      const a = parseDateTime(e.start);
      if (!a) return;
      const end = new Date(a.y, a.m - 1, a.d, a.h, a.mi + (e.minutes || 90));
      lines.push(
        "DTSTART:" + dayStr(a) + "T" + pad(a.h) + pad(a.mi) + "00",
        "DTEND:" +
          end.getFullYear() +
          pad(end.getMonth() + 1) +
          pad(end.getDate()) +
          "T" +
          pad(end.getHours()) +
          pad(end.getMinutes()) +
          "00"
      );
    } else if (e.day) {
      const a = parseDay(e.day[0]),
        b = parseDay(e.day[1] || e.day[0]);
      if (!a || !b) return;
      const next = new Date(b.y, b.m - 1, b.d + 1); // la fin d'un événement « journée entière » est exclue
      lines.push(
        "DTSTART;VALUE=DATE:" + dayStr(a),
        "DTEND;VALUE=DATE:" + next.getFullYear() + pad(next.getMonth() + 1) + pad(next.getDate())
      );
    } else return;
    if (e.place) lines.push("LOCATION:" + esc(e.place));
    if (e.details) lines.push("DESCRIPTION:" + esc(e.details));
    if (e.start)
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(e.title), "TRIGGER:-PT1H", "END:VALARM");
    lines.push("END:VEVENT");
    L.push(...lines);
    count++;
  });
  L.push("END:VCALENDAR");
  return count ? L.map(fold).join("\r\n") + "\r\n" : null;
}

// Propose le fichier au téléphone (qui ouvre son agenda). Renvoie false s'il n'y avait rien à ajouter.
export function addToCalendar(filename, events) {
  const ics = buildIcs(events);
  if (!ics) return false;
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" })),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
