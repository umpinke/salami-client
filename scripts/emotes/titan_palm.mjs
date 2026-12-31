/**
 * Titanenhand: aufstampfen, der Boden reißt glühend auf, mit erhobenen Armen ruft die Figur fünf Kristallfinger herauf, lässt sich blind
 * nach hinten fallen – und landet in der Handfläche, die sie anderthalb Blöcke hochhebt. Oben: Knöchel aufs Knie, eine Hand hinter den
 * Kopf, der andere Arm über dem Daumen; die Hand atmet und reckt sich mit, wenn sich die Figur räkelt. Wer ihr den Daumen tätschelt,
 * bekommt ein Schaukeln und ein Herz zurück. Zum Schluss ein lässiges Winken nach unten.
 *
 * Woran was hängt:
 *   - Risse und erste Fingerkuppen hängen am linken Unterschenkel. Der steht bis zum Sturz genau senkrecht (`hocke`), also rühren sie sich nicht.
 *     Die Stufen sind dieselben Finger wie später, nur tiefer im Boden – so springt nichts um, wenn die echte Hand übernimmt.
 *   - Handfläche, Arm und Geröll hängen an der Hüfte (`half: "lower"`), der Boden verdeckt sie, bis die Figur steigt. Mit ihnen die Risse:
 *     Oben darf sich die Hüfte deshalb kaum rühren (`wiege`), gelebt wird in Taille, Kopf, Armen und Beinen.
 *   - Die vier Finger hängen an der Brust: Lehnt sie sich an, biegen sie sich mit; atmet sie, atmen sie.
 */
import { dreh, mal, punkt, taille, um as quer, winkel as drehung, winkelAus as winkel } from "./gelenk.mjs";
import { plus, rund, sitzer } from "./salami_throne.mjs";
import { bild, teil, um } from "./werkzeug.mjs";

const RAD = Math.PI / 180;

// ------------------------------------------------------------------ Zeiten

const STAMPF = 0.5, BRICHT = 0.9, MEHR = 1.1, HOCH = 1.28, FALL = 1.4, DRIN = 1.64, OBEN = 2.04, KLOPFT = [8.3, 8.62], RECKT = [5.6, 6.15, 6.62], WINKT = 11.9;

// ------------------------------------------------------------------ Texturen

/** Fester Zufall, damit das Ergebnis gleich bleibt. */
const wuerfeln = (z) => () => (z = (z * 16807) % 2147483647) / 2147483647;
/** Kristall: Flächen um zufällige Punkte, jede ein Ton; Kanten, an denen es heller wird, glänzen. */
function kristall(b, h, saat, punkte, toene = "abbccddc") {
  const z = wuerfeln(saat), p = Array.from({ length: punkte }, () => [z() * b, z() * h, Math.floor(z() * toene.length)]);
  const wer = (x, y) => p.reduce((gut, q) => { const d = Math.abs(q[0] - x) + Math.abs(q[1] - y) * 0.7; return d < gut[0] ? [d, q[2]] : gut; }, [1e9, 0])[1];
  return Array.from({ length: h }, (_, y) => Array.from({ length: b }, (_, x) => { const w = wer(x, y); return wer(x - 1, y - 1) < w && toene[w] >= "c" ? "e" : toene[w]; }).join(""));
}
const LILA = { a: "#1c0f28", b: "#2e1746", c: "#45236a", d: "#653a92", e: "#a06fd0", w: "#fff0e2", p: "#ff4fa3", q: "#c22f7c", r: "#ff9acb" };
const male = (feld, zeichen, punkte) => { const f = feld.map((z) => [...z]); for (const [x, y] of punkte) if (f[y]?.[x]) f[y][x] = zeichen; return f.map((z) => z.join("")); };
const linie = (...ecken) => ecken.slice(1).flatMap(([x1, y1], i) => { const [x0, y0] = ecken[i], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); return Array.from({ length: n + 1 }, (_, k) => [Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n)]); });

/** Ein Viertel der Bodenrisse (Mitte oben links): gezackte Strahlen mit Ästen, innen weißglühend, außen dunkel. */
const RISS = 20;
const risse = (() => {
  const f = Array.from({ length: RISS }, () => Array(RISS).fill(".")), z = wuerfeln(11);
  const setze = (x, y, c) => { if (x >= 0 && y >= 0 && x < RISS && y < RISS && (f[y][x] === "." || f[y][x] === "k" || c > f[y][x])) f[y][x] = c; };
  const strahl = (x, y, w, lang, r0 = 0) => {
    for (let s = 0; s < lang; s++) {
      const c = r0 + s < 7 ? "z" : r0 + s < 13 ? "y" : "x";
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) setze(Math.round(x) + dx, Math.round(y) + dy, r0 + s < 6 ? "x" : "k");
      setze(Math.round(x), Math.round(y), c);
      if (s % 4 === 3) w += (z() - 0.5) * 1.3;
      x += Math.cos(w); y += Math.sin(w);
      if (s === 8 && r0 === 0) strahl(x, y, w + (z() > 0.5 ? 0.8 : -0.8), 7, 8);
    }
  };
  strahl(1, 0, 0.12, 21); strahl(0, 1, 0.85, 24); strahl(0, 2, 1.38, 15);
  for (const w of [0.3, 0.42, 0.54, 1.05, 1.18]) setze(Math.round(11 * Math.cos(w)), Math.round(11 * Math.sin(w)), "x");
  return f.map((r) => r.join("")).reverse(); // auf der Oberseite läuft das Bild von hinten nach vorn
})();

