/** Mikro-Drop: Mikro ziehen, einen Satz sagen, Arm raus, fallen lassen, Boom – die Brille sitzt, Abgang. */
import { biegung, dann, dreh, glied, greife, lage, mal, punkt, taille, um as quer, winkel, winkelAus } from "./gelenk.mjs";
import { achteck, bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten (alles hängt an diesen)

const ZIEHEN = 0.42, LOS = 2.44, FALL = 2.6, KNALL = 2.7, WELLE = 2.77, STILL = 2.88, BRILLE = 3.08, SITZT = 3.2, WEG = 3.96, AB = 5.88, DAUER = 6.12;

// ------------------------------------------------------------------ Kurven und Federn

const RAD = Math.PI / 180, rund = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n + 0;
const plus = (a, b) => a.map((v, i) => v + b[i]), minus = (a, b) => a.map((v, i) => v - b[i]), misch = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
/** Wege des Formats; die übrigen nur zum Schreiben (Wurfbahn, hartes Umschalten). */
const FORMAT = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, back: (f) => 1 + 2.70158 * (f - 1) ** 3 + 1.70158 * (f - 1) ** 2 };
const WEGE = { ...FORMAT, fall: (f) => f * f, hoch: (f) => 1 - (1 - f) ** 2 };
/** Schlüssel [[t, …werte, kurve?]] → Funktion der Zeit. */
const weg = (keys) => {
  const wert = (k) => k.slice(1).filter((v) => typeof v === "number"), art = (k) => WEGE[typeof k.at(-1) === "string" ? k.at(-1) : "sine"];
  return (t) => {
    if (t <= keys[0][0]) return wert(keys[0]);
    if (t >= keys.at(-1)[0]) return wert(keys.at(-1));
    const n = keys.findIndex((k) => k[0] > t), a = keys[n - 1], b = keys[n];
    return misch(wert(a), wert(b), art(a)((t - a[0]) / (b[0] - a[0])));
  };
};
const HZ = 480;
/** Dieselben Schlüssel, aber eine Feder läuft ihnen nach (Frequenz, Dämpfung). */
const federnd = (keys, hertz, daempfung) => {
  const ziel = weg(keys), w = 2 * Math.PI * hertz, x = ziel(0), v = x.map(() => 0), liste = [[...x]], n = Math.round(DAUER * HZ);
  for (let i = 1; i <= n; i++) {
    const z = ziel(i / HZ);
    for (let j = 0; j < x.length; j++) { v[j] += (w * w * (z[j] - x[j]) - 2 * daempfung * w * v[j]) / HZ; x[j] += v[j] / HZ; }
    liste.push([...x]);
  }
  return (t) => liste[Math.max(0, Math.min(n, Math.round(t * HZ)))];
};
const stufe = (t, a, b) => { const f = Math.max(0, Math.min(1, (t - a) / (b - a))); return f * f * (3 - 2 * f); };

// ------------------------------------------------------------------ Haltungen → Spuren

/** Dieselbe Drehung, geschrieben so nah wie möglich an `nah`. */
const naechste = (w, nah) => {
  const rueck = (v, n) => n + ((((v - n) % 360) + 540) % 360) - 180, weit = (k) => Math.hypot(...minus(k, nah));
  const [a, b] = [w, [w[0] + 180, 180 - w[1], w[2] + 180]].map((k) => k.map((v, j) => rueck(v, nah[j])));
  return weit(a) <= weit(b) ? a : b;
};
const TAKT = 100;
/** Beste Schlüsselbilder für eine Spur: alle Aufteilungen (dynamische Programmierung) mit höchstens 32 Bildern, die mit dem kleinsten Fehler. */
const verdichte = (name, w, wichtig = () => 1) => {
  const N = w.length - 1, g = w.map((_, i) => wichtig(i / TAKT)), breit = w[0].length, stueck = [];
  for (let a = 0; a < N; a++) for (let b = a + 1; b <= Math.min(N, a + 64); b++) {
    let best = [Infinity, "linear"];
    for (const [k, f] of Object.entries(FORMAT)) {
      let e = 0;
      for (let i = a + 1; i < b && e < best[0]; i++) { const q = f((i - a) / (b - a)); let s = 0; for (let j = 0; j < breit; j++) s = Math.max(s, Math.abs(w[a][j] + (w[b][j] - w[a][j]) * q - w[i][j])); e += g[i] * s ** 3; }
      if (e < best[0]) best = [e, k];
    }
    (stueck[b] ??= []).push([a, ...best]);
  }
  const kosten = [Array(N + 1).fill(Infinity)], her = [[]]; kosten[0][0] = 0;
  let ende = 0;
  for (let n = 1; n < 32; n++) {
    kosten.push(Array(N + 1).fill(Infinity)); her.push([]);
    for (let b = 1; b <= N; b++) for (const [a, e, k] of stueck[b]) { const s = kosten[n - 1][a] + e; if (s < kosten[n][b]) { kosten[n][b] = s; her[n][b] = [a, k]; } }
    ende = n;
    if (kosten[n][N] < 12) break;
  }
  const keys = [{ i: N }];
  for (let n = ende, b = N; n > 0; n--) { const [a, k] = her[n][b]; keys.unshift({ i: a, k }); b = a; }
  if (process.env.PRUEFEN) {
    let schlimm = 0, wo = 0;
    for (let n = 0; n + 1 < keys.length; n++) for (let i = keys[n].i; i < keys[n + 1].i; i++) for (let j = 0; j < breit; j++) { const a = w[keys[n].i], b = w[keys[n + 1].i], e = Math.abs(a[j] + (b[j] - a[j]) * FORMAT[keys[n].k]((i - keys[n].i) / (keys[n + 1].i - keys[n].i)) - w[i][j]); if (e > schlimm) [schlimm, wo] = [e, i / TAKT]; }
    console.log(`  ${name}: ${keys.length} Bilder, schlimmstens ${schlimm.toFixed(1)} bei ${wo}`);
  }
  return keys.map(({ i, k }) => ({ t: rund(i / TAKT), w: w[i], ...(k && k !== "sine" ? { curve: k } : {}) }));
};
/** Wert fertiger Schlüsselbilder zur Zeit t. */
const wertAm = (keys, t) => {
  const i = keys.findIndex((k) => k.t > t), n = i < 0 ? keys.length - 1 : Math.max(1, i), a = keys[n - 1], b = keys[n];
  return misch(a.w, b.w, FORMAT[a.curve ?? "sine"](Math.min(1, (t - a.t) / (b.t - a.t))));
};
/** So tief (Pixel) darf eine Kante der schrägen Sohle einsinken – ohne das müsste jedes Knie gleich um 33 Grad knicken. */
const SOHLE = 0.35;
const BEINE = { right_leg: -1, left_leg: 1 }, ARME = { right_arm: "r", left_arm: "l" };
/**
 * Rechnet aus `pose(t)` die Spuren. Eine Haltung: `ort` [x, hoch, z] der Hüfte und `rot` (Welt), `taille`, `kopf` (Winkel an der Brust),
 * `r`/`l`: Arm als { hand, hin } – Hand im Raum der Brust, dazu `z` (Zusatzdrehung zur
 * Seite); `fr`/`fl`: Sohle in der Welt [x, hoch, z], `kr`/`kl`: wohin das Knie zeigt.
 * Jede Spur gleicht aus, was die vorige an Genauigkeit verloren hat: die Füße bleiben, wo sie hingehören.
 */
