/**
 * Handherz: ein Schwung, und in jeder Hand liegt eine Hälfte aus Licht. Die Hände führen sie vor der Brust zusammen, der Umriss schließt sich – darin
 * ploppt das echte Herz auf und pocht. Dann Schwung aus den Knien, die Hände werfen es hoch, groß steht es über dem Kopf, er wippt im Takt mit
 * einem Bein in der Luft. Es platzt in lauter kleine, eine Hand legt sich auf die Brust.
 */
import { biegung, dann, dreh, glied, greife, lage, mal, punkt, um, winkel, winkelAus } from "./gelenk.mjs";
import { figur, teil } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Herz

const FORM = ["..XXX.XXX..", ".XXXXXXXXX.", "XXXXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", ".XXXXXXXXX.", "..XXXXXXX..", "...XXXXX...", "....XXX....", ".....X....."];
/** Zeilen eines Pixelbilds als Würfel, gleiche Nachbarn zusammengefasst; `p` Pixelgröße, `d` Tiefe. */
const pixel = (zeilen, p, d) => zeilen.flatMap((zeile, y) => [...zeile.matchAll(/X+/g)].map((m) => [(m.index - zeile.length / 2) * p, (y - zeilen.length / 2) * p, -d / 2, m[0].length * p, p, d].map((v) => +v.toFixed(3))));
const NACHBARN = [[0, 1], [0, -1], [1, 0], [-1, 0]];
/** Eine Reihe Pixel vom Rand weg. */
const kleiner = (z) => z.map((zeile, y) => [...zeile].map((c, x) => (c === "X" && NACHBARN.every(([a, b]) => z[y + a]?.[x + b] === "X") ? "X" : ".")).join(""));
const INNEN = kleiner(FORM), MITTE = kleiner(INNEN);
const GLANZ = ["...........", "...XX......", "..X........", "..X........", ...Array(6).fill("...........")];
const SCHATTEN = [...Array(4).fill("..........."), ".........X.", "........X..", ".......X...", "......X....", "...........", "..........."];
const HERZ = [
  teil("#b3173a", pixel(FORM, 0.62, 1.5)), teil("#e8304f", pixel(INNEN, 0.62, 2.2)), teil("#ff5470", pixel(MITTE, 0.62, 2.7)),
  teil("#c81f42", pixel(SCHATTEN, 0.62, 2.3)), teil("#ffd3dc", pixel(GLANZ, 0.62, 2.9)),
];
/** Halbes Herz aus Licht, in jeder Hand eines (`s` −1: rechts), glatt durchgeschnitten. */
const halb = (boxen, s) => boxen.flatMap(([x, y, z, b, ...rest]) => { const von = s < 0 ? x : Math.max(x, 0), bis = s < 0 ? Math.min(x + b, 0) : x + b; return bis - von > 0.01 ? [[von, y, z, +(bis - von).toFixed(3), ...rest]] : []; });
const HAELFTE = (s) => [teil("#ff7896", halb(pixel(FORM, 0.62, 1.5), s)), teil("#ffabbf", halb(pixel(INNEN, 0.62, 2.1), s)), teil("#ffcfda", halb(pixel(MITTE, 0.62, 2.5), s)), ...(s < 0 ? [teil("#ffffff", pixel(GLANZ, 0.62, 2.8))] : [])];

// ------------------------------------------------------------------ Bewegung

