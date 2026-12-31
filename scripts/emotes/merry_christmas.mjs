/**
 * Frohe Weihnachten: Tanz mit dem Schild über dem Kopf, 4,8 s im Kreis (acht Schläge zu 0,6 s). Knie hoch und Kick links, dasselbe rechts, Sprung mit
 * gegrätschten Beinen, zweimal Hüfte, dann eine ganze Drehung im Sprung – so lesen auch die dahinter mit.
 *
 * Das Schild hängt am rechten Unterarm, der in jeder Haltung senkrecht zum Schild steht; die linke Hand greift den anderen Pfosten. Dadurch
 * stemmen beide Arme es wirklich hoch und runter und kippen es.
 */
import { biegeDrehung, biegung, dreh, glied, greife, knickpunkt, mal, punkt, TEILE, um as gegen, winkel, winkelAus } from "./gelenk.mjs";
import { figur, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Schild (Nullpunkt: Mitte zwischen den Fäusten)

const SCHRIFT = {
  M: ["101", "111", "111", "101", "101"], E: ["111", "100", "110", "100", "111"], R: ["110", "101", "110", "101", "101"], Y: ["101", "101", "010", "010", "010"], C: ["011", "100", "100", "100", "011"],
  H: ["101", "101", "111", "101", "101"], I: ["111", "010", "010", "010", "111"], S: ["011", "100", "010", "001", "110"], T: ["111", "010", "010", "010", "010"], A: ["010", "101", "111", "101", "101"],
};
/** Wort aus Würfeln: Reihen und Spalten zu möglichst wenigen Rechtecken zusammengefasst. */
function wort(text, oben, z, p, hinten) {
  const zeilen = Array.from({ length: 5 }, (_, y) => [...text].map((c) => SCHRIFT[c][y]).join("0").split(""));
  const breite = zeilen[0].length, boxen = [];
  for (;;) {
    let beste = null;
    for (let y = 0; y < 5; y++) for (let x = 0; x < breite; x++) {
      if (zeilen[y][x] !== "1") continue;
      for (const [b, h] of [[1, 5], [1, 4], [1, 3], [1, 2], [3, 1], [2, 1], [1, 1]]) {
        const frei = Array.from({ length: h }, (_, j) => Array.from({ length: b }, (_, i) => zeilen[y + j]?.[x + i])).flat().every((v) => v === "1");
        if (frei && (!beste || b * h > beste[2] * beste[3])) beste = [x, y, b, h];
      }
    }
    if (!beste) break;
    const [x, y, b, h] = beste;
    for (let j = 0; j < h; j++) for (let i = 0; i < b; i++) zeilen[y + j][x + i] = "0";
    const links = -((breite * p) / 2) + x * p;
    boxen.push([hinten ? -(links + b * p) : links, oben + y * p, z, b * p, h * p, 0.35].map((v) => Math.round(v * 1000) / 1000));
  }
  return boxen;
}
const VORN = -1.4, HINTEN = 1.05, GRIFF = 7.7;
/** Pfosten mit rot-weißen Streifen. */
const streifen = (rest) => [-GRIFF, GRIFF].flatMap((x) => [0, 1, 2, 3, 4, 5].filter((i) => i % 2 === rest).map((i) => um(x, -0.8 - i * 1.4, 0, 1.2, 1.4, 1.2)));
const TAFEL = [
  teil("#d8343f", streifen(0)), teil("#fbf4ee", streifen(1)), teil("#e8b84a", [um(-GRIFF, -8.2, 0, 1.7, 0.6, 1.7), um(GRIFF, -8.2, 0, 1.7, 0.6, 1.7)]),
  teil("#14472c", [um(0, -13.9, 0, 24.6, 11, 1.9)]),
  teil("#c4212f", [um(0, -8.7, 0, 25.8, 1, 2.4), um(0, -19.1, 0, 25.8, 1, 2.4), um(-12.5, -13.9, 0, 1, 11.4, 2.4), um(12.5, -13.9, 0, 1, 11.4, 2.4)]),
  teil("#f6f9ff", [um(0, -19.9, 0, 26.4, 0.9, 2.9), um(-7.4, -20.5, 0, 7, 0.7, 2.4), um(5.6, -20.5, 0, 9.4, 0.7, 2.4), um(6.4, -21, 0, 4, 0.5, 1.8), um(-10.4, -19, -0.2, 1.6, 1.4, 2.6), um(3.4, -19.1, -0.2, 1.3, 1.1, 2.6), um(10.2, -18.9, -0.2, 1.8, 1.7, 2.6), um(-3, -19.1, 0.2, 1.4, 1.2, 2.6)]),
  teil("#ff5a66", [-10.8, -3.6, 3.6, 10.8].map((x) => um(x, -8.7, 0, 0.9, 1.3, 3))), teil("#7be0f0", [-7.2, 0, 7.2].map((x) => um(x, -8.7, 0, 0.9, 1.3, 3))),
];
const seite = (z, hinten) => [teil("#fdf6ea", wort("MERRY", -17.8, z, 0.74, hinten)), teil("#ffffff", wort("CHRISTMAS", -13.4, z, 0.64, hinten))];

// ------------------------------------------------------------------ Tanz

const TAKT = 4.8, DT = 1 / 120, ZEITEN = Array.from({ length: TAKT * 120 + 1 }, (_, i) => i * DT);
/** Hüfte: [Zeit, x, Höhe über dem Boden, Neigung, Seite]. Auf jedem Schlag tief, dazwischen hoch. */
const HUEFTE = [
  [0, 0, 10.5, 5, 0, "hoch"], [0.3, -1.4, 13.7, -4, -5, "fall"], [0.6, -0.6, 10.5, 5, -1, "hoch"], [0.9, -1.8, 13.9, -7, -9, "fall"], [1.2, 0, 10.3, 5, 0, "hoch"],
  [1.5, 1.4, 13.7, -4, 5, "fall"], [1.8, 0.6, 10.5, 5, 1, "hoch"], [2.1, 1.8, 13.9, -7, 9, "fall"], [2.4, 0, 8.6, 9, 0, "hoch"], [2.72, 0, 19, -5, 0, "fall"], [3.0, 0, 9.2, 9, 0],
  [3.3, -2.6, 10.9, 0, -6], [3.6, 2.6, 10.9, 0, 6], [3.9, 0, 8.4, 9, 0, "hoch"], [4.22, 0, 18.6, 0, 0, "fall"], [4.52, 0, 9.4, 8, 0], [TAKT, 0, 10.5, 5, 0],
];
/** Ganze Drehung im zweiten Sprung. */
const DREHUNG = [[3.92, 0], [4.48, 360], [TAKT, 360]];
/** Füße: [Zeit, zur Seite (nach außen), z, Höhe]. */
const STEHT = [0, 0, 0], KNIE = [0.6, -5.4, 7.4], KICK = [6.2, -8, 4.6], HUPF = [0, 0, 1.4], WEIT = [2, 0, 0];
const SPIELT = [[0.02, ...STEHT], [0.3, ...KNIE], [0.56, ...STEHT], [0.64, ...STEHT], [0.9, ...KICK], [1.18, ...STEHT]], TRAEGT = [[0.08, ...STEHT, "hoch"], [0.3, ...HUPF, "fall"], [0.54, ...STEHT], [0.68, ...STEHT, "hoch"], [0.9, ...HUPF, "fall"], [1.14, ...STEHT]];
const spaeter = (liste) => liste.map(([t, ...rest]) => [t + 1.2, ...rest]);
const SPRUNG = [
  [2.5, ...STEHT, "hoch"], [2.74, 6, 0, 7.8, "fall"], [2.97, ...WEIT], [3.98, ...WEIT, "hoch"], [4.22, 0, 1.5, 10, "fall"], [4.48, ...STEHT], [TAKT, ...STEHT],
];
const FUSS_L = [...SPIELT, ...spaeter(TRAEGT), ...SPRUNG], FUSS_R = [...TRAEGT, ...spaeter(SPIELT), ...SPRUNG];
const TAILLE = [
  [0, 6, 0, 0], [0.32, -6, 0, -3], [0.62, 6, 0, 0], [0.92, -5, 7, -4], [1.22, 7, 0, 0], [1.52, -6, 0, 3], [1.82, 6, 0, 0], [2.12, -5, -7, 4], [2.42, 16, 0, 0], [2.74, -14, 0, 0], [3.02, 12, 0, 0],
  [3.32, 0, -5, 14], [3.62, 0, 5, -14], [3.9, 14, -18, 0], [4.24, -8, 6, 0], [4.54, 12, 0, 0], [TAKT, 6, 0, 0],
];
const KOPF = [
  [0, -6, 0, 0], [0.34, -2, 6, 5], [0.64, -8, 0, 0], [0.94, 0, 9, 7], [1.24, -8, 0, 0], [1.54, -2, -6, -5], [1.84, -8, 0, 0], [2.14, 0, -9, -7], [2.44, -20, 0, 0], [2.76, 4, 0, 0], [3.04, -14, 0, 0],
  [3.34, -4, 0, -7], [3.64, -4, 0, 7], [3.92, -14, 14, 0], [4.24, 0, -8, 0], [4.56, -14, 0, 0], [TAKT, -6, 0, 0],
];
/** Schild gegen die Brust: [Zeit, Höhe der Fäuste, Kippen]. */
const SCHILD = [
  [0, -3, 0], [0.32, -6.4, -4], [0.63, -3, 0], [0.92, -6.3, -8], [1.23, -3, 0], [1.52, -6.4, 4], [1.83, -3, 0], [2.12, -6.3, 8], [2.44, -2, 0], [2.72, -7.3, 0], [3.03, -2, 0],
  [3.33, -4.6, 7], [3.63, -4.6, -7], [3.92, -2, 0], [4.2, -7.3, 0], [4.54, -2, 0], [TAKT, -3, 0],
];

// ------------------------------------------------------------------ Rechnen: Füße stehen fest, beide Hände bleiben am Schild

const KURVE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, hoch: (f) => 1 - (1 - f) ** 2, fall: (f) => f * f };
const FORMAT = ["sine", "linear", "in", "out"];
function lies(liste, t) {
  const zahlen = (k) => k.slice(1).filter((v) => typeof v === "number"), n = liste.findIndex((k) => k[0] > t);
  if (n <= 0) return zahlen(n < 0 ? liste.at(-1) : liste[0]);
  const a = liste[n - 1], b = zahlen(liste[n]), f = KURVE[typeof a.at(-1) === "string" ? a.at(-1) : "sine"]((t - a[0]) / (liste[n][0] - a[0]));
  return zahlen(a).map((v, i) => v + (b[i] - v) * f);
}
/** Dichte Werte, weich nachgezogen; läuft erst zwei Takte ein, damit Anfang und Ende zusammenpassen. */
function federnd(liste, hertz, daempfung) {
  const w = 2 * Math.PI * hertz;
  let x = lies(liste, 0), v = x.map(() => 0);
  const raus = [];
  for (let i = -2 * TAKT * 120; i <= TAKT * 120; i++) {
    const ziel = lies(liste, (((i * DT) % TAKT) + TAKT) % TAKT);
    if (i >= 0) raus.push(x);
    v = v.map((s, j) => s + (w * w * (ziel[j] - x[j]) - 2 * daempfung * w * s) * DT); x = x.map((s, j) => s + v[j] * DT);
  }
  return raus;
}
const dicht = (werte) => werte.map((w, i) => [ZEITEN[i], ...w, "linear"]);
const koerper = figur({
  dauer: TAKT, boden: false, feder: { rumpf: false, taille: false, kopf: false }, genau: { rumpf: 0.5, taille: 1 },
  rumpf: dicht(ZEITEN.map((t) => { const [x, h, rx, rz] = lies(HUEFTE, t); return [x, h - 12, 0, rx, lies(DREHUNG, t)[0], rz]; })),
  taille: dicht(federnd(TAILLE, 7, 0.75)), kopf: dicht(federnd(KOPF, 6, 0.7)),
});
/** Wert der fertigen Figur-Spur zur Zeit t. */
function wert(keys, was, t) {
  const lesen = (k) => k[was] ?? [0, 0, 0], n = keys.findIndex((k) => k.t > t);
  if (n < 0) return lesen(keys.at(-1));
  const a = keys[n - 1], b = lesen(keys[n]), f = KURVE[a.curve ?? "sine"]((t - a.t) / (keys[n].t - a.t));
  return lesen(a).map((v, i) => v + (b[i] - v) * f);
}
const nah = (vor, rot) => {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return fern(a) <= fern(b) ? a : b;
};
/** Höchstens 32 Schlüsselbilder durch die Haltungen [x, y, z, Biegung a, c]; gemessen wird, wie weit die Punkte `enden` danebenliegen. */
function spur(name, enden, roh) {
  let vor = [0, 0, 0];
  const werte = roh.map(({ rot, bieg }) => [...(vor = nah(vor, rot)), ...bieg]);
  const an = (x) => { const l = glied(name, x, x.slice(3)).haupt; return enden.flatMap((e) => punkt(l, e)); }, orte = werte.map(an);
  const lege = (px) => {
    const keys = [];
    for (let von = 0; von < werte.length - 1;) {
      let gut = [von + 1, "linear"], leer = 0;
      for (let bis = von + 2; bis < werte.length && leer < 12; bis++) {
        const passt = FORMAT.find((kurve) => {
          for (let i = von + 1; i < bis; i++) {
            const f = KURVE[kurve]((i - von) / (bis - von)), x = werte[von].map((a, j) => a + (werte[bis][j] - a) * f);
            if (x.some((a, j) => Math.abs(a - werte[i][j]) > px * 22) || an(x).some((a, j) => Math.abs(a - orte[i][j]) > px)) return false;
          }
          return true;
        });
        if (passt) { gut = [bis, passt]; leer = 0; } else leer++;
      }
      keys.push([von, gut[1]]);
      von = gut[0];
    }
    return [...keys, [werte.length - 1, "sine"]];
  };
  let px = 0.2, keys;
  while ((keys = lege(px)).length > 32) px *= 1.07;
  if (px > 0.5) console.warn(`  ${name}: nur auf ${px.toFixed(2)} Pixel genau`);
  const { b, innen } = TEILE[name];
  return { keys: keys.map(([i, curve]) => {
    const [x, y, z, a, c] = werte[i], grad = Math.hypot(a, c), richtung = Math.round((Math.atan2(-c * innen, a * b) * 180) / Math.PI) || 0;
    return { t: +ZEITEN[i].toFixed(3), rot: [x, y, z].map((v) => +v.toFixed(1) || 0), ...(grad < 0.5 ? {} : { bend: richtung ? [+grad.toFixed(1), richtung] : +grad.toFixed(1) }), ...(curve === "sine" ? {} : { curve }) };
  }) };
}
function bein(name, s, fuss) {
  return spur(name, [[0, 12, 0]], ZEITEN.map((t) => {
    const pos = wert(koerper.body.keys, "pos", t), ganz = winkel(wert(koerper.body.keys, "rot", t)), [dx, dz, auf] = lies(fuss, t);
    // im Sprung drehen sich die Fußpunkte mit
    const [fx, , fz] = dreh(winkel([0, lies(DREHUNG, t)[0], 0]), [s * (1.9 + dx), 0, dz]);
    let kippt = 0, da;
    for (let n = 0; n < 5; n++) {
      const v = dreh(gegen(ganz), [fx - pos[0], 12 - auf - kippt - pos[1], fz - pos[2]]);
      da = greife(name, [v[0], v[1] + 12, v[2]], [s * 0.3, 0, -1]);
      const quer = mal(ganz, glied(name, da.rot, biegung(name, da.grad)).haupt.r);
      kippt = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
    }
    return { rot: da.rot, bieg: biegung(name, da.grad) };
  }));
}
/** Hand nach oben: so liegt der rechte Unterarm am Schild. */
const HOCH = winkel([180, 0, 0]);
const schild = federnd(SCHILD, 8, 0.75).map(([y, kipp]) => {
  const r = winkel([0, 0, kipp]), [ex, ey] = dreh(r, [-GRIFF, 6, 0]), dx = ex + 5, dy = y + ey - 2;
  // so weit vorn, dass der rechte Oberarm genau bis zum Ellbogen reicht
  const z = -Math.sqrt(Math.max(0.05, 17 - dx * dx - dy * dy));
  return { r, m: [0, y, z] };
});
const rechts = schild.map(({ r, m }) => {
  const e = knickpunkt("right_arm"), main = mal(r, HOCH), ell = dreh(r, [-GRIFF, 6, 0]).map((v, i) => v + m[i] - [-5, 2, 0][i]);
  // Achse in der Ebene quer zum Unterarm, die den Oberarm von der Schulter zum Ellbogen dreht
  const w = dreh(gegen(main), ell), n = [-(w[2] - e[2]), 0, w[0] - e[0]], l = Math.hypot(...n) || 1, k = n.map((v) => v / l);
  const flach = (v) => { const d = v[0] * k[0] + v[2] * k[2]; return [v[0] - d * k[0], v[1], v[2] - d * k[2]]; }, [a, b] = [flach(w), flach(e)];
  const quer = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const grad = (Math.atan2(quer[0] * k[0] + quer[2] * k[2], a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 180) / Math.PI, bieg = [k[0] * grad, k[2] * grad];
  return { rot: winkelAus(mal(main, gegen(biegeDrehung(bieg)))), bieg };
});
const linkerArm = schild.map(({ r, m }) => {
  const da = greife("left_arm", dreh(r, [GRIFF, 1, 0]).map((v, i) => v + m[i]), dreh(r, [GRIFF, 6, 0]).map((v, i) => v + m[i] - [5, 2, 0][i]));
  return { rot: da.rot, bieg: biegung("left_arm", da.grad) };
});
/** Als Kreis: das letzte Bild hält bis zum Taktende – sonst liefe die Drehung in der letzten Tausendstel von 360 auf 0 zurück. */
const kreis = (s) => ({ ...s, cycle: TAKT, keys: s.keys.map((k, i) => (i === s.keys.length - 1 ? { ...k, t: TAKT - 0.001, curve: "hold" } : k)) });
const tracks = {
  head: koerper.tracks.head, right_arm: spur("right_arm", [[-1, 10, 0], [-1 + 2 * GRIFF, 10, 0]], rechts), left_arm: spur("left_arm", [[1, 10, 0]], linkerArm),
  right_leg: bein("right_leg", -1, FUSS_R), left_leg: bein("left_leg", 1, FUSS_L),
};
const amSchild = { on: "right_arm", at: [-1 + GRIFF, 10, 0], rot: [180, 0, 0] };

const merry_christmas = {
  id: "merry_christmas", names: { en_us: "Merry Christmas", de_de: "Frohe Weihnachten" }, loop: true, icon: 0.9, reward: "xmas2026",
  tracks: Object.fromEntries(Object.entries(tracks).map(([k, s]) => [k, kreis(s)])), waist: kreis(koerper.waist), body: kreis(koerper.body),
  props: [{ ...amSchild, parts: TAFEL }, { ...amSchild, parts: seite(VORN, false) }, { ...amSchild, parts: seite(HINTEN, true) }],
  particles: [{ kind: "snow", at: [0, -26, 0], rate: 26, spread: 15 }],
  sounds: [{ t: 0.9, sound: "bell" }, { t: 2.1, sound: "bell" }, { t: 2.72, sound: "chime" }, { t: 3.94, sound: "whoosh" }, { t: 4.52, sound: "bell" }, { t: 5.7, sound: "bell" }, { t: 6.9, sound: "bell" }, { t: 7.52, sound: "chime" }],
};

export default [merry_christmas];