function spuren(pose, wichtig = {}) {
  const zeiten = [...Array(Math.round(DAUER * TAKT) + 1)].map((_, i) => i / TAKT), p = zeiten.map(pose), fertig = {};
  fertig.body = verdichte("Rumpf", p.map((h) => [...h.ort.map((v) => v * 4), ...h.rot]), wichtig.body);
  const huefte = (t) => { const w = wertAm(fertig.body, t), r = winkel(w.slice(3)); return { r, p: plus(dreh(r, [0, -12, 0]), [w[0] / 4, 12 - w[1] / 4, w[2] / 4]) }; };
  const folge = (f) => { let vor = null; return zeiten.map((t, i) => { const w = f(t, p[i], i); if (vor) w.splice(0, 3, ...naechste(w.slice(0, 3), vor)); vor = w.slice(0, 3); return w; }); };
  fertig.waist = verdichte("Taille", folge((t, h) => naechste(winkelAus(mal(quer(huefte(t).r), mal(winkel(h.rot), winkel(h.taille)))), h.taille)), wichtig.waist);
  const brust = (t) => dann(huefte(t), taille(wertAm(fertig.waist, t)).haupt);
  fertig.head = verdichte("Kopf", folge((t, h) => naechste(winkelAus(mal(quer(brust(t).r), mal(mal(winkel(h.rot), winkel(h.taille)), winkel(h.kopf)))), h.kopf)), wichtig.head);
  for (const [name, seite] of Object.entries(ARME)) fertig[name] = verdichte(name, folge((t, h) => {
    const { hand, hin, z = 0 } = h[seite], g = greife(name, hand, hin);
    return [g.rot[0], g.rot[1], g.rot[2] + z, g.grad];
  }), wichtig[name]);
  for (const [name, s] of Object.entries(BEINE)) fertig[name] = verdichte(name, folge((t, h) => {
    const l = huefte(t), [x, hoch, z] = h[s < 0 ? "fr" : "fl"], knie = h[s < 0 ? "kr" : "kl"] ?? [s * 0.2, 0, -1];
    let kippt = 0, g;
    for (let n = 0; n < 14; n++) {
      g = greife(name, dreh(quer(l.r), minus([x, 24 - hoch - kippt, z], l.p)), knie);
      // die Sohle steht schräg, wenn der Unterschenkel kippt: so weit anheben, dass keine Ecke sichtbar im Boden steckt
      const m = mal(l.r, glied(name, g.rot, biegung(name, g.grad)).haupt.r);
      kippt = Math.max(0, 2 * Math.abs(m[3]) + 2 * Math.abs(m[5]) - SOHLE);
    }
    return [...g.rot, g.grad];
  }), wichtig[name]);
  const bilder = (keys, f) => ({ keys: keys.map(({ t, w, ...k }) => ({ t, ...f(w), ...k })) }), grad = (w) => ({ rot: w.slice(0, 3).map((v) => rund(v, 1)) });
  /** Lage in der Welt zur Zeit t: "body" = Hüfte, "chest", "head", sonst Unterarm/Unterschenkel oder (`oben`) Oberarm/Oberschenkel. */
  const weltlage = (on, t, oben = false) => {
    if (on === "body") return huefte(t);
    if (on === "chest") return brust(t);
    const w = wertAm(fertig[on], t);
    if (on === "head") return dann(brust(t), lage(winkel(w)));
    const { haupt, neben } = glied(on, w.slice(0, 3), biegung(on, w[3]));
    return dann(on in ARME ? brust(t) : huefte(t), oben ? dann(haupt, neben) : haupt);
  };
  return {
    weltlage,
    bewegung: {
      tracks: { head: { base: "current", ...bilder(fertig.head, grad) }, ...Object.fromEntries([...Object.keys(ARME), ...Object.keys(BEINE)].map((n) => [n, bilder(fertig[n], (w) => ({ ...grad(w), ...(w[3] > 0.5 ? { bend: rund(w[3], 1) } : {}) }))])) },
      waist: bilder(fertig.waist, grad),
      body: bilder(fertig.body, (w) => ({ pos: [w[0] / 4, -w[1] / 4, w[2] / 4].map((v) => rund(v)), rot: w.slice(3).map((v) => rund(v, 1)) })),
    },
  };
}
/** So hoch darf die Hüfte höchstens stehen (gegen den Stand), damit beide Sohlen den Boden erreichen. */
const standhoehe = (x, z, rot, fuesse, tief) => {
  const m = winkel(rot);
  return Math.min(...fuesse.map(([fx, hoch, fz], i) => {
    const h = dreh(m, [i ? 1.9 : -1.9, 0, 0]), weit = Math.min(8, Math.hypot(fx - h[0] - x, fz - h[2] - z));
    return Math.sqrt(11.995 ** 2 - weit ** 2) + hoch + h[1] - 12 + Math.max(0, weit / 6 - SOHLE);
  })) - tief;
};
/** Schritt: der Fuß hebt sich zwischen t0 und t1 um h. */
const hub = (t0, t1, h) => [[t0, 0, "hoch"], [(t0 + t1) / 2, h, "fall"], [t1, 0]];
// ------------------------------------------------------------------ Texturen

