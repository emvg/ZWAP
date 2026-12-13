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

// Lit une date avec heure sous plusieurs écritures : « 12/12/2026 10:00 », « 12/12/2026 à 10h30 », « 2026-12-12 10:00 »,
// « 12-12-26 10h »… -> { y, m, d, h, mi } (null si la date ou l'heure manque).
export function parseDateTime(s) {
  const txt = String(s || ""),
    time = txt.match(/(?:^|[^\d])(\d{1,2})\s*(?::|h|H)\s*(\d{2})?(?!\d)/);
  const day = parseDay(txt);
  if (!day || !time) return null;
  const h = +time[1],
    mi = +(time[2] || 0);
  return h < 24 && mi < 60 ? { ...day, h, mi } : null;
}
function parseDay(s) {
  const txt = String(s || "");
  let m = txt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = txt.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/);
  if (!m) return null;
  const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
  return +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31 ? { y, m: +m[2], d: +m[1] } : null;
}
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
      if (!a) {
        // heure illisible : on garde au moins le jour (journée entière), avec l'horaire du site dans le titre
        const d = parseDay(e.start);
        if (!d) return;
        const nx = new Date(d.y, d.m - 1, d.d + 1);
        lines[3] = "SUMMARY:" + esc(e.title + " \u2013 " + e.start);
        lines.push(
          "DTSTART;VALUE=DATE:" + dayStr(d),
          "DTEND;VALUE=DATE:" + nx.getFullYear() + pad(nx.getMonth() + 1) + pad(nx.getDate())
        );
        if (e.place) lines.push("LOCATION:" + esc(e.place));
        if (e.details) lines.push("DESCRIPTION:" + esc(e.details));
        lines.push("END:VEVENT");
        L.push(...lines);
        count++;
        return;
      }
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

// Petit message temporaire en bas de l'écran (sinon on ne voit pas si le bouton a servi à quelque chose).
function toast(msg) {
  const old = document.getElementById("zcal-toast");
  if (old) old.remove();
  const t = document.createElement("div");
  t.id = "zcal-toast";
  t.setAttribute("role", "status");
  t.textContent = msg;
  t.style.cssText =
    "position:fixed;left:12px;right:12px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:3000;padding:12px 16px;border-radius:14px;background:#102a55;color:#fff;font-size:14px;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.3)";
  document.body.append(t);
  setTimeout(() => t.remove(), 4500);
}

function download(filename, ics) {
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" })),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Propose le fichier à l'agenda : feuille « Partager » du téléphone si elle accepte les fichiers (l'utilisateur choisit
// son application d'agenda), sinon téléchargement du .ics (PC). Renvoie false s'il n'y avait rien à ajouter.
export async function addToCalendar(prefix, events) {
  // nom de fichier propre à l'événement (« padel-match-2026-12-17-1800.ics ») : le navigateur ne croit plus à un doublon
  const a = events.length && (parseDateTime(events[0].start) || parseDay((events[0].day || [])[0])),
    filename =
      prefix.replace(/\.ics$/, "") +
      (a ? "-" + a.y + "-" + pad(a.m) + "-" + pad(a.d) + (a.h != null ? "-" + pad(a.h) + pad(a.mi) : "") : "") +
      (events.length > 1 ? "-" + events.length + "matchs" : "") +
      ".ics";
  const ics = buildIcs(events);
  if (!ics) {
    const seen = events.map((e) => e.start || (e.day || []).join(" au ") || "(vide)").join(" | "),
      build = (document.querySelector('meta[name="zwap-build"]') || {}).content || "?";
    toast("Horaire non reconnu : \u00ab " + seen.slice(0, 120) + " \u00bb (version " + build + ")");
    return false;
  }
  try {
    const file = new File([ics], filename, { type: "text/calendar" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Padel" });
      return true;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return true; // l'utilisateur a refermé la feuille de partage
  }
  try {
    download(filename, ics);
    toast("Fichier d'agenda téléchargé : ouvrez-le pour l'ajouter à votre calendrier.");
  } catch {
    toast("Impossible de créer le fichier d'agenda.");
  }
  return true;
}
