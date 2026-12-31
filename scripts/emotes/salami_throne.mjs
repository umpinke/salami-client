/**
 * Salami-Thron: zweimal in die Hände geklatscht, nach hinten abgesprungen – im Flug erscheint der Thron unter der Figur, beide krachen
 * auf den Boden, der Schinken rollt aus. Dann wird gethront: Knöchel aufs Knie, Ellbogen auf die Lehne, Wange auf die Faust, in der
 * anderen Hand eine Salamischeibe.
 *
 * Der Thron hängt an der Hüfte. Er wird in der Welt gebaut (Boden y 0, oben negativ, vorn z−) und mit der Umkehrung der Sitzhaltung
 * befestigt. Solange er zu sehen ist, bewegt sich die Hüfte nur, wie sich auch der Thron bewegt (fallen, kippen); danach steht sie
 * still, und es leben Brust (Taille), Kopf, Arme und Beine.
 *
 * `sitzer` (unten) baut die Spuren aus Punkten für Hände und Sohlen; `titan_palm.mjs` benutzt es mit.
 */
import { biegung, dreh, glied, greife, mal, punkt, taille, um as quer, winkel as drehung, winkelAus as winkel } from "./gelenk.mjs";
import { achteck, bild, teil, um } from "./werkzeug.mjs";

const RAD = Math.PI / 180;
export const rund = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n + 0;
export const plus = (a, b) => a.map((v, i) => v + (b[i] ?? 0));
const minus = (a, b) => a.map((v, i) => v - b[i]);

// ------------------------------------------------------------------ Spuren aus Punkten

const WEGE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, back: (f) => 1 + 2.70158 * (f - 1) ** 3 + 1.70158 * (f - 1) ** 2, hold: (f) => (f < 1 ? 0 : 1) };
/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen – sonst dreht sich ein Glied einmal um sich selbst. */
const nahAn = (vor, rot) => (!vor ? rot : [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)))
  .sort((p, q) => Math.hypot(...p.map((w, i) => w - vor[i])) - Math.hypot(...q.map((w, i) => w - vor[i])))[0]);
const lies = (keys, t) => {
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys.at(-1)[0]) return keys.at(-1)[1];
  const n = keys.findIndex((k) => k[0] > t), [ta, a, weg = "sine"] = keys[n - 1], [tb, b] = keys[n];
  return a.map((v, i) => v + (b[i] - v) * WEGE[weg]((t - ta) / (tb - ta)));
};
const mitWeg = (bild, weg) => (weg && weg !== "sine" ? { ...bild, curve: weg } : bild);

/**
 * Alle Spuren eines Emotes. Schlüsselbilder sind [t, …Punkte, Weg?]; Hüfte = Drehpunkt der Figur (Höhe über dem Boden, y+ oben).
 *   huefte: [t, [x, Höhe, z], [rx, ry, rz]]      taille, kopf: [t, [rx, ry, rz]]
 *   haende: { right_arm: [t, [x, y, z], [Ellbogen zeigt nach]] }   im Raum der Brust, mit "welt" dahinter: [x, Höhe, z] in der Welt
 *   fuesse: { right_leg: [t, [x, Höhe, z], [Knie zeigt nach]] }    Sohle in der Welt (Richtung mit y+ unten); mit `am: "leib"` als drittem
 *           Punkt im Raum der Hüfte (Hüftgelenk bei ∓1.9, 12, 0)
 */