const LIVE = [
  "ddddddddddddddddd",
  "dhhhhhhhhhhhhhhhd",
  "dppppppppppppppqd",
  "dpwpppwpwpwpwwwqd",
  "dpwpppwpwpwpwppqd",
  "dpwpppwpwpwpwwpqd",
  "dpwpppwpwpwpwppqd",
  "dpwwwpwppwppwwwqd",
  "dppppppppppppppqd",
  "dqqqqqqqqqqqqqqqd",
  "ddddddddddddddddd",
];
const ROSA = { d: "#7a1238", h: "#ff7a9c", p: "#ff3f74", q: "#d42458", w: "#fff1e4" };
// evil: auf dem Kopf stehend, für das Mikro im Fall (Korb unten) – so bleibt LIVE dort lesbar
const textures = {
  live: bild(ROSA, LIVE, { fit: true }), evil: bild(ROSA, [...LIVE].reverse().map((z) => [...z].reverse().join("")), { fit: true }),
  korb: bild({ a: "#f3e2d8", b: "#e0c9c0", c: "#c2a297", d: "#8f6d68" }, ["abcd", "bdab", "cabd", "dcdb"], { texel: 0.5 }),
  griff: bild({ a: "#1c141c", b: "#2c1f2b", c: "#3d2a3a", d: "#120c12" }, ["abca", "abcb", "dbca", "abcd"], { texel: 0.5 }),
  // unten hell, nach oben in Zacken ausgefranst: innen die junge, außen die flache, zerrissene Welle
  innen: bild({ a: "#ffd2ae", b: "#ffb48c", c: "#ff866c", d: "#ff4a7a" }, ["...d....", ".d.cd..d", "dcdbcd.c", "bacabbdb", "aaaaaaaa"], { fit: true }),
  aussen: bild({ a: "#ffb27c", b: "#ff9a68", c: "#ff7058", d: "#ff3f74" }, ["....d...", ".d..dd.d", "dcd.cc.d", "ccddbcdc", "bbccabcb", "aababaab"], { fit: true }),
  fern: bild({ a: "#ffb27c", b: "#ff8a5c", c: "#ff6460", d: "#ff3f74" }, ["..d.........d.", "..d...d.....dd", "d.cd..d..d.dcd", "ddbcd.cdddddbc", "cbabcdbcdccbab", "baaabbaabbaaaa"], { fit: true }),
  // Band am Boden, von oben gesehen
  band: bild({ a: "#fff1d8", b: "#ffc89c", c: "#ff8a5c" }, ["abac", "babb", "acab", "baba"], { fit: true }),
  // Zacken des Knalls: am Fuß weißglühend, zur Spitze pink
  glut: bild({ a: "#fffaf0", b: "#ffe2c0", c: "#ffa088", d: "#ff7466" }, ["dc", "bc", "ab", "aa"], { fit: true }),
  spitze: bild({ a: "#ff8a5c", b: "#ff6a64", c: "#ff3f74" }, ["c", "c", "b", "a"], { fit: true }),
  leer: bild({ a: "#ff8a5c" }, ["."], { fit: true }),
  glas: bild({ k: "#17101a", l: "#2b1c30", m: "#46284a", c: "#5ff0e6", w: "#d8fffa" }, ["kkkkkkkkkk", "kllllcwclk", "klllcwclmk", "kllcwclcmk", "klcwclcmmk", "kkkkkkkkkk"], { fit: true }),
};