/** Hälften da, weit ausgeholt, Umriss zu, Herz da, pochen, tief unten, Wurf oben, Platzen. */
const ZEIG = 0.4, WEIT_AUF = 0.98, ZU = 1.2, PLOPP = 1.6, SCHLAG = [2.0, 2.36], TIEF = 2.78, WURF = 2.9, HOCH = 3.06, PLATZ = 4.6, DAUER = 6;
const VORN = [0, 3, -8.8], UEBER = [0, -16.5, -1];
/** Punkte der rechten Hand (Raum der Brust), links gespiegelt; dazu wohin der Ellbogen zeigt. */
const FORMT = [-3, 5.6, -7.6], TRAEGT = [-2.8, 6.4, -7];
const HAND = [
  [0, -6.4, 10.8, -0.8], [0.16, -4.6, 9.4, -4.4], [ZEIG, -9, 2.8, -4.8, "out"], [0.62, -8.8, 4.6, -4.4], [0.84, -8.8, 4, -4.4], [WEIT_AUF, -9.8, 4.4, -3.4, "in"], [ZU, ...FORMT], [PLOPP - 0.02, ...FORMT],
  [PLOPP + 0.1, -4.6, 5.8, -7], [PLOPP + 0.26, ...TRAEGT], [SCHLAG[0] - 0.08, ...TRAEGT], [SCHLAG[0] + 0.04, -4.2, 6, -7], [2.22, ...TRAEGT], [SCHLAG[1] + 0.04, -4.2, 6, -7], [SCHLAG[1] + 0.2, ...TRAEGT],
  [TIEF, -2.8, 7.2, -6.6, "in"], [HOCH - 0.04, -4.8, -5.2, -5.4, "out"], [3.18, -7.4, -6.6, -1.6], [3.36, -7.5, -6.6, -1.5], [3.58, -10.2, -3, -2.5], [3.8, -7.5, -6.6, -1.5], [4.02, -10.2, -3, -2.5], [4.24, -7.5, -6.6, -1.5], [PLATZ - 0.06, -6.6, -4, -4, "out"],
  [PLATZ + 0.12, -11.4, -3, -3.2], [4.9, -11.4, 1.4, -4],
];
const HIN = [[0, -0.3, 0.2, 1], [0.16, -0.6, 0.4, 0.6], [ZEIG, -1, 0.2, 0.2], [WEIT_AUF, -1, 0.2, 0.2], [ZU, -1, 0.2, 0.2], [PLOPP, -1, 0.2, 0.2], [SCHLAG[1] + 0.2, -1, 0.1, 0.2], [TIEF - 0.06, -0.5, 1, 0.6], [HOCH - 0.04, -0.6, 1, 0.1], [HOCH + 0.2, -1, 0.3, 0.2], [4.86, -0.8, 0.6, 0.5], [5.1, -1, 0.35, 0.1], [5.6, -1, 0.35, 0.1], [DAUER, -0.3, 0.2, 1]];
const ENDE_R = [[5.16, 0.3, 3.6, -6.1], [5.6, 0.3, 3.9, -6], [5.8, -6, 8.4, -4.8], [DAUER, -6.4, 10.8, -0.8]], ENDE_L = [[5.2, -7.4, 9.6, -2.4], [5.6, -7.6, 10.2, -1.2], [5.82, -7.2, 10.5, -0.8], [DAUER, -6.4, 10.8, -0.8]];

// ------------------------------------------------------------------ Schlüsselbilder: gemessen wird an Hand und Sohle, nicht am Winkel

const KURVE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3 };
function lies(liste, t) {
  const zahlen = (k) => k.slice(1).filter((v) => typeof v === "number"), n = liste.findIndex((k) => k[0] > t);
  if (n <= 0) return zahlen(n < 0 ? liste.at(-1) : liste[0]);
  const a = liste[n - 1], b = zahlen(liste[n]), f = KURVE[typeof a.at(-1) === "string" ? a.at(-1) : "sine"]((t - a[0]) / (liste[n][0] - a[0]));
  return zahlen(a).map((v, i) => v + (b[i] - v) * f);
}
const nah = (vor, rot) => {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return fern(a) <= fern(b) ? a : b;
};
const HERTZ = 50, ZEITEN = Array.from({ length: Math.round(DAUER * HERTZ) + 1 }, (_, i) => i / HERTZ);
/**
 * Legt höchstens 32 Schlüsselbilder durch die Haltungen `werte`. Gemessen wird an Punkten (`orte(haltung)`, in Pixeln): `frei[i]` sagt, wie viel mal
 * gröber es zur Zeit i sein darf. Erst sucht es die beste Aufteilung, dann schiebt es die Haltungen selbst zurecht, bis der größte Fehler klein ist.
 */