export function sitzer({ huefte, taille: brust, kopf, haende, fuesse }) {
  const wo = huefte.map(([t, [x, h, z], rot, weg]) => [t, [x, 12 - h, z, ...rot], weg]);
  const glieder = (name, liste, ziel) => {
    let vor;
    return { keys: liste.map((k) => {
      const { ort, knick, weg } = ziel(k), da = greife(name, ort, knick);
      if (da.daneben > 0.6) console.warn(`  ${name} zu kurz bei ${k[0].toFixed(2)} s: ${da.daneben.toFixed(1)} Pixel`);
      vor = nahAn(vor, da.rot);
      return mitWeg({ t: rund(k[0], 3), rot: vor.map((v) => rund(v, 1)), bend: rund(da.grad, 1) }, weg);
    }) };
  };
  const tracks = { head: { base: "current", keys: kopf.map(([t, rot, weg]) => mitWeg({ t: rund(t, 3), rot: rot.map((v) => rund(v, 1)) }, weg)) } };
  for (const [name, liste] of Object.entries(haende)) tracks[name] = glieder(name, liste, ([t, ort, knick, ...rest]) => {
    if (rest[0] !== "welt") return { ort, knick, weg: rest[0] };
    const w = lies(wo, t), auf = taille(lies(brust, t)).haupt, leib = plus(dreh(quer(drehung(w.slice(3))), [ort[0] - w[0], 12 - ort[1] - w[1], ort[2] - w[2]]), [0, 12, 0]);
    return { ort: dreh(quer(auf.r), minus(leib, auf.p)), knick, weg: rest[1] };
  });
  for (const [name, liste] of Object.entries(fuesse)) tracks[name] = glieder(name, liste, ([t, ort, knick, ...rest]) => {
    const amLeib = rest[0] === "leib", weg = amLeib ? rest[1] : rest[0];
    if (amLeib) return { ort, knick, weg };
    const w = lies(wo, t), zu = quer(drehung(w.slice(3)));
    const ziel = (h) => ({ ort: plus(dreh(zu, [ort[0] - w[0], 12 - h - w[1], ort[2] - w[2]]), [0, 12, 0]), knick: dreh(zu, knick), weg });
    let hoch = ort[1];
    // am Boden zählt die tiefste Ecke der Sohle, nicht ihre Mitte
    for (let i = 0; i < 5 && ort[1] < 1; i++) {
      const z = ziel(hoch), da = greife(name, z.ort, z.knick), r = mal(quer(zu), glied(name, da.rot, biegung(name, da.grad)).haupt.r);
      hoch = ort[1] + 2 * Math.abs(r[3]) + 2 * Math.abs(r[5]);
    }
    return ziel(hoch);
  });
  return {
    tracks,
    waist: { keys: brust.map(([t, rot, weg]) => mitWeg({ t: rund(t, 3), rot: rot.map((v) => rund(v, 1)) }, weg)) },
    body: { keys: wo.map(([t, w, weg]) => mitWeg({ t: rund(t, 3), pos: w.slice(0, 3).map((v) => rund(v)), rot: w.slice(3).map((v) => rund(v)) }, weg)) },
  };
}
/** Hand so, dass der Punkt `an` (im Raum des Unterarms) auf `ziel` (im Raum der Brust) liegt. */
export function halte(name, ziel, an, knick) {
  let hand = [...ziel];
  for (let i = 0; i < 40; i++) { const da = greife(name, hand, knick), p = punkt(glied(name, da.rot, biegung(name, da.grad)).haupt, an); hand = plus(hand, minus(ziel, p).map((v) => v * 0.6)); }
  return hand;
}

// ------------------------------------------------------------------ Zeiten (alles hängt an diesen)

const KLATSCH = [0.27, 0.53], HOCKE = 0.88, AB = 1.02, DA = 1.22, BUMM = 1.48, VORN = 1.64, ROLLT = 1.8, LIEGT = 1.94, SCHEIBE = 2.86;
const BISS = [5.16, 9.5, 11.9], NEU = 13.3;

// ------------------------------------------------------------------ Raum

/** Sitzhaltung der Hüfte: Ort in der Welt (Höhe über dem Boden) und Drehung – zurückgelehnt, ein wenig zur rechten Lehne. */
const HUEFTE = [-0.4, 8.2, 5], SITZ = [-15, -5, -3];
const S = drehung(SITZ), SU = quer(S);
/** Mitte des Throns auf dem Boden. */
const THRON = [0, 0, HUEFTE[2] + 1.8];
/** Requisite, deren Nullpunkt in der Welt des Throns bei `p` liegt (y+ unten) und die dort um `rot` gedreht ist. */
const steht = (p, rot = [0, 0, 0]) => {
  const at = dreh(SU, [p[0] + THRON[0] - HUEFTE[0], p[1] + HUEFTE[1], p[2] + THRON[2] - HUEFTE[2]]);
  return { on: "body", half: "lower", at: [at[0], at[1] + 12, at[2]].map((v) => rund(v, 3)), rot: winkel(mal(SU, drehung(rot))).map((v) => rund(v, 3)) };
};
/** Hüfte samt Thron: um die hinteren Füße nach hinten gekippt (Grad) und `h` Pixel über dem Boden. → [Ort, Drehung] */
const samt = (grad, h = 0, z = 0) => {
  const k = drehung([-grad, 0, 0]), p = [0, 0, THRON[2] + 5.8], o = plus(dreh(k, [HUEFTE[0], -HUEFTE[1], HUEFTE[2] - p[2]]), p);
  return [[o[0], h - o[1], o[2] + z], winkel(mal(k, S))];
};

// ------------------------------------------------------------------ Texturen