const fit = { fit: true };
const HANDTELLER = (() => {
  let f = kristall(16, 15, 5, 26, "abbcccd");
  f = male(f, "q", [...linie([1, 9], [5, 7], [10, 7], [14, 9]), ...linie([2, 5], [7, 4], [13, 5]), ...linie([11, 14], [10, 10], [12, 6])]);
  return male(f, "p", [...linie([3, 8], [5, 7], [9, 7]), ...linie([4, 5], [7, 4], [10, 4]), ...linie([10, 12], [10, 9])]);
})();
const textures = {
  leer: bild({ a: "#1c0f28" }, ["."], fit),
  fk: bild(LILA, male(kristall(5, 8, 3, 9), "w", [[0, 1], [4, 5]]), fit),
  fk2: bild(LILA, male(kristall(5, 8, 21, 9), "w", [[4, 0], [0, 6]]), fit),
  seite: bild(LILA, kristall(3, 5, 9, 5, "abbccd"), fit),
  arm: bild(LILA, male(kristall(10, 13, 17, 22), "p", [...linie([2, 0], [3, 3], [2, 6], [4, 9], [3, 12]), ...linie([7, 2], [6, 5], [8, 8], [7, 12])]), fit),
  teller: bild(LILA, HANDTELLER, fit),
  rand: bild(LILA, kristall(9, 3, 31, 9), fit),
  ader: bild({ p: "#ff4fa3", q: "#d83a8a", r: "#ff9acb" }, ["qpp", "prp", "ppq"], fit),
  nagel: bild({ a: "#fff0e2", b: "#e9cfe0", c: "#c9a5cf" }, ["aab", "abb", "bcc"], fit),
  stein: bild({ a: "#c8203f", b: "#e8486a", c: "#8e1230", w: "#ffd9df" }, ["cbac", "bwba", "abac", "ccac"], fit),
  gold: bild({ a: "#f0b93c", b: "#ffdf86", c: "#b97f1f" }, ["abab", "cacb"], fit),
  pflaster: bild({ a: "#ffb7c9", b: "#ffd3de", c: "#e98ea6" }, ["abaccaba", "babcaaab", "aabaccba"], fit),
  riss: bild({ x: "#ff8a3c", y: "#ffb45a", z: "#fff0c0", k: "#1c0f28" }, risse, fit),
  // nur die Mitte der Risse: für die vielen Lagen, die beim Hochschnellen den Boden füllen (Grenze: 6000 Bildpunkte je Requisite)
  glut: bild({ x: "#ff8a3c", y: "#ffb45a", z: "#fff0c0" }, risse.slice(RISS / 2).map((z) => z.slice(0, RISS / 2).replaceAll("k", ".")), fit),
  fels: bild({ a: "#4a3b4e", b: "#5c4a60", c: "#382b3c", d: "#75607a" }, ["dba", "acb", "bac"], fit),
  erde: bild({ a: "#6b4a34", b: "#7d5940", c: "#553a29", d: "#5f8a4a" }, ["abc", "bca", "acb"], fit),
};
const NUR_OBEN = { all: "leer", top: "riss" }, MITTE = { all: "leer", top: "glut" };

// ------------------------------------------------------------------ Bauteile

/** Drehung, in der die Richtung „oben“ (−y) nach `d` zeigt. */
const nach = (d) => { const n = Math.hypot(...d); return [Math.asin(-d[2] / n) / RAD, 0, Math.atan2(d[0], -d[1]) / RAD].map((v) => rund(v)); };
/** Fingerglied von a nach b: zwei Quader über Kreuz (acht Kanten), darunter die leuchtende Ader im Gelenk. */
const segment = (a, b, breit, haut, mehr = [], ader = true) => {
  const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), s = breit * 0.68;
  return teil("#3f2058", [[-breit / 2, -l + 0.35, -s / 2, breit, l - 0.8, s], [-s / 2, -l + 0.3, -breit / 2, s, l - 0.7, breit]].map((w) => w.map((v) => rund(v))), {
    at: a.map((v) => rund(v)), rot: nach(d), texture: { all: haut, left: "seite", right: "seite", top: "seite", bottom: "leer" },
    parts: [...(ader ? [teil("#ff4fa3", [um(0, 0, 0, breit * 0.86, 2.2, breit * 0.86)], { texture: "ader" })] : []), ...mehr],
  });
};
/** Spitze: schmaler Kristall und ein heller Nagel auf dem Fingerrücken (z+), der oben übersteht. */
const spitze = (l, breit) => [teil("#5b3180", [um(0, -l - 0.5, 0, breit * 0.66, 1.9, breit * 0.62)], { texture: "seite" }), teil("#fff0e2", [[-breit * 0.3, -l - 1.9, breit * 0.28, breit * 0.6, 4.4, breit * 0.26]].map((w) => w.map((v) => rund(v))), { texture: "nagel" })];

