// Données simulées de l'API (le vrai site n'est pas joignable depuis le bac à sable).
// Elles couvrent : joueur, stats, matchs, tournois (poule, tableau, à venir), clubs, radio.
export const NOW = new Date("2026-12-12T10:00:00+01:00");
const P = (id, nom, valeur) => ({ nom, id: String(id), valeur });
const pair = (a, b, st) => ({ joueurs: [a, b], club: "Club X", statistiques: st || {} });
const ME = P(1113717, "CLEVEN Hamilton", 500),
  PART = P(2, "DELVAUX Jordan", 1000);
const A = pair(P(11, "MARTIN Paul", 700), P(12, "DUPONT Luc", 500));
const B = pair(P(13, "LEROY Marc", 400), P(14, "SIMON Tom", 300));
const C = pair(P(15, "PETIT Jean", 1000), P(16, "MOREAU Eric", 700));
const D = pair(P(17, "ROUX Alain", 200), P(18, "FABRE Yves", 100));
const mine = pair(ME, PART, { V: 2, D: 0 });
const mt = (p1, p2, score, v, tour) => ({
  tour,
  horaire: "12/12/2026 10:00",
  score,
  vainqueur: v,
  paire_1: p1,
  paire_2: p2,
});

export const players = {
  1113717: {
    id: 1113717,
    nom: "CLEVEN Hamilton",
    valeur_double: 500,
    saison: 2027,
    premiere_affiliation: "19/01/2024",
    actif_depuis: "19/01/2024",
    club: { id: 1915, nom: "Tero Padel Waterloo" },
    victoires: 14,
    defaites: 9,
    points: {
      md: { pts: 3325, rang: 36 },
      mx: null,
      tournois: 2745,
      interclubs: 580,
      events: [
        { t: "T", nom: "High 5 Padel", date: "2026-01-18", cat: "MD 500", res: "1/2 Finaliste", pts: 405 },
        { t: "T", nom: "Roch4Padel Club", date: "2026-03-07", cat: "MD 700", res: "Vainqueur", pts: 900 },
        { t: "I", nom: "Tero vs Mokko", date: "2026-04-11", cat: "Open 500", res: "1 2", pts: 125 },
        { t: "T", nom: "Open Limelette", date: "2026-05-02", cat: "MD 500", res: "Finaliste", pts: 630 },
        { t: "T", nom: "Masters Brabant", date: "2026-08-15", cat: "MD 700", res: "1/4 Finaliste", pts: 310 },
        { t: "I", nom: "Tero vs Waterloo B", date: "2026-09-20", cat: "Open 500", res: "1 2", pts: 90 },
        { t: "T", nom: "High 5 Padel", date: "2026-10-04", cat: "MD 500", res: "Vainqueur", pts: 450 },
        { t: "T", nom: "La Casa", date: "2026-12-02", cat: "MD 700", res: "1/2 Finaliste", pts: 300 },
      ],
    },
  },
  2: {
    id: 2,
    nom: "DELVAUX Jordan",
    valeur_double: 1000,
    saison: 2027,
    premiere_affiliation: "01/09/2015",
    actif_depuis: "01/09/2015",
    club: { id: 3, nom: "Padel Limelette" },
    points: null,
  },
  5: {
    id: 5,
    nom: "WARNY Jacques",
    valeur_double: 200,
    saison: 2027,
    premiere_affiliation: "01/09/2019",
    actif_depuis: "01/09/2019",
    club: null,
    points: {
      md: { pts: 800, rang: 900 },
      mx: null,
      tournois: 600,
      interclubs: 200,
      events: [{ t: "T", nom: "Mini Open", date: "2026-10-01", cat: "MD 200", res: "Vainqueur", pts: 200 }],
    },
  },
};
for (const [id, v] of [
  [11, 700],
  [12, 500],
  [13, 400],
  [14, 300],
  [15, 1000],
  [16, 700],
  [17, 200],
  [18, 100],
])
  players[id] = {
    id,
    nom: "JOUEUR " + id,
    valeur_double: v,
    saison: 2027,
    premiere_affiliation: "01/01/2020",
    club: null,
    points: null,
  };