const SALAMI = { a: "#9a2430", b: "#b0333d", c: "#861b28", d: "#c0525a", e: "#a52a35" };
const textures = {
  leer: bild({ a: "#7a1a22" }, ["."], { fit: true }),
  anschnitt: bild({ k: "#6d1520", r: "#b23440", d: "#96242f", f: "#f2d8c0", g: "#e3b7a2" }, ["..kkkk..", ".krrfrk.", "krfrrrdk", "krrrgfrk", "kfrdrrrk", "krrfrrgk", ".krrrfk.", "..kkkk.."], { fit: true }),
  haut: bild(SALAMI, ["ea", "be", "ac", "db", "ea", "ca", "be"], { fit: true }),
  hautq: bild(SALAMI, ["abecdab", "caaebec"], { fit: true }),
  kaese: bild({ a: "#ffc24d", b: "#ffd06c", c: "#f2ab38", d: "#d98c28" }, ["abca", "bdab", "abac", "cabd"], { fit: true }),
  loecher: bild({ a: "#ffc24d", b: "#ffd06c", c: "#f2ab38", o: "#b86a1e", p: "#d98c28" }, ["bbabbb", "aopaab", "appabo", "abaaap", "copcac"], { fit: true }),
  schmelz: bild({ a: "#ffc24d", b: "#ffd373", c: "#f5ad3a", d: "#e08f2c", e: "#ffe29a" }, ["abacab", "bebadb", "acabba", "dabeac", "abcaba"], { texel: 2 }),
  wachs: bild({ a: "#7a1a22", b: "#8e222b", c: "#5f1118", d: "#a83840" }, ["dbd", "aca"], { fit: true }),
  kruste: bild({ a: "#b8743a", b: "#d39550", c: "#9a5a2a", d: "#7c431f", e: "#e2ad69" }, ["ebb", "bab", "acd"], { fit: true }),
  schinken: bild({ a: "#e87a78", b: "#ef8d88", c: "#d96a6b", d: "#f9c4b6" }, ["cbaaabdac", "bbaabdaac", "baabdaabb", "aabdcaabb", "abdcaabda", "adcaabdac", "dcbabbdaa", "abbdaaabd", "aabdaabdc", "caabdadca"], { fit: true }),
};
const ALLE = ["front", "back", "left", "right", "top", "bottom"];
/** Nur diese Seiten in der Farbe des Teils, die übrigen durchsichtig – was niemand sieht, kostet keine Fläche. */
const seiten = (...da) => Object.fromEntries(ALLE.filter((s) => !da.includes(s)).map((s) => [s, "leer"]));
/** Teile senkrecht verschieben (Koordinaten reichen nur bis 32). */
const hoch = (teile, dy) => teile.map((t) => (t.at ? { ...t, at: [t.at[0], rund(t.at[1] + dy), t.at[2]] } : { ...t, boxes: t.boxes.map(([x, y, ...r]) => [x, rund(y + dy), ...r]) }));
/** Flache Scheibe (Achse z) ohne die Flächen in ihrem Inneren. */
const platte = (color, [x, y, z], r, l, deckel = ["front"], dreh = 0, rand = true) => {
  const w = r * Math.tan(22.5 * RAD);
  return [0, 45].map((g) => teil(color, [um(0, 0, 0, 2 * r, 2 * w, l - g / 1200), um(0, 0, 0, 2 * w, 2 * r, l - g / 1200 - 0.02)], { at: [x, y, z], rot: [0, 0, g + dreh], texture: rand ? seiten(...deckel, "left", "right", "top", "bottom") : seiten(...deckel) }));
};

// ------------------------------------------------------------------ Thron (Boden y 0, oben negativ)