// ------------------------------------------------------------------ Mikrofon: Achse y, Korb oben (−y), Nullpunkt = Griff in der Faust

/** Schrift des Würfels: `live` steht bei aufrechtem Mikro richtig herum, `evil` bei kopfüber hängendem; `quer`: linke und rechte Seite. */
const mikro = (schrift, quer = schrift) => [
  ...achteck("#241923", [0, 1.6, 0], 1.05, 7.4, "y", { texture: "griff" }),
  ...achteck("#ff3f74", [0, 4.6, 0], 1.14, 0.5, "y"),
  teil("#120c12", [um(0, 5.45, 0, 1.3, 0.5, 1.3)]),
  teil("#5ff0e6", [um(0, 2.9, -1.05, 0.5, 0.9, 0.3)]),
  teil("#ff3f74", [um(0, -3.6, 0, 4.2, 2.9, 4.2)], { texture: { front: schrift, back: schrift, left: quer, right: quer } }),
  teil("#ff7a9c", [um(0, -5.15, 0, 3.3, 0.3, 3.3)]),
  ...achteck("#e0c9c0", [0, -7.4, 0], 2.35, 2.5, "y", { texture: "korb" }),
  ...achteck("#d2b8ae", [0, -7.35, 0], 1.65, 4.3, "y", { texture: "korb" }),
  ...achteck("#3d2a3a", [0, -7, 0], 2.5, 0.6, "y"),
];
const ROLLE = 34;
/** Wie es in der rechten Hand liegt: quer zum Arm, zum Gesicht gekippt. */
const IN_HAND = { at: [-1, 10, 0], rot: [96, 0, 0], parts: [{ rot: [0, ROLLE, 0], parts: mikro("live", "evil") }] };

// ------------------------------------------------------------------ Druckwelle

const LEER = { left: "leer", right: "leer", front: "leer", back: "leer", top: "leer", bottom: "leer" };
/** Ring aus 16 Stücken um den Nullpunkt, Unterkante bei y 0; `oben`: nur ein flaches Band am Boden. */
const ring = (color, bildchen, r, h, dick, oben = false) => [0, 1, 2, 3].map((i) => {
  const l = 2 * (r + dick / 2) * Math.tan(11.25 * RAD), y = -h / 2 - i * 0.03;
  return teil(color, [um(0, y, -r, l, h, dick), um(0, y, r, l, h, dick), um(-r, y, 0, dick, h, l), um(r, y, 0, dick, h, l)],
    { rot: [0, i * 22.5, 0], texture: oben ? { top: bildchen } : { ...LEER, front: bildchen, back: bildchen, left: bildchen, right: bildchen } });
});
/** Zacke des Knalls: vom Mikro weg um `kipp` geneigt, nach `w` gedreht, in drei Stufen spitz. */
const strahl = (w, kipp, l) => ({ rot: [kipp, w, 0], color: "#ffe2c0", texture: "glut", boxes: [um(0, -1 - l * 0.2, 0, 2.8, l * 0.4, 1.7)],
  parts: [teil("#ff5f70", [um(0, -1 - l * 0.55, 0, 1.8, l * 0.34, 1.2), um(0, -1 - l * 0.85, 0, 0.7, l * 0.3, 0.7)], { texture: "spitze" })] });
const BLITZ = [...[[18, 62, 6], [74, 46, 13], [116, 60, 8], [160, 24, 14], [236, 42, 12], [304, 60, 7]].map((z) => strahl(...z)), ...achteck("#fff6e2", [0, -0.3, 0], 4, 0.6, "y")];
/** Dasselbe für die großen Ringe: jede Wand zeigt nur ihre Schauseiten (spart Bildpunkte). */
const grossring = (...was) => ring(...was).flatMap(({ boxes, texture, ...t }) => [
  { ...t, boxes: boxes.slice(0, 2), texture: { ...texture, left: "leer", right: "leer" } }, { ...t, boxes: boxes.slice(2), texture: { ...texture, front: "leer", back: "leer" } },
]);
/** Splitter: [Winkel, Abstand, Höhe, Größe]. */
const splitter = (color, liste) => teil(color, liste.map(([w, r, h, g]) => um(rund(Math.sin(w * RAD) * r), -h, rund(-Math.cos(w * RAD) * r), g)));

// ------------------------------------------------------------------ Sonnenbrille, Raum des Kopfs

const glas = (s) => [um(s * 2.2, -3.55, -5, 3.7, 2.5, 0.5)];
const BRILLEN_TEILE = [
  teil("#17101a", [...glas(-1), ...glas(1)], { texture: { front: "glas" } }),
  teil("#17101a", [um(0, -4.95, -5.02, 9.7, 0.62, 0.66), um(-2.3, -2.1, -5, 2.5, 0.5, 0.48), um(2.3, -2.1, -5, 2.5, 0.5, 0.48), um(0, -4.3, -5, 1.1, 0.8, 0.44)]),
  teil("#2b1c30", [um(-4.68, -4.5, -1.5, 0.34, 0.9, 7.2), um(4.68, -4.5, -1.5, 0.34, 0.9, 7.2)]),
  teil("#ff3f74", [um(-4.76, -4.5, -3.6, 0.34, 0.45, 1.4), um(4.76, -4.5, -3.6, 0.34, 0.45, 1.4)]),
];
/** Fahrtstreifen der Brille: sitzen auf der Oberkante, nach oben spitz. */
const FAHNE = [[-3.4, 5, "#5ff0e6"], [3.4, 6.4, "#5ff0e6"], [-1.3, 3, "#ff3f74"], [1.6, 4, "#ff3f74"]].map(([x, l, c]) => teil(c, [um(x, -5.2 - l * 0.25, -5, 0.5, l * 0.5, 0.5), um(x, -5.2 - l * 0.75, -5, 0.22, l * 0.5, 0.22)]));