// ------------------------------------------------------------------ Hand (Raum: Hüfte im Nullpunkt, y+ unten, Handfläche bei y 2)

/** Hüfte oben: Höhe über dem Boden, Tiefe, Drehung. */
const STAND = [0, 26, 5.4], LIEGT = [-12, 0, 0], ZU = quer(drehung(LIEGT));
/** Brust gegen Hüfte in der Ruhe: zurückgelehnt und zum Daumen hin. */
const ANGELEHNT = [-22, -3, 8];
/** Die Handfläche liegt weiter vorn als die Hüfte: So liegt der Rücken an den Fingern und nicht davor. */
const VORAUS = -2.8;
const amHand = { on: "body", half: "lower", at: plus(dreh(ZU, [0, 0, VORAUS]), [0, 12, 0]).map((v) => rund(v, 3)), rot: winkel(ZU).map((v) => rund(v, 3)) };
/** Punkt der Hand im Raum der Hüfte (für die Füße). */
const inHand = (x, y, z) => plus(dreh(ZU, [x, y, z]), [0, 12, 0]);

const DAUMEN = [[10.4, 5.5, -0.5], [15.4, 0.6, -1.8], [12.4, -7.4, -0.6]].map((p) => plus(p, [0, 0, -VORAUS]));
const HAND = [
  teil("#2b1640", [[-11.4, 2, -11.8, 22.8, 5.4, 20.2]], { texture: { all: "rand", top: "teller", bottom: "seite" } }),
  // Ballen, Handkante und Knöchel runden den Teller ab
  teil("#3f2058", [[-10.2, 3, -13, 20.4, 3.8, 1.6], [-12.6, 3, -8.6, 1.6, 3.8, 15.6], [11, 3, -8.6, 1.6, 3.8, 15.6], [-9.4, 7, -8.6, 18.8, 2.4, 15.4]], { texture: { all: "rand", top: "seite", bottom: "seite" } }),
  teil("#3f2058", [-8.7, -2.9, 2.9, 8.7].map((x) => um(x, 3.6, 8.8, 5.4, 6.2, 5.6)), { texture: { all: "seite", back: "fk2", front: "leer", bottom: "leer" } }),
  // Handgelenk und Arm, tief genug für jedes Schaukeln
  teil("#ff4fa3", [um(0, 9.8, -0.6, 13, 1.4, 11)], { texture: "ader" }),
  teil("#2b1640", [[-7.4, 10.3, -6.6, 14.8, 7, 12], [-6.6, 17, -6, 13.2, 14, 10.8]], { texture: { front: "arm", back: "arm", left: "arm", right: "arm", top: "seite", bottom: "leer" } }),
  teil("#3f2058", [[-5.4, 10.6, -7.6, 10.8, 6.2, 14], [-8.4, 11, -4.4, 16.8, 5.4, 7.6]], { texture: { all: "rand", top: "seite", bottom: "seite" } }),
  // Splitter am Arm
  teil("#5b3180", [um(0, -2.2, 0, 2.4, 5.6, 2.4), um(0, -5.4, 0, 1.3, 1.6, 1.3)], { at: [-8.6, 15, 1.4], rot: [0, 0, -38], texture: "seite" }),
  teil("#5b3180", [um(0, -1.8, 0, 2, 4.6, 2), um(0, -4.6, 0, 1.1, 1.4, 1.1)], { at: [8, 18, -2.4], rot: [16, 0, 44], texture: "seite" }),
  segment(DAUMEN[0], DAUMEN[1], 6.4, "fk"),
  segment(DAUMEN[1], DAUMEN[2], 5.8, "fk2", spitze(Math.hypot(1.6, 7.8, 1), 5.8)),
];