const SITZHOCH = 6.2, R = 8.6, W = R * Math.tan(22.5 * RAD), LAIB = 5;
const ARM = [8.6, -10, -1.4], AR = 2.7, AW = AR * Math.tan(22.5 * RAD), LANG = 17.6;
const armlehnen = [
  teil("#8e1f2b", [-1, 1].map((s) => um(s * ARM[0], ARM[1], ARM[2], 2 * AR, 2 * AW, LANG)), { texture: { ...seiten("front", "back"), left: "hautq", right: "hautq" } }),
  teil("#8e1f2b", [-1, 1].map((s) => um(s * ARM[0], ARM[1], ARM[2], 2 * AW, 2 * AR, LANG - 0.02)), { texture: { ...seiten("front", "back", "bottom"), top: "haut" } }),
  ...[-1, 1].flatMap((s) => [
    teil("#8e1f2b", [um(0, 0, 0, 2 * AR, 2 * AW, LANG - 0.04)], { at: [s * ARM[0], ARM[1], ARM[2]], rot: [0, 0, 45], texture: { ...seiten("front", "back"), left: "hautq", right: "hautq" } }),
    teil("#8e1f2b", [um(0, 0, 0, 2 * AW, 2 * AR, LANG - 0.06)], { at: [s * ARM[0], ARM[1], ARM[2]], rot: [0, 0, 45], texture: { ...seiten("front", "back"), top: "haut", bottom: "haut" } }),
  ]),
  teil("#b23440", [-1, 1].map((s) => um(s * ARM[0], ARM[1], -10.3, 5.3, 5.3, 0.24)), { texture: { all: "leer", front: "anschnitt" } }),
];
/** Käselaib: vorn rechts fehlt ein Stück – dort geht das Bein hinunter. */
const UNTEN = [
  teil("#ffc24d", [[-R, -SITZHOCH, -2.2, 2 * R, LAIB, 2.2 + W]], { texture: { top: "kaese", left: "wachs", right: "wachs", front: "loecher", back: "leer" } }),
  teil("#ffc24d", [[0.7, -SITZHOCH, -R, W - 0.7, LAIB, 2 * R]], { texture: { top: "kaese", front: "wachs", back: "wachs", right: "loecher", left: "leer" } }),
  teil("#ffc24d", [[-W, -SITZHOCH, 0, W + 1.2, LAIB, R]], { texture: { top: "leer", back: "wachs", left: "leer", right: "leer" } }),
  teil("#ffc24d", [[4.3, -SITZHOCH + 0.02, -3.52, R - 4.3, LAIB - 0.04, 3.52 + W], [-R, -SITZHOCH + 0.02, -W, R, LAIB - 0.04, 2 * W]], { rot: [0, 45, 0], texture: { left: "wachs", right: "wachs", front: "leer", back: "leer" } }),
  teil("#ffc24d", [[-W, -SITZHOCH + 0.03, 1, 2 * W, LAIB - 0.06, R - 1]], { rot: [0, 45, 0], texture: { back: "wachs", front: "leer", left: "leer", right: "leer" } }),
  ...armlehnen,
  teil("#f2d8c0", [-1, 1].flatMap((s) => [um(s * ARM[0], ARM[1], 7.8, 2, 2, 1.2), um(s * ARM[0], ARM[1], 9, 3, 3, 1.2)]), { texture: { front: "leer" } }),
  teil("#5e2a1c", [[-6.6, -1.2, -2, 2.8, 1.2, 2.8], [3.8, -1.2, -5.8, 2.8, 1.2, 2.8], [-6.6, -1.2, 3, 2.8, 1.2, 2.8], [3.8, -1.2, 3, 2.8, 1.2, 2.8], [-8.4, -8.2, -3.2, 2.6, 2.6, 8.4], [5.8, -8.2, -3.2, 2.6, 2.6, 8.4]], { texture: { top: "leer", bottom: "leer" } }),
];

const breit = (l) => 1.6 + (l * 11.4) / 34, SCHRAEG = 18.4;
const streifen = [...Array(9)].map((_, i) => { const l = i * 3.8, b = breit(l + 1.2); return [-b, -l - 3.8, -1, 2 * b, 3.8, 2].map((v) => rund(v)); });
const kante = (s) => teil("#e39a34", [um(0, -9, 0, 1.9, 18, 2.6), um(0, 9, 0, 1.9, 18, 2.6)], { at: [rund(s * (1.6 + 17.6 * Math.sin(SCHRAEG * RAD))), rund(-17.6 * Math.cos(SCHRAEG * RAD)), 0], rot: [0, 0, s * SCHRAEG], texture: seiten("front", "back", "left", "right") });
/** Rand: vorn und oben gebacken, dazwischen abgeschrägt. */
const rinde = [-17, -8.5, 0, 8.5, 17].flatMap((g) => {
  const a = g * RAD, ort = { at: [36.4 * Math.sin(a), -36.4 * Math.cos(a), 0.2].map((v) => rund(v)), rot: [0, 0, g] };
  const weg = Object.fromEntries((Math.abs(g) > 16 ? [g > 0 ? "left" : "right"].map((k) => (k === "left" ? "right" : "left")) : ["left", "right"]).map((k) => [k, "leer"]));
  return [teil("#a5642f", [um(0, 0, 0, 6, 4.4, 6)], { ...ort, texture: { ...weg, front: "kruste" } }), teil("#a5642f", [um(0, -0.2, 0, 5.8, 6.2, 4)], { ...ort, texture: { ...weg, top: "kruste" } })];
});
const belag = (x, y, r = 3.2, d = 0) => [
  ...platte("#a92e39", [x, y, -1.2], r, 1.1, ["front"], d),
  teil("#f2d8c0", [um(-1.2, 0.9, 0, 1, 1), um(1.1, -1.3, 0, 1.1, 0.9, 1), um(0.9, 1.3, 0, 0.8, 0.8, 1), um(-0.8, -1.2, 0, 0.8, 1, 1)], { at: [x, y, -1.42], rot: [0, 0, d], texture: seiten("front") }),
];
const LEHNE = [
  teil("#d8953f", streifen, { texture: { front: "schmelz", left: "leer", right: "leer", top: "leer", bottom: "leer" } }), kante(-1), kante(1), ...rinde,
  teil("#a96a2c", [[-6.4, -30, 0.7, 3.4, 1.8, 0.5], [-4.6, -31.2, 0.7, 2.4, 3.6, 0.45], [3.6, -26.4, 0.7, 3, 1.6, 0.5], [-1.8, -11, 0.7, 2.2, 1.6, 0.5], [0.6, -32, 0.7, 4.4, 1.4, 0.5], [-3.4, -19.4, 0.7, 1.6, 2.6, 0.5]], { texture: seiten("back") }),
  ...belag(-6, -29.6, 3.1), ...belag(5.4, -30.6, 3.1, 60), ...belag(0.2, -24, 2.9, 130), ...belag(-5.2, -20.6, 2.6, 80),
];
const NEIGT = [-7, 0, 0];
/** Punkt auf der leicht nach hinten geneigten Lehne, ab der Spitze des Pizzastücks. */
const lehn = (...p) => dreh(drehung(NEIGT), p).map((v, i) => v + [0, -6, 7.2][i]);