// ------------------------------------------------------------------ Bewegung

/** Fußpunkt, wenn die Figur um `w` gedreht dasteht: `breit` nach außen, `vor` nach vorn. */
const fuss = (s, w, [breit, vor]) => {
  const x = s * (1.9 + breit), c = Math.cos(w * RAD), i = Math.sin(w * RAD);
  return [c * x - i * vor, -i * x - c * vor];
};
/** Der Fuß geht den Bogen der Drehung mit, statt quer durch den anderen zu laufen: [breit, vor] von → bis. */
const bogen = (s, t0, t1, w0, w1, von, bis) => [0, 1, 2, 3, 4, 5, 6].map((i) => {
  const f = i / 6;
  return [t0 + (t1 - t0) * f, ...fuss(s, w0 + (w1 - w0) * f, plus(misch(von, bis, f), [1.5 * Math.sin(Math.PI * f), 0])), i < 6 ? "linear" : "sine"];
});
/** Schlag der Brille auf die Nase: in 0,06 s da, in 0,24 s abgeklungen. */
const treffer = (t) => (t < SITZT ? 0 : t < SITZT + 0.06 ? Math.sin(((t - SITZT) / 0.06) * Math.PI / 2) : 1 - stufe(t, SITZT + 0.06, SITZT + 0.3));
/** Druckwelle: geht einmal durch den ganzen Körper. */
const stoss = (t) => (t < KNALL ? 0 : Math.sin(Math.min(1, (t - KNALL) / 0.26) * Math.PI));
/** Beim Loslassen fliegt der linke Ellbogen hoch – immer schneller, wie das Mikro fällt, das am Oberarm hängt (siehe `faellt`). */
const SCHWUNG = 36;
const schwung = (t) => {
  if (t <= LOS) return 0;
  if (t < KNALL) { const f = (t - LOS) / (KNALL - LOS); return 0.4 * f + 0.6 * f * f; }
  return 1 + 0.16 * Math.sin(Math.min(1, (t - KNALL) / 0.12) * Math.PI) - stufe(t, KNALL + 0.05, KNALL + 0.5);
};

const T = WEG, U = 5.34; // Umdrehen, Zurückdrehen
/** Stand beim Reden rechts und links, Stand mit dem Rücken zum Publikum: [breit, vor]. */
const NULL = [0, 0], RE = [2.3, -1], LI = [2.4, 1.6], HI_R = [1.3, 2.9], HI_L = [1.3, -0.8];
const STAND = [1.4, -0.7, 0, 8, -4];
/** Hüfte: [t, x, z, Neigung, Gier, Rolle]. */
const HUEFTE = federnd([
  [0, 0, 0, 0, 0, 0], [0.3, -0.7, 0, 2, 14, 2], [0.66, 0.6, 0, -1, -8, -2], [0.94, 1.1, 0, 0, -4, -4], [1.2, -0.5, 0, 0, 2, 2], [1.42, 0.7, -0.6, 2, -8, -2],
  [1.76, -0.9, 0, 2, -20, 3], [2.02, ...STAND], [T - 0.14, ...STAND],
  [T + 0.04, 1, 0, 2, -20, 0], [T + 0.48, 0.6, 1, 0, 186, 0], [T + 0.74, 2, 1, 0, 176, -4], [U - 0.1, 1.9, 1, 0, 180, -5], [U + 0.04, 0.9, 1, 2, 198, 0], [U + 0.5, 0, -0.4, 0, -5, 0], [DAUER - 0.1, 0, 0, 0, 0, 0],
], 6.5, 0.72);
const TAILLE = federnd([
  [0, 0, 0, 0], [0.3, 12, 16, 4], [0.66, -5, -10, 2], [0.9, 4, -6, 7], [1.04, -2, -4, 5], [1.2, 5, 4, -4], [1.38, 12, -12, 0], [1.56, 8, -10, 2],
  [1.78, 10, -24, -5], [2.04, -7, 14, 11], [2.18, -7, 13, 11], [LOS - 0.04, -11, 12, 13], [KNALL - 0.06, -6, 11, 9], [KNALL + 0.16, -8, 12, 11], [SITZT - 0.1, -5, 9, 8], [SITZT + 0.2, 8, -4, 2], [SITZT + 0.46, -10, 6, 5], [T - 0.1, -8, 6, 4],
  [T + 0.06, 6, -22, 0], [T + 0.26, 4, 26, 0], [T + 0.52, -2, -8, 0], [T + 0.78, -6, 12, -8], [U - 0.36, -3, 8, -5], [U - 0.1, -6, 10, -8], [U + 0.06, 6, 20, 0], [U + 0.26, 4, -24, 0], [U + 0.54, 0, 6, 0], [DAUER - 0.05, 0, 0, 0],
], 6, 0.6);
const TIEF = federnd([
  [0, 0], [0.26, 1.8], [0.6, 0.5], [0.8, 1.4], [0.96, 0.4], [1.16, 1.5], [1.32, 0.5], [1.48, 1.3], [1.76, 2.4], [2, 0.3], [2.16, 0.7], [LOS - 0.02, 0.1], [KNALL - 0.04, 0.7], [KNALL + 0.12, 1.1], [KNALL + 0.3, 0.3], [T - 0.16, 0.3],
  [T + 0.04, 1.9], [T + 0.24, 0.9], [T + 0.46, 1.5], [T + 0.72, 0.4], [U - 0.14, 0.4], [U + 0.06, 1.9], [U + 0.26, 0.9], [U + 0.48, 1.4], [DAUER - 0.08, 0],
], 7, 0.7);
/** Hinaus rechts herum: der rechte Fuß tritt hinten um, der linke folgt vorn. Zurück links herum, spiegelbildlich – so geht kein Bein durch das andere. */
const FR = weg([[0, -1.9, 0], [0.38, -1.9, 0], [0.58, ...fuss(-1, 0, RE)], ...bogen(-1, T + 0.02, T + 0.27, 0, 180, RE, HI_R), ...bogen(-1, U + 0.25, U + 0.5, 180, 0, HI_R, NULL)]);
const FL = weg([[0, 1.9, 0], [0.5, 1.9, 0], [0.7, ...fuss(1, 0, LI)], ...bogen(1, T + 0.25, T + 0.5, 0, 180, LI, HI_L), ...bogen(1, U + 0.02, U + 0.27, 180, 0, HI_L, [0.3, 1.4]), [U + 0.54, ...fuss(1, 0, [0.3, 1.4])], [U + 0.67, 1.9, 0]]);
const HR = weg([[0, 0], ...hub(0.38, 0.58, 1.6), ...hub(T + 0.02, T + 0.27, 2.4), ...hub(U + 0.25, U + 0.5, 2.4)]);
const HL = weg([[0, 0], ...hub(0.5, 0.7, 1.4), ...hub(T + 0.25, T + 0.5, 2.4), ...hub(U + 0.02, U + 0.27, 2.4), ...hub(U + 0.54, U + 0.67, 0.8)]);