function lege(name, werte, orte, frei) {
  const soll = werte.map(orte), wege = Object.entries(KURVE), n = werte.length;
  const daneben = (a, b, weg, von, bis, i) => {
    const f = weg((i - von) / (bis - von)), o = orte(a.map((v, j) => v + (b[j] - v) * f));
    let d = 0;
    for (let p = 0; p < o.length; p++) d = Math.max(d, Math.hypot(o[p][0] - soll[i][p][0], o[p][1] - soll[i][p][1], o[p][2] - soll[i][p][2]));
    return d / frei[i];
  };
  const aufteilen = () => {
    const best = Array.from({ length: 32 }, () => new Float64Array(n).fill(Infinity)), her = best.map(() => []);
    best[0][0] = 0;
    for (let von = 0; von < n - 1; von++) {
      let leer = 0;
      for (let bis = von + 1; bis < Math.min(n, von + 70); bis++) {
        let gut = Infinity, kurve = "linear";
        for (const [k, weg] of wege) {
          let d = 0;
          // von der Mitte aus: dort liegt ein schlechter Weg am weitesten daneben
          for (let m = 1; m < bis - von && d < Math.min(gut, 1.2); m++) d = Math.max(d, daneben(werte[von], werte[bis], weg, von, bis, von + 1 + ((m - 1 + ((bis - von) >> 1)) % (bis - von - 1 || 1))));
          if (d < gut) { gut = d; kurve = k; }
        }
        if (gut >= 1.2) { if (++leer > 8) break; continue; }
        leer = 0;
        const kosten = gut ** 5 + 1e-7;
        for (let k = 0; k < 31; k++) if (best[k][von] + kosten < best[k + 1][bis]) { best[k + 1][bis] = best[k][von] + kosten; her[k + 1][bis] = [von, kurve]; }
      }
    }
    let k = 31;
    for (let i = 0; i < 32; i++) if (best[i][n - 1] < best[k][n - 1]) k = i;
    const keys = [{ i: n - 1, kurve: "sine", w: [...werte[n - 1]] }];
    for (let bis = n - 1; k > 0; k--) { const [von, kurve] = her[k][bis]; keys.unshift({ i: von, kurve, w: [...werte[von]] }); bis = von; }
    return keys;
  };
  const keys = aufteilen();
  const fehler = (a, b) => { let d = 0; for (let i = a.i; i < b.i; i++) d += daneben(a.w, b.w, KURVE[a.kurve], a.i, b.i, i) ** 6; return d; };
  for (let schritt = 1.6; schritt > 0.04; schritt *= 0.7) {
    for (let q = 1; q < keys.length - 1; q++) {
      const drum = () => fehler(keys[q - 1], keys[q]) + fehler(keys[q], keys[q + 1]);
      let jetzt = drum();
      for (let j = 0; j < keys[q].w.length; j++) for (const v of [schritt, -schritt]) {
        keys[q].w[j] += v;
        const neu = drum();
        if (neu < jetzt) jetzt = neu; else keys[q].w[j] -= v;
      }
    }
  }
  let schlimm = 0;
  for (let q = 0; q < keys.length - 1; q++) for (let i = keys[q].i; i < keys[q + 1].i; i++) schlimm = Math.max(schlimm, daneben(keys[q].w, keys[q + 1].w, KURVE[keys[q].kurve], keys[q].i, keys[q + 1].i, i));
  if (schlimm > 1.2) console.warn(`  ${name}: auf ${schlimm.toFixed(2)} Pixel genau, ${keys.length} Bilder`);
  return keys;
}
const alsBild = ({ i, kurve, w }) => ({ t: ZEITEN[i], w, ...(kurve === "sine" ? {} : { curve: kurve }) });
/** Schlüsselbilder eines Beins aus [x, y, z, Beugung]; gemessen an drei Ecken der Sohle und am Knie. */
function gliedspur(teil, werte, frei) {
  const an = [[-2, 12, -2], [2, 12, -2], [-2, 12, 2], [0, 6, 0]];
  return { keys: lege(teil, werte, (w) => { const { haupt } = glied(teil, w, biegung(teil, Math.max(0, w[3]))); return an.map((p) => punkt(haupt, p)); }, frei).map(alsBild)
    .map(({ w, t, ...weiter }) => ({ t, rot: w.slice(0, 3).map((v) => +v.toFixed(1) || 0), ...(w[3] >= 0.5 ? { bend: +w[3].toFixed(1) } : {}), ...weiter })) };
}
/** Haltung des Arms zu einem Punkt der rechten Hand (`s` = 1: gespiegelt). */
const haltung = (teil, s, ort, t) => { const [hx, hy, hz] = lies(HIN, t); return greife(teil, [-s * ort[0], ort[1], ort[2]], [-s * hx, hy, hz]); };
/** Arm von Punkt zu Punkt: Dazwischen drehen sich Schulter und Ellbogen, die Hand läuft im Bogen. */
function arm(teil, s, hand) {
  let vor = [0, 0, 0];
  return { keys: hand.map(([t, x, y, z, curve]) => {
    const da = haltung(teil, s, [x, y, z], t);
    return { t: +t.toFixed(2), rot: (vor = nah(vor, da.rot)).map((v) => +v.toFixed(1) || 0), bend: +da.grad.toFixed(1), ...(curve ? { curve } : {}) };
  }) };
}
/** Wert der fertigen Figur-Spur zur Zeit t. */
function wert(keys, was, t) {
  const lesen = (k) => k[was] ?? [0, 0, 0], n = keys.findIndex((k) => k.t > t);
  if (n < 0) return lesen(keys.at(-1));
  const a = keys[n - 1], b = lesen(keys[n]), f = KURVE[a.curve ?? "sine"]((t - a.t) / (keys[n].t - a.t));
  return lesen(a).map((v, i) => v + (b[i] - v) * f);
}
/** Bein zum Fußpunkt, gerechnet zur fertigen Bewegung der Hüfte: so bleiben stehende Füße stehen. */
function bein(teil, s, fuss, hub) {
  let vor = [0, 0, 0];
  return gliedspur(teil, ZEITEN.map((t) => {
    const pos = wert(koerper.body.keys, "pos", t), ganz = winkel(wert(koerper.body.keys, "rot", t)), [dx, dz] = lies(fuss, t), [auf] = lies(hub, t);
    let kippt = 0, da;
    for (let n = 0; n < 5; n++) {
      const v = dreh(um(ganz), [s * 1.9 + dx - pos[0], 12 - auf - kippt - pos[1], dz - pos[2]]);
      da = greife(teil, [v[0], v[1] + 12, v[2]], [s * 0.18, 0, -1]);
      const quer = mal(ganz, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r);
      kippt = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
    }
    return [...(vor = nah(vor, da.rot)), da.grad];
  }), ZEITEN.map((t) => (lies(hub, t)[0] > 0.05 ? 2 : 1)));
}