/** Vier Finger, gebaut im Raum der angelehnten Brust (Hals 0, Hüfte y 12, Rücken z 2; erst `AN_BRUST` neigt sie zurück ins Lot): Zeige-, Mittel-, Ring- und kleiner Finger. [x, Neigung zur Seite, Länge] */
const FINGER = [[8.7, 5, 1.12], [2.9, 1.5, 1.26], [-2.9, -1.7, 1.18], [-8.7, -5.8, 0.96]];
const wege = ([x, s, l]) => [[x, 14.6, 6.8], [x + s * 0.35, 14.6 - 9.4 * l, 8.4], [x + s * 0.8, 14.6 - 18.4 * l, 9.4], [x + s, 14.6 - 25.6 * l, 6.6]];
/** Die Brust neigt sich in der Ruhe zur Seite, die Finger sollen dann gerade stehen. */
const AN_BRUST = (() => { const t = taille(ANGELEHNT).haupt, g = taille([ANGELEHNT[0], 0, 0]).haupt, zu = quer(t.r); return { r: mal(zu, g.r), p: dreh(zu, g.p.map((v, i) => v - t.p[i])) }; })();
/** Der Ring sitzt am obersten Glied: Da steht er frei neben dem Kopf. Hinten eine kleine Fassung, damit er auch von dort einer ist. */
const RING = [teil("#f0b93c", [um(0, -2.6, 0, 6.3, 2.2, 6.3), um(0, -2.6, -3.3, 4.4, 4.4, 0.8), um(0, -2.6, 3.3, 3, 3, 0.6)], { texture: "gold" }), teil("#c8203f", [um(0, -2.6, -4, 3.4, 3.4, 1.6), um(0, -2.6, 3.7, 1.8, 1.8, 0.8)], { texture: "stein" })];
const pflaster = (h) => [teil("#ffb7c9", [um(0, 0, 0, 5.4, 2.6, 5.4)], { at: [0, rund(-h), 0], rot: [0, 0, 8], texture: "pflaster" })];
/** Ein Finger durch vier Punkte. Mit `steckt` (Boden y 0) fehlt das unterste Glied, das nächste reicht dafür bis in die Erde. */
const finger = ([a, b, c, d], i, steckt = false) => {
  const breit = i === 3 ? 5.2 : 5.8, l3 = Math.hypot(...d.map((v, k) => v - c[k])), f = steckt ? Math.max(0, (2 - b[1]) / (b[1] - c[1])) : 0;
  const fuss = b.map((v, k) => v + (v - c[k]) * f), tiefer = Math.hypot(...fuss.map((v, k) => v - b[k]));
  return [...(steckt ? [] : [segment(a, b, breit + 0.4, i % 2 ? "fk2" : "fk", [], false)]), segment(fuss, c, breit, i % 2 ? "fk" : "fk2", i === 3 ? pflaster(4.4 + tiefer) : [], !steckt), segment(c, d, breit - 0.5, i % 2 ? "fk2" : "fk", [...spitze(l3, breit - 0.5), ...(i === 2 ? RING.slice(0, steckt ? 1 : 2) : [])])];
};

// ------------------------------------------------------------------ Boden: Risse, Kuppen, Geröll

/** Risse als vier gedrehte Viertel, Lagen [Höhe, Größe]; mehrere übereinander sehen aus wie aufsteigende Glut. */
const rissfeld = (...lagen) => [0, 90, 180, 270].map((g) => teil("#ff8a3c", lagen.map(([y, gross = 1]) => [0, y, 0, RISS * 1.35 * gross, 0.05, RISS * 1.35 * gross].map((v) => rund(v))), { rot: [0, g, 0], texture: NUR_OBEN }));
const brocken = (liste, haut, farbe) => liste.map(([x, y, z, g, d]) => teil(farbe, [um(0, 0, 0, g, g * 0.8, g * 0.9)], { at: [x, y, z], rot: [d, d * 2, d * 0.6], texture: { all: haut, bottom: "leer" } }));

/** Dasselbe nur mit der Mitte (halb so breit). */
const glutfeld = (...lagen) => rissfeld(...lagen.map(([y, gross]) => [y, gross / 2])).map((t) => ({ ...t, texture: MITTE }));

/** Vor dem Sturz: Nullpunkt in der Mitte auf dem Boden, befestigt am linken Unterschenkel. */
const FUSS_L = [1.9, -2], amBoden = { on: "left_leg", at: [-FUSS_L[0], 12, -FUSS_L[1]] };
/** Drei Stufen: dieselben Finger wie später, in der Lage beim Auffangen, je Stufe `raus` Pixel aus dem Boden. */
const stufe = (raus, klumpen) => {
  const alle = [...FINGER.map((f) => wege(f).map(beimFang)), [null, ...DAUMEN.map(daumenBeimFang)]];
  return [...rissfeld([-0.2]), ...alle.flatMap((punkte, i) => {
    const sinkt = -punkte.at(-1)[1] - raus[i], tief = punkte.map((p) => p && [p[0], p[1] + sinkt, p[2]]);
    if (i < 4) return finger(tief, i, true);
    const [, a, b, c] = tief, l = Math.hypot(...c.map((v, k) => v - b[k]));
    return [segment(a, b, 6.4, "fk", [], false), segment(b, c, 5.8, "fk2", spitze(l, 5.8))];
  }), teil("#6b4a34", klumpen.map(([x, z, g]) => um(x, 0.2, z, g, g * 0.8, g * 0.9)), { texture: "erde" })];
};
/** Oben: Der Arm steckt in einem Kranz aus Brocken und Glut. y 26 ist der Boden. */
const KRANZ = [
  ...rissfeld([25.6]),
  ...brocken([[-9.6, 26, -4, 6, 18], [-7, 26.4, -9, 5, 40], [0.6, 26.2, -9.6, 5.4, 12], [8, 26.4, -7.8, 5, 63], [10.2, 26, 0.6, 6, 28], [7.4, 26.2, 7.6, 5.6, 50], [-1, 26.2, 9, 5.8, 75], [-8.6, 26.2, 6, 5.6, 8]], "fels", "#4a3b4e"),
  ...brocken([[-13, 26.6, 1.6, 4, 33], [4.8, 26.6, -12.4, 3.6, 22], [13.2, 26.6, -4.6, 3.8, 55], [-11.6, 26.6, -9.4, 3.2, 70], [3.4, 26.6, 13, 3.8, 44]], "erde", "#6b4a34"),
];
/** Was beim Hochschnellen mitfliegt: Erde rund um den Teller, darunter eine Garbe um den Arm – sie füllt den Boden, bis die Risse da sind. */
const SPRITZER = [...glutfeld([2.4, 1.9], [6, 1.8], [10.5, 1.75], [15.5, 1.8], [20, 1.9], [23.4, 2]), ...brocken([[-11, 9, -3, 3.4, 25], [9, 11, -9, 3, 60], [-6, 13, -11, 3.6, 15], [12, 14, 2, 3.8, 48], [-12, 17, 4, 3.4, 80], [2, 16, -12, 3.2, 33], [10, 19, -8, 4.2, 70], [-9, 21, -8, 4.4, 12], [4, 21, 11, 4, 55], [-3, 23, -13, 3.8, 41], [14, 23, 3, 4.2, 20], [-15, 24, 1, 4, 66]], "erde", "#6b4a34"),
  ...brocken([[-8, 11, -10, 1.8, 30], [11, 16, -5, 2, 65], [-13, 20, -3, 1.8, 10], [6, 22, -13, 2, 50], [0, 12, 12, 1.8, 20]], "ader", "#ff8a3c").map(({ texture, ...t }) => t), ...brocken([[-16, 1, -6, 3, 20], [-13, -3, -12, 2.2, 50], [-4, 0, -15, 2.8, 35], [6, -4, -14, 2, 70], [14, -1, -11, 2.6, 10], [20, -5, -3, 2, 44], [19, 1, 8, 3, 80], [-18, -4, 4, 2.2, 15], [-15, 0, 12, 2.8, 62], [0, -2, 19, 2.6, 28]], "erde", "#6b4a34")];