const RADWEG = 21.4;
/** Pizzarad mit Griff, quer hinter der Lehne; hängt an `UNTEN`. */
const rad = (s) => ({
  ...teil("#9a2430", [um(0, 5, 0, 2.6, 28, 2.4), um(0, -RADWEG, 0, 2.6, 2.6, 3)]), at: lehn(0, -21, 3.6 + s * 0.8).map((v) => rund(v)), rot: winkel(mal(drehung(NEIGT), drehung([0, 0, s * 64]))).map((v) => rund(v, 3)),
  parts: [
    ...platte("#ff8a4a", [0, -RADWEG, 0], 6.9, 0.36, ["front", "back"], 22.5), ...platte("#2a1b1c", [0, -RADWEG, 0], 5.9, 0.8, ["front", "back"]), ...platte("#4e2d2c", [0, -RADWEG, 0], 3.9, 1, ["front", "back"], 0, false),
    teil("#6b4038", [um(0, 4.4 - RADWEG, 0, 1.8, 10, 2.6), um(0, 9.8 - RADWEG, 0, 2.7, 2.6, 2.8)]),
    teil("#f2d8c0", [um(0, 11.8 - RADWEG, 0, 3, 1, 2.8), um(0, 14.6, 0, 3, 1, 2.8), um(s * 2.9, -2.4 - RADWEG, 0, 0.9, 3.6, 0.92)]),
  ],
});

const RAND = "#f7dccb", ohneBoden = { texture: { bottom: "leer" } };
const TEPPICH = [
  teil(RAND, [[-7.4, -0.42, -25, 14.8, 0.42, 22], [-5.6, -0.42, -27, 11.2, 0.42, 2.1], [-3.4, -0.42, -28.4, 6.8, 0.42, 1.5]], ohneBoden),
  teil("#e87a78", [[-6.5, -0.6, -24.6, 13, 0.6, 21.4]], { texture: { top: "schinken", bottom: "leer" } }), teil("#f08f8a", [[-4.7, -0.58, -26.2, 9.4, 0.58, 1.8], [-2.8, -0.58, -27.4, 5.6, 0.58, 1.4]], ohneBoden),
];
/** Halb ausgerollt: vorn liegt noch die Rolle. */
const ROLLE = [
  teil(RAND, [[-7.4, -0.42, -14, 14.8, 0.42, 11]], ohneBoden), teil("#e87a78", [[-6.5, -0.6, -14, 13, 0.6, 11]], ohneBoden),
  ...achteck("#d76667", [0, -2, -14.6], 2, 13, "x"), ...achteck(RAND, [0, -2, -14.6], 1.9, 14.8, "x"),
];

// ------------------------------------------------------------------ Salamischeibe

const REIHEN = [5, 7.4, 8.6, 7.4, 5];
const FETT = [[-1.4, -3, 0.9], [1.3, -1.7, 1.1], [-2.6, -0.6, 0.9], [0, 0.4, 1], [2.6, 0.9, 0.9], [-1.6, 2.1, 1.1], [1.2, 3, 0.9]];
/** `weg` je Reihe: wie viele Pixel dort rechts schon abgebissen sind. */
const scheibe = (weg = [0, 0, 0, 0, 0]) => {
  const zeile = (rand, d) => REIHEN.map((b, i) => { const x0 = -b / 2 + rand, x1 = Math.min(b / 2 - rand, b / 2 - weg[i]); return x1 - x0 < 0.4 ? null : [x0, -4.3 + i * 1.72, -d / 2, x1 - x0, 1.73, d].map((v) => rund(v, 3)); }).filter(Boolean);
  const da = ([x, y]) => { const i = Math.floor((y + 4.3) / 1.72); return x + 0.5 < REIHEN[i] / 2 - weg[i]; };
  return [teil("#c0525a", zeile(0, 0.8)), teil("#c8404a", zeile(0.6, 1.06), { texture: seiten("front", "back") }), teil("#f2d8c0", FETT.filter(da).map(([x, y, g]) => um(x, y, 0, g, g, 1.24)), { texture: seiten("front", "back") })];
};
/** Hochkant auf der Daumenseite der linken Hand, die angebissene Seite (x+) zur Schulter hin. */
const GRIFF = [0, 0, 1, -0.88, 0.48, 0, -0.48, -0.88, 0], HAND = { on: "left_arm", at: [1, 9, -4.7], rot: winkel(GRIFF).map((v) => rund(v, 3)) };

