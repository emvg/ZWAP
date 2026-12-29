// Radio : lecteur, liste de pistes (Workers KV), bouton rond et titre en cours.
import { API_URL } from "./api.js";
import { app } from "./app-state.js";
import { $, el } from "./util/dom.js";

export function init() {
  const box = $("radio");
  let list = null,
    bag = [],
    last = -1,
    nxt = -1,
    playing = false,
    fails = 0,
    lt = null;
  let VOL = 1;
  try {
    const v = parseFloat(localStorage.getItem("zwap_vol"));
    if (v >= 0 && v <= 1) VOL = v;
  } catch {}
  let A = new Audio(),
    B = new Audio();
  A.preload = B.preload = "auto";
  A.volume = B.volume = VOL;
  // Le cercle du logo bat avec les basses (Web Audio). Désactivé sur iPhone/iPad : là-bas ça risque de couper la musique écran verrouillé.
  const iosDev =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const AC = window.AudioContext || window.webkitAudioContext;
  // Animation du cercle : désactivée par défaut, activable dans Réglages (prend effet au prochain démarrage).
  let ANIM = false;
  try {
    ANIM = localStorage.getItem("zwap_anim") === "1";
  } catch {}
  const viz = ANIM && !!AC && !iosDev && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (viz) {
    A.crossOrigin = B.crossOrigin = "anonymous";
  }
  let ctx = null,
    an = null,
    buf = null,
    raf = 0,
    pkv = 0.3;
  const setup = () => {
    if (!viz || ctx) return;
    try {
      ctx = new AC();
      an = ctx.createAnalyser();
      an.fftSize = 512;
      an.smoothingTimeConstant = 0.35;
      buf = new Uint8Array(an.frequencyBinCount);
      [A, B].forEach((a) => {
        ctx.createMediaElementSource(a).connect(an);
      });
      an.connect(ctx.destination);
    } catch {
      ctx = null;
    }
  };
  // Un seul cercle, de la couleur des lettres NCS : au repos un anneau rond tout près des lettres, qui ondule avec la musique pendant la lecture.
  //  - chaque point du cercle suit une tranche de fréquences (graves en bas, aigus en haut, symétrique gauche/droite) ;
  //  - tout le cercle gonfle en plus sur les coups de basse ;
  //  - monte vite, redescend plus doucement. Sans analyse audio (iPhone...) : cercle fixe.
  const cv = document.createElement("canvas"),
    DPR = Math.min(2, window.devicePixelRatio || 1),
    CS = 88;
  cv.width = cv.height = CS * DPR;
  cv.setAttribute("aria-hidden", "true");
  const g2 = cv.getContext("2d"),
    NP = 96,
    R0 = 20.5,
    AMP = 4,
    BREATH = 5,
    PUMP = 7;
  let sm = new Float32Array(NP),
    pump = 0,
    pkb = 0.2;
  const dark = () => {
    const t = document.documentElement.dataset.theme;
    return t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  };
  const ring = (amps, kick) => {
    g2.setTransform(DPR, 0, 0, DPR, 0, 0);
    g2.clearRect(0, 0, CS, CS);
    const rr = new Float32Array(NP);
    for (let k = 0; k < NP; k++) {
      const v = amps ? amps[k] : 0;
      sm[k] += (v > sm[k] ? 0.75 : 0.22) * (v - sm[k]);
      rr[k] = sm[k];
    }
    for (let pass = 0; pass < 2; pass++) {
      const c = rr.slice();
      for (let k = 0; k < NP; k++) rr[k] = (c[(k + NP - 1) % NP] + c[k] * 2 + c[(k + 1) % NP]) / 4;
    }
    pump += ((kick || 0) > pump ? 0.8 : 0.25) * ((kick || 0) - pump);
    // On ne garde que les 3 premières "courbes" du spectre : le cercle reste rond et doux, sans bosses pointues.
    let mean = 0;
    for (let k = 0; k < NP; k++) mean += rr[k];
    mean /= NP;
    const H = [1, 0.6, 0.35],
      co = [],
      si = [];
    for (let h = 1; h <= 3; h++) {
      let a = 0,
        b = 0;
      for (let k = 0; k < NP; k++) {
        const t = ((h * k) / NP) * Math.PI * 2;
        a += rr[k] * Math.cos(t);
        b += rr[k] * Math.sin(t);
      }
      co.push(((2 * a) / NP) * H[h - 1]);
      si.push(((2 * b) / NP) * H[h - 1]);
    }
    const pts = [];
    for (let k = 0; k < NP; k++) {
      let w = 0;
      for (let h = 1; h <= 3; h++) {
        const t = ((h * k) / NP) * Math.PI * 2;
        w += co[h - 1] * Math.cos(t) + si[h - 1] * Math.sin(t);
      }
      const th = (k / NP) * Math.PI * 2 - Math.PI / 2,
        rad = R0 + pump * PUMP + mean * BREATH + w * AMP;
      pts.push([CS / 2 + Math.cos(th) * rad, CS / 2 + Math.sin(th) * rad]);
    }
    g2.beginPath();
    for (let k = 0; k < NP; k++) {
      const b = pts[(k + 1) % NP],
        c = pts[(k + 2) % NP];
      if (k === 0) g2.moveTo((pts[0][0] + b[0]) / 2, (pts[0][1] + b[1]) / 2);
      g2.quadraticCurveTo(b[0], b[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2);
    }
    g2.closePath();
    g2.lineJoin = "round";
    g2.lineWidth = 1.8;
    g2.strokeStyle = dark() ? "#EAF0FB" : "#0E1B33";
    g2.stroke();
  };
  const loop = () => {
    raf = 0;
    if (!playing || !an || document.hidden) {
      sm.fill(0);
      pump = 0;
      ring(null, 0);
      return;
    }
    an.getByteFrequencyData(buf);
    // bins de 86 Hz (fft 512 à 44,1 kHz) : 40 Hz → 12 kHz répartis en échelle logarithmique sur une moitié du cercle
    const HALF = NP / 2,
      F0 = 40,
      F1 = 12000,
      hz = 44100 / 512,
      band = [];
    let mx = 0;
    for (let i = 0; i <= HALF; i++) {
      const lo = F0 * Math.pow(F1 / F0, i / (HALF + 1)),
        hi = F0 * Math.pow(F1 / F0, (i + 1) / (HALF + 1));
      const b0 = Math.max(1, Math.floor(lo / hz)),
        b1 = Math.max(b0, Math.min(buf.length - 1, Math.ceil(hi / hz)));
      let m = 0;
      for (let j = b0; j <= b1; j++) if (buf[j] > m) m = buf[j];
      band.push(m / 255);
      if (m / 255 > mx) mx = m / 255;
    }
    pkv = Math.max(pkv * 0.992, mx, 0.3);
    // coup de basse : énergie 40–160 Hz par rapport à son pic récent
    let bs = 0;
    for (let j = 1; j <= 2; j++) bs = Math.max(bs, buf[j] / 255);
    pkb = Math.max(pkb * 0.992, bs, 0.2);
    const kick = Math.pow(bs / pkb, 3);
    const amps = new Float32Array(NP);
    for (let k = 0; k < NP; k++) {
      const m = k <= HALF ? k : NP - k; // 0 = en haut ... HALF = en bas
      const i = HALF - m; // graves en bas
      amps[k] = Math.pow(Math.min(1, band[i] / pkv), 1.8);
    }
    ring(amps, kick);
    raf = requestAnimationFrame(loop);
  };
  ring(null, 0);
  const startViz = () => {
    if (!viz) return;
    setup();
    if (ctx && ctx.state === "suspended") ctx.resume();
    if (an && !raf) raf = requestAnimationFrame(loop);
  };

  const url = (i) => API_URL + "/radio/" + encodeURIComponent(list[i].f);
  const take = () => {
    if (!bag.length) {
      bag = list.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag.length > 1 && bag[0] === last) bag.push(bag.shift());
    }
    return bag.shift();
  };
  const load = async () => {
    if (list) return list;
    try {
      const r = await fetch(API_URL + "/radio/tracks.json");
      const j = await r.json();
      list = Array.isArray(j) ? j.filter((x) => x && x.f) : [];
    } catch {
      list = [];
    }
    return list;
  };
  const btn = el("button", "rb"),
    lab = el("span", "rl");
  btn.type = "button";
  btn.setAttribute("aria-label", "Radio : appuyer pour lecture ou pause, maintenir pour passer au suivant");
  const g = el("span", "nm");
  g.setAttribute("aria-hidden", "true");
  btn.append(g, cv);
  box.replaceChildren(lab, btn);
  const say = (m, ms) => {
    lab.textContent = m;
    lab.classList.add("on");
    clearTimeout(lt);
    lt = setTimeout(() => lab.classList.remove("on"), ms || 3200);
  };
  const paint = () => {
    btn.classList.toggle("on", playing);
    if (playing) {
      if (viz) startViz();
      if (!viz || !an) ring(null, 0);
    } else {
      sm.fill(0);
      pump = 0;
      ring(null, 0);
    }
  };
  const meta = () => {
    if (last < 0 || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: list[last].t || "",
        artist: list[last].a || "ZWAP Radio",
      });
    } catch {}
  };
  const prep = () => {
    if (list && list.length > 1) {
      nxt = take();
      B.src = url(nxt);
      B.load();
    } else nxt = -1;
  };
  const wired = new WeakSet();
  const wire = (a) => {
    if (wired.has(a)) return;
    wired.add(a);
    a.addEventListener("ended", () => {
      if (a === A) go();
    });
    a.addEventListener("error", () => {
      if (a === A && ++fails < 4) go();
      else if (a === A) {
        playing = false;
        paint();
      }
    });
  };
  // Bulle d'aide, une seule fois, la première fois qu'on lance la radio.
  const tip = () => {
    let seen = false;
    try {
      seen = localStorage.getItem("zwap_radiotip") === "1";
      localStorage.setItem("zwap_radiotip", "1");
    } catch {}
    if (seen) return;
    const t = el("div", "rtip");
    t.setAttribute("role", "status");
    t.append(el("div", "", "Appuie : lecture / pause"), el("div", "", "Maintiens : morceau suivant"));
    box.append(t);
    setTimeout(() => {
      t.classList.add("out");
      setTimeout(() => t.remove(), 450);
    }, 7000);
  };
  let q = Promise.resolve();
  const go = () => (q = q.then(goNow, goNow));
  // Petit fondu à l'arrêt (0,25 s). Sur iPhone le volume ne se règle pas : la pause est alors immédiate.
  let fid = 0;
  const unfade = () => {
    fid++;
    A.volume = VOL;
    B.volume = VOL;
  };
  const fadeOut = (a) => {
    const id = ++fid;
    if (document.hidden) {
      a.pause();
      a.volume = VOL;
      return;
    }
    const t0 = Date.now(),
      v0 = a.volume;
    const iv = setInterval(() => {
      if (id !== fid) {
        clearInterval(iv);
        return;
      }
      const k = Math.min(1, (Date.now() - t0) / 250);
      a.volume = Math.max(0, v0 * (1 - k));
      if (k >= 1) {
        clearInterval(iv);
        a.pause();
        a.volume = VOL;
      }
    }, 20);
  };
  const goNow = async () => {
    unfade();
    if (!(await load()).length) {
      say("Radio bient\u00f4t");
      return;
    }
    if (nxt < 0 || B.src === "") {
      last = take();
      A.src = url(last);
    } else {
      [A, B] = [B, A];
      B.pause();
      last = nxt;
    }
    wire(A);
    try {
      await A.play();
      fails = 0;
    } catch {
      playing = false;
      paint();
      return;
    }
    playing = true;
    paint();
    meta();
    prep();
    tip();
    say((list[last].a ? list[last].a + " \u2013 " : "") + (list[last].t || ""));
  };
  const toggle = async () => {
    if (playing) {
      playing = false;
      paint();
      fadeOut(A);
      return;
    }
    if (A.src && A.currentTime > 0 && !A.ended) {
      unfade();
      try {
        await A.play();
        playing = true;
        paint();
      } catch {}
      return;
    }
    go();
  };
  // 1 tape = lecture ou pause (immédiat) ; appui long = morceau suivant (la radio reste allumée).
  let lp = null,
    longed = false;
  // Pendant l'appui, le bouton grossit peu à peu ; au bout de 0,5 s il reprend sa taille et le morceau change.
  btn.addEventListener("pointerdown", () => {
    longed = false;
    clearTimeout(lp);
    btn.classList.add("hold");
    lp = setTimeout(() => {
      longed = true;
      btn.classList.remove("hold");
      try {
        navigator.vibrate && navigator.vibrate(15);
      } catch {}
      go();
    }, 500);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach((n) =>
    btn.addEventListener(n, () => {
      clearTimeout(lp);
      btn.classList.remove("hold");
    })
  );
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.onclick = () => {
    if (longed) {
      longed = false;
      return;
    }
    toggle();
  };
  app.radioControls = {
    canVol: !iosDev,
    vol: () => VOL,
    setVol: (v) => {
      VOL = v;
      try {
        localStorage.setItem("zwap_vol", String(v));
      } catch {}
      A.volume = v;
      B.volume = v;
    },
    shown: () => !box.hidden,
    show: (b) => {
      box.hidden = !b;
      try {
        localStorage.setItem("zwap_radio_on", b ? "1" : "0");
      } catch {}
      if (!b && playing) {
        playing = false;
        paint();
        A.pause();
        unfade();
      }
    },
    anim: () => ANIM,
  };
  try {
    // radio masquée par défaut : on l'active dans Réglages (« Afficher la radio NCS »)
    if (localStorage.getItem("zwap_radio_on") !== "1") box.hidden = true;
  } catch {}
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        if (!playing) toggle();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        if (playing) toggle();
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => go());
    } catch {}
  }
}