// ------------------------------------------------------------------ Bewegung

/** Hüfte, wenn der linke Unterschenkel senkrecht steht und der Oberschenkel um `grad` nach hinten kippt. */
const hocke = (grad, dreht = [0, 0, 0]) => [[0, 6 + 6 * Math.cos(grad * RAD), FUSS_L[1] + 6 * Math.sin(grad * RAD)], dreht];
/** Oben: `h` Pixel höher, geneigt um den Punkt, an dem der Arm aus dem Boden kommt. */
const wiege = (h, rx = 0, rz = 0) => {
  const v = dreh(drehung([rx, 0, rz]), [0, -STAND[1] - h, 0]);
  return [[v[0], -v[1], STAND[2] + v[2]], [LIEGT[0] + rx, 0, rz]];
};
const TIEF = [0.2, 0.2], HOCH_IM_ATEM = [0.7, -0.3];

const KOERPER = [
  [0, [0, 12.02, 0], [0, 0, 0]], [0.3, [1.1, 11.8, 0.6], [-9, 0, -4], "in"], [STAMPF, ...hocke(62, [10, 0, 0]), "out"],
  // der Boden bebt nach
  [0.61, ...hocke(43, [5, 0, 0])], [0.68, ...hocke(52, [6, 0, 1])],
  [BRICHT, ...hocke(34)], [BRICHT + 0.06, ...hocke(50, [4, 0, 0])], [MEHR, ...hocke(30)], [MEHR + 0.06, ...hocke(45, [4, 0, 0])], [HOCH, ...hocke(24, [-1, 0, 0])], [HOCH + 0.05, ...hocke(50, [4, 0, 0])], [FALL, ...hocke(22, [-4, 0, 0]), "in"],
  [FALL + 0.045, ...hocke(29, [-4.8, 0, 0]), "linear"], [FALL + 0.09, ...hocke(58, [-9, 0, 0]), "linear"], [FALL + 0.16, ...hocke(92, [-12, 0, 0]), "linear"], [DRIN, ...hocke(130, LIEGT), "out"],
  [OBEN, ...wiege(1.6)], [OBEN + 0.2, ...wiege(0.1)], [OBEN + 0.42, ...wiege(0.9)], [3.05, ...wiege(0.6)],
  [4.7, ...wiege(...TIEF)], [RECKT[0], ...wiege(...HOCH_IM_ATEM)], [RECKT[2], ...wiege(...TIEF)],
  [KLOPFT[0] + 0.12, ...wiege(0.1)], [KLOPFT[1], ...wiege(0.6)], [KLOPFT[1] + 0.12, ...wiege(0.1)],
  // die Hand freut sich
  [9.2, ...wiege(0.7, 0, 1.1)], [9.62, ...wiege(0.3, 0, -1.1)], [10.04, ...wiege(0.7, 0, 0.8)],
  [12.2, ...wiege(...TIEF)], [13.6, ...wiege(...HOCH_IM_ATEM)], [15, ...wiege(...TIEF)],
];
/** Zum Daumen hinübergebeugt; ein- und ausgeatmet; hin und her geschaukelt. */
const BEUGT = [-14, -6, 14], EIN = plus(ANGELEHNT, [-4, 0, -1.5]), AUS = plus(ANGELEHNT, [4, 0, 1.5]), LANG = [-33, 0, 3], schaukel = (grad) => plus(ANGELEHNT, [1, 0, grad]), FANG = [-6, 0, 2];
const TAILLE = [
  [0, [0, 0, 0]], [0.3, [-14, 8, 4], "in"], [STAMPF + 0.02, [32, -6, 0], "out"], [0.76, [16, -2, 0]], [BRICHT, [-6, 0, 0]], [BRICHT + 0.07, [6, 0, 3]], [MEHR, [-10, 0, 0]], [MEHR + 0.07, [2, 0, -3]], [FALL, [-22, 0, 0], "in"],
  [DRIN, FANG, "out"], [DRIN + 0.14, [12, 0, 2]], [OBEN + 0.03, [-2, 0, 3]], [OBEN + 0.32, plus(ANGELEHNT, [-5, 0, 0])], [OBEN + 0.62, plus(ANGELEHNT, [2, 0, 0])], [3.05, EIN],
  // räkeln, die Hand reckt sich mit
  [4.7, AUS], [RECKT[0], LANG], [RECKT[1], plus(LANG, [-2.5, 0, -2]), "in"], [RECKT[2], plus(AUS, [3, 0, 2])], [7.3, EIN], [8.1, BEUGT], [8.8, BEUGT], [9.2, schaukel(5)], [9.62, schaukel(-5)], [10.04, schaukel(4)], [10.7, EIN],
  [12.2, AUS], [13.6, EIN], [15, AUS],
];