/** Linkes Bein klappt nach hinten hoch und wippt mit. */
const FUSS_L = [[0, 0, 0], [HOCH - 0.08, 0, 0], [3.26, 1, 6.5], [4.16, 1, 6.5], [4.44, 0, 0]], HUB_L = [[0, 0], [HOCH - 0.08, 0], [HOCH + 0.06, 3.4], [3.36, 7], [3.58, 4], [3.8, 7], [4.02, 4], [4.2, 5.4], [4.32, 2.4], [4.44, 0]];
const koerper = figur({
    dauer: DAUER,
    rumpf: [
      [0, 0, null, 0, 0, 0, 0], [0.16, 0, null, 0.3, 3, 0, 0], [ZEIG + 0.04, 0, null, 0, -3, 0, 0], [0.62, 0.7, null, 0, -1, 0, -2], [0.82, -0.7, null, 0, -1, 0, 2], [WEIT_AUF, 0, null, 0, -4, 0, 0, "in"], [ZU + 0.02, 0, null, 0.3, 2, 0, 0], [PLOPP - 0.04, 0, null, 0.2, 1, 0, 0], [PLOPP + 0.1, 0, null, 0, -3, 0, 0],
      [SCHLAG[0], 1.1, null, 0, 0, -3, -4], [SCHLAG[1], -1.1, null, 0, 0, 3, 4], [TIEF, 0, null, 0.8, 7, 0, 0, "in"], [HOCH, -0.6, null, -0.4, -4, 0, 2],
      [3.36, -1.9, null, 0, -2, 0, 5], [3.8, -0.4, null, 0, -2, 0, -1], [4.24, -1.6, null, 0, -2, 0, 4], [PLATZ, 0, null, 0, 3, 0, 0], [PLATZ + 0.2, 0, null, 0, -3, 0, 0], [5.2, 0, null, 0.2, 4, 0, 1], [DAUER, 0, null, 0, 0, 0, 0],
    ],
    taille: [
      [0, 0, 0, 0], [0.16, 8, 0, 0], [ZEIG + 0.04, -8, 0, 0], [0.62, -5, 7, 4], [0.82, -5, -7, -4], [WEIT_AUF, -13, 0, 0, "in"], [ZU + 0.04, 8, 0, 0], [PLOPP - 0.04, 6, 0, 0], [PLOPP + 0.12, -7, 0, 0], [SCHLAG[0], -3, 5, 8], [SCHLAG[1], -3, -5, -8], [TIEF, 22, 0, 0, "in"], [HOCH, -10, 0, -3],
      [3.36, -8, 5, -11], [3.8, -8, -4, 6], [4.24, -8, 4, -9], [PLATZ, 5, 0, 0], [PLATZ + 0.2, -9, 0, 0], [5.2, 13, -5, -2], [5.6, 11, -4, -2], [DAUER, 0, 0, 0],
    ],
    kopf: [
      [0, 0, 0, 0], [0.18, 8, 0, 0], [ZEIG + 0.06, -3, 0, 0], [0.62, 4, 24, 0], [0.7, 4, 24, 0], [0.84, 4, -24, 0], [0.92, 2, -20, 0], [ZU, 8, 0, 0], [PLOPP - 0.02, 12, 0, 0], [PLOPP + 0.14, -5, 0, 0], [SCHLAG[0] + 0.04, -2, 0, -11], [SCHLAG[1] + 0.04, -2, 0, 11], [TIEF, 6, 0, 0], [HOCH, -24, 0, 0], [3.22, -10, 0, 0],
      [3.42, -7, -4, 9], [3.86, -8, 4, -7], [4.28, -14, -2, 6], [PLATZ, -18, 0, 0], [PLATZ + 0.12, -4, 0, 0], [5.2, 8, 0, 9], [5.6, 6, 0, 8], [DAUER, 0, 0, 0],
    ],
    tief: [
      [0, 0], [0.16, 1.2], [ZEIG, 0], [0.62, 0.5], [0.72, 0.2], [0.82, 0.5], [WEIT_AUF, 0, "in"], [ZU, 1.2], [1.36, 0.6], [PLOPP - 0.04, 1.3], [PLOPP + 0.1, 0], [SCHLAG[0], 1], [2.18, 0.2], [SCHLAG[1], 1], [2.52, 0.3], [TIEF, 4, "in"], [HOCH, 0], [3.2, 0.9], [3.36, 0], [3.58, 1.3], [3.8, 0], [4.02, 1.3], [4.24, 0], [PLATZ - 0.06, 1.4], [PLATZ + 0.14, 0], [5.2, 0.7], [DAUER, 0],
    ],
    fl: FUSS_L, hl: HUB_L,
    feder: { taille: [6, 0.65], kopf: [5, 0.6] }, genau: { rb: 9, lb: 9 },
});