// ------------------------------------------------------------------ Bewegung

const RUHE_R = [-6.2, 10.6, -1], RUHE_L = [6.2, 10.6, -1], AUSSEN_R = [-1, 0.5, 0.4], AUSSEN_L = [1, 0.5, 0.4];
const li = ([x, y, z]) => [-x, y, z];
/** Wange auf der Faust, Ellbogen vorn auf der Lehne; die linke Hand hält die Scheibe wie ein Glas. */
const FAUST = [-7, -0.6, -3.6], STUETZE = [-0.35, 1, -0.5], GLAS = [12, 3.2, -4.4], GLASARM = [0.4, 1, 0.5], BISSARM = [1, 0.7, 0.35], AUFLAGE = [-8.7, 15.4, 0.6], ATEM = [2.6, 0, 0.8];
const KOPF = [13, 8, -10], BRUST = [-8, 2, -12];
/** Füße im Sitzen: rechts steht auf dem Schinken, links liegt mit dem Knöchel auf dem rechten Knie. */
const sitz = (x, h, z) => [x + HUEFTE[0], h, z + HUEFTE[2]];
const STEHT_R = sitz(-3.4, 0.62, -6.4), KNIE_R = [-0.35, -0.2, -1], QUER = sitz(-3.2, 11.7, -5.7), KNIE_L = [2.1, -4.1, -3.7], GERADE_R = [-0.18, 0, -1], GERADE_L = [0.18, 0, -1];
const KOERPER = [
  [0, [0, 12.02, 0], [0, 0, 0]], [0.14, [0, 11.8, 0], [0, 5, 0], "in"], [KLATSCH[0], [0, 11.55, 0], [0, 0, 0], "out"], [0.4, [0, 11.8, 0], [0, -5, 0], "in"], [KLATSCH[1], [0, 11.45, 0], [0, 0, 0], "out"],
  [HOCKE, [0, 7.4, 2.4], [16, 0, 0], "in"], [AB, [0, 11.8, 1], [-4, 0, 0], "out"],
  // mit dem Thron: hoch, aufprallen (erst die hinteren Füße), nach vorn kippen, einmal nachfedern, stehen
  [DA, ...samt(6, 9.5, -1.6), "in"], [BUMM, ...samt(9), "in"], [VORN, ...samt(0), "out"], [VORN + 0.1, ...samt(2.4), "in"], [VORN + 0.21, ...samt(0)],
];
const TAILLE = [
  [0, [0, 0, 0]], [0.14, [-4, 6, 0], "in"], [KLATSCH[0], [7, -2, 0], "out"], [0.4, [-5, -6, 0], "in"], [KLATSCH[1], [10, 2, 0], "out"], [HOCKE, [30, 0, 0], "in"], [AB + 0.04, [-10, 0, 0], "out"],
  [DA, [6, 0, 0]], [BUMM, [-4, 0, 0], "out"], [BUMM + 0.13, [36, 0, 0]], [1.95, [-12, 0, 3]], [2.34, [-2, 5, -3]], [2.72, plus(BRUST, [-3, 0, -3])],
  [3, BRUST], [3.8, plus(BRUST, ATEM)], [4.5, BRUST], [BISS[0] - 0.05, [2, 7, -3], "out"], [BISS[0] + 0.25, [-10, -2, -6]], [6.4, BRUST],
  [7.3, [-1, -9, 0]], [8.3, [-3, -12, -3]], [8.9, BRUST], [BISS[1] - 0.05, [-4, 7, -4], "out"], [BISS[1] + 0.25, [-10, 0, -7]], [10.6, BRUST], [11.2, plus(BRUST, ATEM)],
  [BISS[2] - 0.05, [-4, 7, -4], "out"], [BISS[2] + 0.3, [-9, 2, -6]], [NEU - 0.25, [6, 14, -4], "in"], [NEU + 0.05, [-4, 10, 4], "out"], [14.2, BRUST], [15, plus(BRUST, ATEM)],
];
const KLATSCHT = (s) => { const w = (p) => (s < 0 ? p : li(p)), aussen = s < 0 ? AUSSEN_R : AUSSEN_L; return [
  [0, w(RUHE_R), aussen], [0.14, w([-7.6, 0.6, -5.8]), aussen, "in"], [KLATSCH[0], w([-2.05, -0.6, -7]), aussen, "out"], [0.4, w([-6.6, -0.6, -6.4]), aussen, "in"], [KLATSCH[1], w([-2.05, -0.8, -7]), aussen, "out"], [0.64, w([-3, 0.4, -7]), aussen],
  [HOCKE, w([-8.6, 8, 4.6]), aussen, "in"], [DA, w([-9, -5.4, -2]), aussen], [BUMM + 0.04, w([-12.4, 3.6, -3]), aussen, "out"], [BUMM + 0.24, w([-11, -3.6, -3.6]), aussen, "in"], [2.02, s < 0 ? AUFLAGE : [8.7, 15.6, 1.4], aussen, "welt", "out"],
]; };
/** Punkt am Rand der Scheibe, `tief` Pixel vor ihrer Mitte, am Mund. */
const BEISST = [[20, -6, 2], [26, 6, 0], [28, 10, -1]];
const zumMund = (kopf, tief) => halte("left_arm", dreh(drehung(kopf), [0, -1.4, -4.3]), [1, 9 - 0.88 * tief, -4.7 - 0.48 * tief], BISSARM);
const beissen = (n, tief) => { const t = BISS[n], da = zumMund(BEISST[n], tief); return [[t - 0.66, GLAS, GLASARM], [t - 0.06, da, BISSARM], [t + 0.02, da, BISSARM, "out"], [t + 0.2, plus(da, [2.2, 1.2, 0]), BISSARM], [t + 0.75, GLAS, GLASARM]]; };
const ARM_LINKS = [
  ...KLATSCHT(1), [2.3, [8.7, 15.6, 1.4], AUSSEN_L, "welt"], [2.62, plus(GLAS, [0, 1.6, 0]), GLASARM, "in"], [SCHEIBE, plus(GLAS, [0, -2.4, 0]), GLASARM, "out"], [3.1, GLAS, GLASARM],
  ...beissen(0, 3.6), ...beissen(1, 1.6), ...beissen(2, 1).slice(0, 4), [NEU - 0.3, plus(GLAS, [0.4, 1.8, 0.6]), GLASARM, "in"], [NEU, plus(GLAS, [0.6, -3.4, -0.6]), GLASARM, "out"], [NEU + 0.4, GLAS, GLASARM],
];
const WINK = (x) => [-10.6 + x, -3.4, -3];
const ARM_RECHTS = [
  ...KLATSCHT(-1), [2.34, AUFLAGE, STUETZE, "welt"], [2.6, [-9.6, 0.6, -5.6], STUETZE], [2.84, plus(FAUST, [0.3, 0.8, 0]), STUETZE], [3.04, FAUST, STUETZE],
  [BISS[0] - 0.5, FAUST, STUETZE], [BISS[0], AUFLAGE, STUETZE, "welt"], [6.9, AUFLAGE, STUETZE, "welt"], [7.36, WINK(-1), STUETZE], [7.68, WINK(3), STUETZE], [8, WINK(-1), STUETZE], [8.32, WINK(3), STUETZE], [8.8, FAUST, STUETZE],
  [BISS[1] - 0.5, FAUST, STUETZE], [BISS[1], AUFLAGE, STUETZE, "welt"], [BISS[1] + 0.7, AUFLAGE, STUETZE, "welt"], [10.9, FAUST, STUETZE], [BISS[2] - 0.5, FAUST, STUETZE], [BISS[2], AUFLAGE, STUETZE, "welt"], [NEU + 0.2, AUFLAGE, STUETZE, "welt"], [14.2, FAUST, STUETZE],
];
const kopfBiss = (n, t = BISS[n]) => [[t - 0.6, KOPF], [t, BEISST[n], "out"], [t + 0.2, [12, -8, 0]], [t + 0.46, [20, -5, 0]], [t + 0.7, [13, -3, -2]]];
const KOPFSPUR = [
  [0, [0, 0, 0]], [0.16, [-6, 0, 0], "in"], [KLATSCH[0] + 0.03, [6, 0, 0]], [KLATSCH[1] + 0.03, [8, 0, 0]], [HOCKE, [-24, 0, 0]], [DA, [12, 0, 0]], [BUMM, [4, 0, 0], "out"], [BUMM + 0.16, [30, 0, 0]], [1.95, [14, 0, 0]], [2.4, [6, 14, -4]], [2.8, plus(KOPF, [4, 0, -3])], [3.04, KOPF],
  ...kopfBiss(0), [6.55, KOPF], [7.3, [12, 18, -4]], [8.4, [12, 22, -6]], ...kopfBiss(1), ...kopfBiss(2), [NEU, [12, -24, 4]], [14.2, KOPF],
];
/** Fuß auf dem Knie wippt im halben Takt. */
const wippen = (t0, n, takt = 0.5) => Array.from({ length: 2 * n + 1 }, (_, i) => [t0 + (i * takt) / 2, i % 2 ? plus(QUER, [-0.5, 1.5, 0]) : QUER, KNIE_L]);
const stehen = (x, gerade) => [0, 0.14, KLATSCH[0], 0.4, KLATSCH[1], HOCKE].map((t, i) => [t, [x, 0, 0], gerade, [undefined, "in", "out", "in", "out", "in"][i]]);
const BEIN_RECHTS = [
  ...stehen(-1.9, GERADE_R), [AB, [-1.9, 0.4, -0.4], GERADE_R, "out"], [DA, [-2.6, 13, -7], [-0.2, -0.6, -1], "leib"], [BUMM + 0.02, [-2.6, 15, -8.6], [-0.2, -0.6, -1], "leib", "out"], [BUMM + 0.2, [-3, 9, -10.8], [-0.2, -0.6, -1], "leib", "in"],
  [2.02, STEHT_R, KNIE_R, "out"], [2.12, plus(STEHT_R, [0, 1.2, -0.4]), KNIE_R, "in"], [2.22, STEHT_R, KNIE_R],
];
const BEIN_LINKS = [
  ...stehen(1.9, GERADE_L), [AB, [1.9, 0.4, -0.4], GERADE_L, "out"], [DA, [2.6, 12, -7], [0.2, -0.6, -1], "leib"], [BUMM + 0.02, [2.6, 14.4, -8.6], [0.2, -0.6, -1], "leib", "out"], [BUMM + 0.24, [3, 7.6, -10.6], [0.2, -0.6, -1], "leib", "in"],
  [2.06, sitz(3, 4, -9), [0.3, -0.2, -1]], [2.36, sitz(1.6, 14.4, -9), [0.6, -0.6, -0.7]], [2.58, plus(QUER, [0, 0.8, 0]), KNIE_L, "in"], [2.7, QUER, KNIE_L],
  ...wippen(3.5, 2), ...wippen(6.4, 2), ...wippen(10.4, 2),
];