/** Punkt der Brust beim Auffangen in der Welt (Boden y 0), damit die Stufen genau dort stehen, wo gleich die Finger sind. */
const FANGORT = hocke(130, LIEGT);
const inWelt = (p) => plus(dreh(drehung(LIEGT), plus(p, [0, -12, 0])), [FANGORT[0][0], -FANGORT[0][1], FANGORT[0][2]]);
const beimFang = (p) => inWelt(punkt(taille(FANG).haupt, punkt(AN_BRUST, p)));
const daumenBeimFang = (p) => plus(p, [FANGORT[0][0], -FANGORT[0][1], FANGORT[0][2] + VORAUS]);
const ERDE = [[12.4, -4, 3.4], [21, 0, 2.6], [-13.4, 9.6, 3], [-6, 11.4, 2.6], [0, 11, 3], [6.4, 19.4, 2.8], [-4.6, 19.6, 2.8], [13, 16, 2.6]];
const ERSTE = stufe([6.4, 7, 6.6, 6, 5], ERDE.map(([x, z, g]) => [x * 1.02, z, g * 0.8])), ZWEITE = stufe([14, 15.6, 14.6, 12, 8.6], ERDE.map(([x, z, g]) => [x * 1.05, z, g])), DRITTE = stufe([22.6, 25.6, 24, 18.6, 10.6], ERDE.map(([x, z, g]) => [x * 1.09, z * 1.05, g * 1.15]));

const li = ([x, y, z]) => [-x, y, z], RUHE = [-6.2, 10.6, -1], AUSSEN = [-1, 0.5, 0.4], OFFEN = [-0.6, 1, 0.3], HINTERKOPF = [-5.3, -2.7, 6.4], BREIT = [-1, -0.5, -0.4];
/** Ausholen, Fäuste nach unten, heraufrufen, fallen, gefangen – beide Arme spiegelgleich, links einen Hauch später. */
const ARM = (s) => { const w = (p) => (s < 0 ? p : li(p)), v = s < 0 ? 0 : 0.03; return [
  [0, w(RUHE), w(AUSSEN)], [0.28 + v, w(s < 0 ? [-7.4, -5.6, -2] : [-9, 5, -4.4]), w(AUSSEN), "in"], [STAMPF + 0.02, w([-7.4, 9, -4.6]), w(AUSSEN), "out"], ...(s < 0 ? [[0.74, [-9, 8.4, -4.4], OFFEN]] : []),
  [BRICHT + v, w([-11, 4.4, -5]), w(OFFEN)], [BRICHT + 0.08 + v, w([-11.4, 6, -4.4]), w(OFFEN)], [MEHR + v, w([-11.6, 0.4, -4.6]), w(OFFEN)], [MEHR + 0.08 + v, w([-12, 2, -4]), w(OFFEN)], [FALL - 0.04 + v, w([-10.4, -5, -2.6]), w(OFFEN)],
  [FALL + 0.14 + v, w([-13, 0, -2.6]), w(AUSSEN)], [DRIN + 0.02, w([s < 0 ? -11.4 : -10.2, s < 0 ? 4 : 2.4, -4.6]), w(AUSSEN), "out"], [DRIN + 0.16, w(s < 0 ? [-8.4, 9.2, -2.4] : [-9.4, 4.6, -5.4]), w(AUSSEN)], [OBEN + 0.02, w([-11, -1, -3.4]), w(AUSSEN)],
]; };
const ARM_RECHTS = [...ARM(-1), [OBEN + 0.34, [-10, -5, 0.6], BREIT], [OBEN + 0.72, plus(HINTERKOPF, [-1.4, -0.6, 0]), BREIT], [OBEN + 0.9, HINTERKOPF, BREIT],
  [4.7, HINTERKOPF, BREIT], [5.1, [-10, -4.4, 2], BREIT], [RECKT[0] + 0.06, [-10, -3.2, -5.2], BREIT], [RECKT[1], [-9, -4.2, -5.6], BREIT, "in"], [RECKT[2] - 0.06, [-10.6, -4.2, 0.6], BREIT], [RECKT[2] + 0.2, HINTERKOPF, BREIT],
  // lässig hinunterwinken
  [WINKT, HINTERKOPF, BREIT], [WINKT + 0.24, [-10, -3.6, 1.6], BREIT], [WINKT + 0.5, [-11.6, -3, -4], OFFEN], ...[-7.8, -13, -7.8, -13].map((x, i) => [WINKT + 0.74 + i * 0.22, [x, x < -10 ? -0.6 : -5.4, -4], OFFEN]), [WINKT + 1.7, [-10, -3.8, 1.6], BREIT], [WINKT + 1.98, HINTERKOPF, BREIT]];