// ------------------------------------------------------------------ Requisiten

const herz = (from, to, at, scale) => ({ on: "body", from, to, at, scale, parts: HERZ });
const RECHTS = arm("right_arm", -1, [...HAND, ...ENDE_R]), LINKS = arm("left_arm", 1, [...HAND, ...ENDE_L]);
/** Platz im Raum der Brust als Platz an der Hand, wenn sie die Haltung `da` hat. */
function anHand(teil, da, at) {
  const { haupt } = glied(teil, da.rot, biegung(teil, da.grad)), r = um(haupt.r), l = dann(lage(r, dreh(r, haupt.p).map((v) => -v)), lage(undefined, at));
  return { on: teil, at: l.p.map((v) => +v.toFixed(2)), rot: winkelAus(l.r).map((v) => +v.toFixed(1)) };
}
/** Die Hälften passen genau aneinander, wenn die Hände geschlossen sind. */
const haelfte = (teil, s) => ({ ...anHand(teil, haltung(teil, s, FORMT, PLOPP - 0.1), VORN), from: ZEIG, to: PLOPP, scale: 1.12, parts: HAELFTE(s) });
/** Im Wurf hängt das Herz an der Hand, bis sie oben ist. */
const mitDerHand = (t, at) => anHand("right_arm", { rot: wert(RECHTS.keys, "rot", t), grad: wert(RECHTS.keys.map((k) => ({ ...k, bend: [k.bend ?? 0] })), "bend", t)[0] }, at);