/** Rechte Hand im Raum der Brust und wohin der Ellbogen zeigt. */
const RECHTS = federnd([
  [0, -6, 10.8, -0.6], [0.14, -7, 9.6, -3], [0.3, -9.5, 8.5, 2.4], [0.38, -10.4, 8, 1, "in"], [0.47, -11.6, 6.8, -3.5, "linear"], [0.56, -9.4, 5.6, -6.4, "out"], [0.7, -4.4, 6.2, -7], [0.94, -5, 5, -7.4], [1.18, -4.2, 6.4, -7], [1.4, -4.8, 5.2, -7.4], [1.58, -4, 6, -7],
  [1.76, -1.6, 5.2, -7.6], [1.87, -8.6, 2.6, -7.6, "linear"], [1.97, -13.4, 0.6, -2], [2.1, -13.7, 1.2, -0.6], [LOS, -13.6, 1.4, -0.8], [LOS + 0.06, -13.2, -2, -1.6, "linear"], [KNALL + 0.08, -13.6, 1, -1], [SITZT - 0.06, -13.4, 2, -1.2],
  [SITZT + 0.12, -10, 1, -6.4], [SITZT + 0.24, -7, -1.8, -6.4], [SITZT + 0.38, -6.7, -3.6, -4.6], [T - 0.22, -6.7, -3.6, -4.6], [T - 0.08, -10.4, -4, -5], [T + 0.1, -10, 6.6, 1], [T + 0.36, -7.8, 9.2, -1.4],
  [T + 0.5, -8.4, 8, -2], [T + 0.64, -10.6, -5.4, -1], [T + 0.78, -13, -3, -1], [T + 0.92, -10.2, -5.8, -1], [U - 0.32, -10.6, -5.6, -1], [U - 0.18, -13, -3.2, -1.4], [U - 0.06, -10.6, -5.4, -1], [U + 0.16, -11, 5, -1], [U + 0.4, -8, 9.4, 1], [DAUER - 0.14, -6, 10.8, -0.6],
], 6, 0.62);
const RHIN = federnd([
  [0, -0.8, 0.5, 0.6], [0.3, -0.8, -0.1, 0.8], [0.54, -0.9, 0.5, 0.4], [0.7, -0.7, 0.8, 0.1], [1.58, -0.7, 0.8, 0.1], [1.76, -1, 0.2, 0], [1.9, -0.5, -0.8, 0.3], [2, 0, -1, 0.3], [KNALL, 0, -1, 0.3], [SITZT + 0.06, -0.6, 0.4, 0.5], [SITZT + 0.26, -1, 0.15, 0], [T - 0.1, -1, 0.15, 0],
  [T + 0.1, -0.8, 0.4, 0.6], [T + 0.5, -0.9, 0.3, 0.5], [T + 0.7, -1, 0.7, 0.1], [U, -1, 0.7, 0.1], [U + 0.2, -0.8, 0.5, 0.6],
], 9, 1);
const LINKS = federnd([
  [0, 6, 10.8, -0.6], [0.3, 8.6, 9, -3.4], [0.62, 7, 9, 2], [0.86, 10.6, 4.6, -5.6], [1.04, 9, 7, -5], [1.2, 6.6, 5, -5.4], [1.38, 5.4, 1.4, -8.7], [1.56, 5.8, 1.8, -8.6],
  [1.76, 8.6, 6, -5], [2.02, 6.6, 7.6, -1], [T - 0.12, 6.6, 7.6, -1], [T + 0.1, 8.8, 6.6, -5], [T + 0.34, 8.8, 8.2, -1], [T + 0.6, 6.6, 7.8, -0.4], [U - 0.08, 6.6, 7.8, -0.4],
  [U + 0.12, 9.6, 7.4, -4], [U + 0.36, 9, 8.4, 2], [DAUER - 0.14, 6, 10.8, -0.6],
], 5.5, 0.6);
const LHIN = federnd([[0, 0.8, 0.5, 0.6], [1.7, 0.8, 0.5, 0.6], [2, 1, -0.1, 0.35], [T - 0.1, 1, -0.1, 0.35], [T + 0.1, 0.8, 0.5, 0.6], [T + 0.36, 0.8, 0.5, 0.6], [T + 0.6, 1, -0.1, 0.35], [U - 0.1, 1, -0.1, 0.35], [U + 0.12, 0.8, 0.5, 0.6]], 9, 1);
const KOPF = federnd([
  [0, 0, 0, 0], [0.24, 12, 20, 2], [0.4, 8, 16, 0], [0.68, -4, -2, 0], [0.8, 8, -2, 4], [0.98, -7, 6, -5], [1.16, 6, 2, 0], [1.36, -3, 4, 0], [1.46, 6, 4, 0], [1.6, -4, 8, 0], [1.8, 2, 22, 4], [2.06, -7, -14, -4], [LOS - 0.04, -10, -12, -9], [KNALL - 0.04, -6, -15, -5],
  [KNALL + 0.3, -9, -12, -3], [SITZT, -9, -10, 0], [SITZT + 0.26, 8, 0, 4], [SITZT + 0.48, -14, -8, -4], [T - 0.12, -12, -8, -4], [T + 0.06, 4, 32, 0], [T + 0.4, 0, 6, 0], [T + 0.72, -8, 4, -4], [T + 1, -4, 8, -7], [U - 0.1, -9, 14, 4], [U + 0.06, 6, -32, 0], [U + 0.36, 2, -6, 0], [U + 0.56, 6, 2, 0], [DAUER - 0.06, 0, 0, 0],
], 6, 0.55);
/** Der Knall hebt ihn kurz aus den Sohlen. */
const HOPS = weg([[0, 0], ...hub(KNALL, KNALL + 0.18, 1)]);