/** Linke Hand `h` Pixel über der Daumenkuppe, im Raum der Brust, die um `t` geneigt ist. */
const daumen = (h, t) => { const { r, p } = taille(t).haupt; return dreh(quer(r), inHand(11 - h * 0.9, -11 - h * 0.8, -1.6).map((v, i) => v - p[i])); };
const SEIT = [0.8, 0.5, 0.6];
const ARM_LINKS = [...ARM(1),
  [OBEN + 0.4, [12, -3, -1], SEIT], [OBEN + 0.74, daumen(0, plus(ANGELEHNT, [1, 0, 0])), SEIT], [3.05, daumen(0, EIN), SEIT], [4.7, daumen(0, AUS), SEIT], [RECKT[0], [10.4, -3, -5.2], SEIT], [RECKT[1], [9.6, -4, -5.6], SEIT, "in"], [RECKT[2], daumen(0, plus(AUS, [3, 0, 2])), SEIT], [7.3, daumen(0, EIN), SEIT],
  [8.08, daumen(3, BEUGT), SEIT, "in"], [KLOPFT[0], daumen(0, BEUGT), SEIT, "out"], [8.46, daumen(2.6, BEUGT), SEIT, "in"], [KLOPFT[1], daumen(0, BEUGT), SEIT, "out"], [8.8, daumen(0.2, BEUGT), SEIT],
  [9.2, daumen(0, schaukel(5)), SEIT], [9.62, daumen(0, schaukel(-5)), SEIT], [10.04, daumen(0, schaukel(4)), SEIT], [10.7, daumen(0, EIN), SEIT],
  [12.2, daumen(0, AUS), SEIT], [13.6, daumen(0, EIN), SEIT], [15, daumen(0, AUS), SEIT],
];
const KOPFSPUR = [
  [0, [0, 0, 0]], [0.3, [-8, 6, 0], "in"], [STAMPF + 0.05, [24, -4, 0], "out"], [0.76, [26, 0, 0]], [BRICHT + 0.05, [2, -26, 0]], [MEHR + 0.06, [-2, 26, 0]], [FALL, [-14, 0, 0]], [DRIN, [24, 0, 0], "out"], [DRIN + 0.18, [4, 0, 0]], [OBEN + 0.04, [22, 0, 0]], [OBEN + 0.36, [4, 0, -2]], [3.15, [14, 0, -2]],
  [4.75, [9, 0, -4]], [RECKT[0] + 0.1, [-10, 8, -5]], [RECKT[1] + 0.04, [-14, -4, -1], "in"], [RECKT[2] + 0.06, [16, -4, -6]], [6.95, [9, -14, -5]], [7.4, [14, -14, -4]], [7.95, [14, -42, -8]], [8.8, [14, -42, -8]], [9.25, [16, -28, -5]], [9.67, [12, -4, 5]], [10.1, [12, 0, -4]], [10.8, [14, 0, -2]],
  [WINKT, [11, 0, -3]], [WINKT + 0.45, [17, 16, 6]], [WINKT + 1.4, [19, 16, 4]], [WINKT + 1.95, [13, 2, -3]], [15, [9, 0, -4]],
];