const hand_heart = {
  id: "hand_heart", names: { en_us: "Hand heart", de_de: "Handherz" }, duration: DAUER, icon: 1.8, reward: "salami_hand_heart",
  ...koerper, tracks: { ...koerper.tracks, right_arm: RECHTS, left_arm: LINKS, right_leg: bein("right_leg", -1, [[0, 0, 0]], [[0, 0]]), left_leg: bein("left_leg", 1, FUSS_L, HUB_L) },
  props: [
    haelfte("right_arm", -1), haelfte("left_arm", 1),
    herz(PLOPP, WURF, VORN, 1.2), herz(SCHLAG[0] - 0.02, SCHLAG[0] + 0.12, VORN, 1.42),
    { ...mitDerHand(WURF + 0.05, [0, -1, -9.6]), from: WURF, to: HOCH - 0.05, scale: 1.35, parts: HERZ },
    herz(HOCH - 0.05, HOCH + 0.08, [0, -18.5, -1.5], 1.9), herz(HOCH + 0.08, PLATZ - 0.12, UEBER, 2.1), herz(PLATZ - 0.12, PLATZ, UEBER, 2.5),
  ],
  particles: [
    { kind: "spark", on: "right_arm", at: [-1, 10, 0], from: ZEIG - 0.1, to: ZU, rate: 14, spread: 1.5 }, { kind: "spark", on: "left_arm", at: [1, 10, 0], from: ZEIG - 0.1, to: ZU, rate: 14, spread: 1.5 },
    { kind: "heart", from: PLOPP, to: PLOPP + 0.12, at: [0, 1, -9], rate: 40, spread: 6 }, { kind: "heart", from: HOCH - 0.04, to: HOCH + 0.2, at: [0, -15, -2], rate: 36, spread: 10 },
    { kind: "heart", from: HOCH + 0.2, to: PLATZ, at: [0, -17, 0], rate: 4, spread: 11 }, { kind: "heart", from: PLATZ, to: PLATZ + 0.25, at: [0, -17, 0], rate: 40, spread: 13 },
  ],
  sounds: [{ t: ZEIG, sound: "pop" }, { t: ZU, sound: "step" }, { t: PLOPP, sound: "chime" }, { t: SCHLAG[0], sound: "step" }, { t: SCHLAG[1], sound: "step" }, { t: WURF - 0.02, sound: "whoosh" }, { t: HOCH, sound: "chime" }, { t: PLATZ, sound: "pop" }],
};

export default [hand_heart];