const mk = (n, d, sc, w, p) => ({
  t: "T",
  nom: n,
  date: d,
  cat: "MD500",
  par: { nom: p, p: 500 },
  pts: 1000,
  adv: [
    { nom: "ADV A", p: 500 },
    { nom: "ADV B", p: 400 },
  ],
  ptsAdv: 900,
  score: sc,
  w,
});
export const matchsFix = {
  depuis: "2026-06-22",
  v: [
    {
      t: "T",
      nom: "ROCH4PADEL CLUB",
      date: "2026-12-05",
      cat: "MD700 Masters",
      par: { nom: "DELVAUX Jordan", p: 1000 },
      pts: 1500,
      adv: [
        { nom: "MYLONAS Adonis", p: 700 },
        { nom: "CLAERHOUDT Maxime", p: 700 },
      ],
      ptsAdv: 1400,
      score: "6/4-6/0",
    },
    {
      t: "T",
      nom: "ROCH4PADEL CLUB",
      date: "2026-12-04",
      cat: "MD700 Masters",
      par: { nom: "DELVAUX Jordan", p: 1000 },
      pts: 1500,
      adv: [
        { nom: "ADV C", p: 700 },
        { nom: "ADV D", p: 500 },
      ],
      ptsAdv: 1200,
      score: "0/6-7/6-7/6",
    },
    {
      t: "T",
      nom: "High 5 Padel",
      date: "2026-10-04",
      cat: "MD500",
      par: { nom: "CASTERMANS Cyril", p: 500 },
      pts: 1000,
      adv: [
        { nom: "Edelsztein Ariel", p: 500 },
        { nom: "Motté Alec", p: 400 },
      ],
      ptsAdv: 900,
      score: "0/0 WO Exc.",
    },
    {
      t: "I",
      nom: "Tero vs Mokko",
      date: "2026-04-11",
      cat: "Open 500",
      par: { nom: "X Y", p: 500 },
      pts: 1000,
      adv: [
        { nom: "A B", p: 500 },
        { nom: "C D", p: 400 },
      ],
      ptsAdv: 900,
      score: "6/3-6/3",
    },
    ...Array.from({ length: 10 }, (_, i) => mk("Tournoi " + (i >> 2), "2026-08-" + String(10 + i), "6/3", 1, "P" + i)),
  ],
  d: [
    {
      t: "T",
      nom: "LA CASA",
      date: "2026-12-02",
      cat: "MD700",
      par: { nom: "X Y", p: 1000 },
      pts: 1500,
      adv: [
        { nom: "A B", p: 700 },
        { nom: "C D", p: 500 },
      ],
      ptsAdv: 1200,
      score: "3/6-6/3",
    },
  ],
};

const dd = (n) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() + n);
  return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
};
export const infos = {
  101: {
    nom: "Open Knockout",
    debut: dd(-30),
    fin: dd(-28),
    club: "Padel Limelette (3)",
    club_id: "3",
    categories: ["MD 500"],
  },
  102: {
    nom: "Tournoi à poules",
    debut: dd(-2),
    fin: dd(2),
    club: "Tero Padel Waterloo (1915)",
    categories: ["MD 500", "MX 300"],
  },
  103: { nom: "Christmas Open", debut: dd(9), fin: dd(11), club: "Roch4Padel (7)", categories: ["MD 700"] },
  104: { nom: "Express aujourd'hui", debut: dd(0), fin: dd(0), club: "Club Zéro", categories: [] },
  105: { nom: "Masters ancien", debut: dd(-60), fin: dd(-58), club: "Autre club (9)", categories: ["MD 1000"] },
  106: { nom: "Demain", debut: dd(1), fin: dd(1), club: null, categories: [] },
  107: {
    nom: "Grand Open 2027",
    debut: dd(40),
    fin: dd(42),
    club: "Tero Padel Waterloo (1915)",
    categories: ["MD 500", "MD 700"],
  },
};

const rounds = [
  {
    tour: "1/4 FINALE",
    matchs: [
      mt(mine, A, "6-3 6-4", 1, "1/4 FINALE"),
      mt(B, C, "6-0 6-1", 2, "1/4 FINALE"),
      mt(D, A, "7-5 6-2", 1, "1/4 FINALE"),
      null,
    ],
  },
  { tour: "1/2 FINALE", matchs: [mt(mine, C, "6-4 3-6 7-6", 1, "1/2 FINALE"), mt(D, B, null, null, "1/2 FINALE")] },
  { tour: "", matchs: [mt(mine, { joueurs: [], club: "", statistiques: {} }, null, null, "")] },
];
export const tournaments = {
  101: {
    paire: mine,
    categorie: { nom: "MD 500" },
    poule: "Tableau principal",
    adversaires: [],
    tableau_info: { paire: mine, rounds },
  },
  102: {
    paire: mine,
    categorie: { nom: "MD 500" },
    poule: "Poule 2",
    adversaires: [
      { ...A, direct: true, tour: "Tour 1" },
      { ...B, direct: false },
    ],
    poule_info: {
      nom: "Poule 2",
      equipes: [mine, A, B, C].map((p, i) => ({ ...p, statistiques: { V: 3 - i, D: i } })),
      matchs: [
        mt(mine, A, "6-3 6-4", 1, "Tour 1"),
        mt(B, C, "4-6 4-6", 2, "Tour 1"),
        mt(mine, B, null, null, "Tour 2"),
      ],
    },
    poules: [
      { nom: "Poule 1", equipes: [D, C].map((p, i) => ({ ...p, statistiques: { V: 2 - i, D: i } })) },
      { nom: "Poule 2", equipes: [mine, A, B, C].map((p, i) => ({ ...p, statistiques: { V: 3 - i, D: i } })) },
    ],
  },
  103: {
    paire: mine,
    categorie: { nom: "MD 700" },
    poule: "Poule A",
    adversaires: [
      { ...A, direct: true, tour: "Tour 1" },
      { ...C, direct: false },
      { ...D, direct: false },
    ],
  },
  104: {
    paire: mine,
    categorie: { nom: "MD 500" },
    poule: "Poule U",
    adversaires: [{ ...D, direct: true, tour: "Tour 1" }],
  },
  105: { disponible: false },
  106: { incomplet: true },
};
export const tournaments107 = {};
export const clubs = { 3: "1380", 1915: "1410", 7: "1000", 9: "5000" };
export const listIds = [101, 102, 103, 104, 105, 106, 107];
export const searchResults = [
  { id: 1113717, nom: "CLEVEN Hamilton" },
  { id: 5, nom: "WARNY Jacques" },
];