const SOHLE_L = inHand(-1.4, 0.2, -10.9), GEKREUZT = inHand(5.5, -5.5, -5), KNIE_L = [0.1, -1, -0.4], KNIE_R = [-1.6, -1, -0.2];
const steh = (x, z, h = 0) => [x, h, z], VORN = [0, 0, -1];
const BEIN_LINKS = [
  [0, steh(1.9, 0), VORN], [0.12, steh(1.9, -1, 0.6), VORN], [0.24, steh(...FUSS_L), VORN], [0.3, steh(...FUSS_L), VORN, "in"], [STAMPF, steh(...FUSS_L), VORN, "out"],
  ...KOERPER.filter(([t]) => t > STAMPF && t <= DRIN).map((k) => [k[0], steh(...FUSS_L), VORN, k[3]]),
  [2.2, inHand(1.9, 1, -4.6), KNIE_L, "leib"], [2.36, inHand(2.2, -0.4, -6.6), KNIE_L, "leib"], [2.54, SOHLE_L, KNIE_L, "leib"],
  [4.7, SOHLE_L, KNIE_L, "leib"], [RECKT[0], plus(SOHLE_L, [0, -0.6, -0.4]), KNIE_L, "leib"], [RECKT[1], plus(SOHLE_L, [0, -0.6, -0.4]), KNIE_L, "leib", "in"], [RECKT[2], SOHLE_L, KNIE_L, "leib"],
];
const wippt = (t0, n) => Array.from({ length: 2 * n + 1 }, (_, i) => [t0 + i * 0.26, i % 2 ? plus(GEKREUZT, [0, -3, 0]) : GEKREUZT, KNIE_R, "leib"]);
const BEIN_RECHTS = [
  [0, steh(-1.9, 0), VORN], [0.3, steh(-3.6, -4.6, 9), [-0.2, -0.3, -1], "in"], [STAMPF, steh(-4.6, -3.4), [-0.4, 0, -1], "out"],
  ...KOERPER.filter(([t]) => t > STAMPF && t <= FALL).map((k) => [k[0], steh(-4.6, -3.4), [-0.4, 0, -1], k[3]]),
  [FALL + 0.12, steh(-4.4, -6, 3), [-0.3, 0, -1], "linear"], [DRIN, inHand(-4, -1.4, -10.4), [-0.3, -1, -0.6], "leib", "out"], [DRIN + 0.18, inHand(-4, 0, -10.4), [-0.3, -1, -0.6], "leib"], [OBEN, inHand(-3.6, -4.6, -10), [-0.3, -1, -0.6], "leib"],
  [2.38, inHand(-1, -9, -8), [-1, -1, -0.7], "leib"], [2.68, plus(GEKREUZT, [0, 0.5, 0]), KNIE_R, "leib"], [2.82, GEKREUZT, KNIE_R, "leib"],
  ...wippt(3.4, 2), [RECKT[0], plus(GEKREUZT, [0.4, -1.6, -1]), KNIE_R, "leib"], [RECKT[2] + 0.1, GEKREUZT, KNIE_R, "leib"], ...wippt(10.5, 2),
];

const titan_palm = {
  id: "titan_palm", names: { en_us: "Titan Palm", de_de: "Titanenhand" }, loop: true, icon: 4.6, reward: "shop_titan_palm",
  textures,
  ...sitzer({ huefte: KOERPER, taille: TAILLE, kopf: KOPFSPUR, haende: { right_arm: ARM_RECHTS, left_arm: ARM_LINKS }, fuesse: { right_leg: BEIN_RECHTS, left_leg: BEIN_LINKS } }),
  props: [
    { ...amBoden, from: STAMPF, to: STAMPF + 0.12, parts: rissfeld([-0.2, 0.5]) },
    { ...amBoden, from: STAMPF + 0.12, to: BRICHT, parts: rissfeld([-0.2, 0.72]) },
    { ...amBoden, from: BRICHT, to: MEHR, parts: ERSTE },
    { ...amBoden, from: MEHR, to: HOCH, parts: ZWEITE },
    { ...amBoden, from: HOCH, to: DRIN, parts: DRITTE },
    { ...amHand, from: DRIN, parts: [...HAND, ...KRANZ] },
    { on: "body", at: AN_BRUST.p.map((v) => rund(v, 3)), rot: winkel(AN_BRUST.r).map((v) => rund(v, 3)), from: DRIN, parts: FINGER.flatMap((f, i) => finger(wege(f), i)) },
    { ...amHand, from: DRIN, to: DRIN + 0.26, parts: SPRITZER },
  ],
  particles: [
    { kind: "flame", from: STAMPF, to: DRIN, on: "left_leg", at: [-1.9, 11, 2], rate: 40, spread: 18 },
    { kind: "smoke", from: BRICHT, to: DRIN, on: "left_leg", at: [-1.9, 9, 6], rate: 40, spread: 24 },
    { kind: "smoke", from: DRIN, to: DRIN + 0.4, at: [0, 27, 4], half: "lower", rate: 40, spread: 24 },
    { kind: "flame", from: DRIN + 0.3, at: [0, 32, 0], half: "lower", rate: 9, spread: 18 },
    { kind: "portal", from: DRIN, to: 3, at: [0, 14, 4], half: "lower", rate: 40, spread: 20 },
    { kind: "heart", from: KLOPFT[1], to: KLOPFT[1] + 0.7, at: [15, 0, -4], half: "lower", rate: 6, spread: 5 },
  ],
  sounds: [
    { t: STAMPF, sound: "boom" }, { t: BRICHT, sound: "boom" }, { t: MEHR, sound: "boom" }, { t: DRIN, sound: "boom" }, { t: HOCH, sound: "whoosh" }, { t: OBEN, sound: "portal" },
    { t: KLOPFT[0], sound: "step" }, { t: KLOPFT[1] + 0.12, sound: "chime" },
  ],
};

export default [titan_palm];