const { weltlage, bewegung } = spuren((t) => {
  const [x, z, rx, ry, rz] = HUEFTE(t), rot = [rx, ry, rz], [r, l] = [FR(t), FL(t)], hops = HOPS(t)[0], fr = [r[0], HR(t)[0] + hops, r[1]], fl = [l[0], HL(t)[0] + hops, l[1]];
  return {
    ort: [x, standhoehe(x, z, rot, [fr, fl], TIEF(t)[0]), z], rot, fr, fl,
    taille: plus(TAILLE(t), [6 * treffer(t - 0.02) - 7 * stoss(t), 0, 2 * stoss(t)]), kopf: plus(KOPF(t), [24 * treffer(t) - 9 * stoss(t), 0, 0]),
    r: { hand: RECHTS(t), hin: RHIN(t) }, l: { hand: LINKS(t), hin: LHIN(t), z: -SCHWUNG * schwung(t) },
  };
}, { body: (t) => (t > LOS - 0.05 && t < T ? 6 : 1), right_arm: (t) => ((t > T - 0.25 && t < T + 0.1) || (t > T + 0.45 && t < T + 0.95) ? 4 : t > 0.7 && t < 1.6 ? 0.6 : 1.4) });

// ------------------------------------------------------------------ Requisiten, die in der Welt stehen (die Bewegung der Figur wird herausgerechnet)

/** Platz und Drehung am Körperteil, damit das Teil zur Zeit t in der Welt bei `ort` mit Drehung W steht. */
function inWelt(t, ort, W = winkel([0, 0, 0]), on = "body") {
  const { r, p } = weltlage(on, t, true), Q = quer(r);
  return { on, half: on === "body" ? "lower" : "upper", at: dreh(Q, minus(ort, p)).map((v) => rund(v)), rot: winkelAus(mal(Q, W)).map((v) => rund(v, 1)) };
}
/** Das Mikro im Augenblick des Loslassens, in der Welt. */
const HAND = (() => { const l = weltlage("right_arm", LOS - 0.001); return { ort: punkt(l, IN_HAND.at), W: mal(mal(l.r, winkel(IN_HAND.rot)), winkel([0, ROLLE, 0])) }; })();
const X = -13.8, Z = 1.6;
/** Fahrtstreifen: stehen senkrecht in der Welt über dem gekippten Mikro, nach oben spitz: [x, y, z, Länge]. */
const streifen = (liste) => liste.flatMap(([x, y, z, l]) => [
  teil("#ffd0a8", [um(x, y - l * 0.2, z, 0.48, l * 0.4, 0.48)]), teil("#ff8a72", [um(x, y - l * 0.55, z, 0.34, l * 0.3, 0.34)]), teil("#ff5f8c", [um(x, y - l * 0.85, z, 0.2, l * 0.3, 0.2)]),
]);
/** Fallstufe: das Mikro hängt am linken Arm, dessen Schwung es von dort nach unten trägt – so bewegt es sich in jedem Bild. */
function faellt(from, to, t, ort, kipp, liste) {
  const W = mal(winkel([0, 0, kipp]), HAND.W);
  return { from, to, ...inWelt(t, ort, W, "left_arm"), parts: [...mikro("live", "evil"), { rot: winkelAus(quer(W)).map((v) => rund(v, 1)), parts: streifen(liste) }] };
}