const salami_throne = {
  id: "salami_throne", names: { en_us: "Salami Throne", de_de: "Salami-Thron" }, loop: true, icon: 4, reward: "salami_salami_throne",
  textures,
  ...sitzer({ huefte: KOERPER, taille: TAILLE, kopf: KOPFSPUR, haende: { right_arm: ARM_RECHTS, left_arm: ARM_LINKS }, fuesse: { right_leg: BEIN_RECHTS, left_leg: BEIN_LINKS } }),
  props: [
    { ...steht([0, 0, 0]), from: DA, parts: [...UNTEN, rad(1), rad(-1)] },
    { ...steht(lehn(0, -18, 0), NEIGT), from: DA, parts: hoch(LEHNE, 18) },
    { ...steht([0, 0, 0]), from: ROLLT, to: LIEGT, parts: ROLLE },
    { ...steht([0, 0, 0]), from: LIEGT, parts: TEPPICH },
    { ...HAND, from: SCHEIBE, to: BISS[0], parts: scheibe() },
    { ...HAND, from: BISS[0], to: BISS[1], parts: scheibe([1.4, 3.2, 2.6, 3.4, 0.8]) },
    { ...HAND, from: BISS[1], to: BISS[2], parts: scheibe([3.4, 4.9, 4.4, 5.4, 3]) },
    { ...HAND, from: NEU, parts: scheibe() },
  ],
  particles: [
    { kind: "spark", from: KLATSCH[0], to: KLATSCH[1] + 0.1, at: [0, 0, -8], rate: 40, spread: 5 },
    { kind: "smoke", from: DA - 0.12, to: DA + 0.24, at: [0, 12, 0], rate: 40, spread: 15 },
    { kind: "smoke", from: BUMM, to: BUMM + 0.4, at: [0, 20, 4], rate: 40, spread: 20 },
    { kind: "spark", from: BUMM, to: BUMM + 0.3, at: [0, 6, 6], rate: 40, spread: 24 },
    { kind: "spark", from: SCHEIBE - 0.04, to: SCHEIBE + 0.2, on: "left_arm", at: [1, 10, -3], rate: 30, spread: 4 },
    { kind: "spark", from: NEU - 0.04, to: NEU + 0.2, on: "left_arm", at: [1, 10, -3], rate: 30, spread: 4 },
  ],
  sounds: [...KLATSCH.map((t) => ({ t, sound: "pop" })), { t: DA, sound: "whoosh" }, { t: BUMM, sound: "boom" }, ...BISS.map((t) => ({ t, sound: "eat" })), { t: NEU, sound: "pop" }],
};

export default [salami_throne];