/** Rolle des liegenden Mikros: eine Schriftseite schaut schräg nach oben und vorn. */
const ROLL_LIEGT = 28;
/** Mikro im Raum des Aufpralls (Korb unten, Schrift `evil`); `kurz` spart Zierring und Feinzeichnung (steckt im Blitz). */
const liegend = (at, rot, rolle = 0, kurz = false) => {
  const parts = mikro("evil").filter((_, i) => !kurz || i < 2 || i > 3).map((t) => (t.color === "#d2b8ae" ? { ...t, texture: { top: "korb" } } : t));
  return { at, rot, parts: rolle ? [{ rot: [0, rolle, 0], parts }] : parts };
};
/** Was von der Welle liegen bleibt: flache Glut auf ihrem letzten Kreis. */
const GLUT = [["#ff8a5c", [[18, 12.4, 2.2], [128, 13.1, 1.6], [205, 12.6, 2.4], [296, 13, 1.8]]], ["#ff3f74", [[48, 13.2, 1.5], [168, 12.2, 1.4], [252, 13.2, 1.9], [335, 12.6, 1.4]]]].flatMap(([c, l]) => l.map(([w, r, b]) => ({ rot: [0, w, 0], color: c, boxes: [um(0, -0.15, -r, b, 0.3, 0.8)] })));

const mic_drop = {
  id: "mic_drop", names: { en_us: "Mic Drop", de_de: "Mikro-Drop" }, duration: DAUER, icon: 2.2, reward: "shop_mic_drop",
  ...bewegung,
  textures,
  props: [
    { on: "right_arm", from: ZIEHEN, to: LOS, ...IN_HAND },
    faellt(LOS, FALL, LOS, HAND.ort, 0, [[-2.4, -1, 0, 3], [2.2, 1.6, 0, 4]]),
    faellt(FALL, KNALL, KNALL, [-13.4, 13.6, 2.4], -20, [[-2.8, -5, 0, 8], [-0.6, -1.4, 1.5, 12], [3.2, 1.2, -1, 13], [5.2, 4.6, 0, 7]]),
    // Aufprall: Korb im Boden, Griff hoch → federt gekippt ab → liegt
    { from: KNALL, to: WELLE, ...inWelt(KNALL + 0.03, [X, 24, Z]), parts: [liegend([-2, -7.6, 0], [152, 0, -36], 0, true), ...ring("#ffd0a8", "innen", 6, 2.8, 0.7), ...BLITZ] },
    { from: WELLE, to: STILL, ...inWelt(STILL - 0.03, [X, 24, Z]), parts: [liegend([-2.4, -5.8, 0.8], [116, -44, 0], ROLL_LIEGT), ...grossring("#ff8a5c", "fern", 12.6, 2.2, 0.6), ...ring("#ffe0c4", "band", 11.2, 0.4, 1.7, true),
      splitter("#ffb27c", [[20, 8, 8, 1], [150, 9, 5, 0.8], [262, 10, 9, 1.1], [320, 11, 4, 0.7]]), splitter("#ff5f8c", [[40, 7, 7, 0.7], [190, 10, 7, 0.9], [232, 11, 3, 1], [345, 8, 10, 0.7]])] },
    { from: STILL, to: WEG - 0.1, ...inWelt(3, [X, 24, Z]), parts: [{ at: [-3.4, -2.2, 0.8], rot: [87, -44, 0], parts: [{ rot: [0, ROLL_LIEGT, 0], parts: mikro("evil") }] }, ...GLUT] },
    { on: "head", from: BRILLE, to: SITZT, at: [0, -8, -0.4], rot: [-10, 0, 9], parts: [...BRILLEN_TEILE, ...FAHNE] },
    { on: "head", from: SITZT, to: AB, parts: BRILLEN_TEILE },
  ],
  particles: [
    { kind: "note", from: 0.75, to: 1.5, on: "head", at: [-3, -6, -8], rate: 7, spread: 4 },
    { kind: "spark", from: KNALL, to: KNALL + 0.07, at: [X, 19, Z], rate: 40, spread: 11 },
    { kind: "spark", from: SITZT, to: SITZT + 0.07, on: "head", at: [3.4, -4.6, -6], rate: 30, spread: 1.5 },
    { kind: "spark", from: WEG - 0.12, to: WEG - 0.06, at: [X, 21, Z], rate: 40, spread: 4 },
    { kind: "spark", from: AB, to: AB + 0.05, on: "head", at: [0, -9, -4], rate: 30, spread: 3 },
  ],
  sounds: [{ t: ZIEHEN, sound: "pop" }, { t: 1.84, sound: "whoosh" }, { t: KNALL, sound: "boom" }, { t: SITZT, sound: "chime" }, { t: WEG - 0.1, sound: "pop" }, { t: WEG + 0.28, sound: "step" }, { t: WEG + 0.5, sound: "step" }, { t: AB, sound: "pop" }],
};

export default [mic_drop];
