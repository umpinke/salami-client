/**
 * Lagerfeuer: Blick über die Schulter, hinsetzen – im selben Moment stehen Baumstamm und Feuerstelle da –, Feuerstein aus der Tasche holen,
 * mit zwei Schlägen Funken schlagen, vor der Stichflamme zurückzucken, die Hände reiben und wärmen, dann ein Marshmallow am Stock rösten und
 * dabei gemütlich drehen, pusten, mit der linken Hand abziehen, essen, genießen – zuletzt zweimal in die Glut stechen und sich zurücklehnen.
 *
 * Stamm und Feuer hängen an der Hüfte und stehen deshalb nur still, solange sich die Hüfte nicht bewegt: Ab dem Hinsetzen (`SITZT`) leben
 * nur noch Brust, Kopf, Arme und Füße. Darum erscheinen sie erst bei `LAGER`, wenn die Hüfte fast angekommen ist.
 */
import { dreh, punkt, taille, winkel } from "./gelenk.mjs";
import { bewege, halte, inBrust } from "./guitar_solo.mjs";
import { bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

const LAGER = 0.62, SITZT = 0.68, TASCHE = 1.12, FUNKE1 = 1.62, FUNKE2 = 1.94, BRENNT = 2.08, LODERT = 2.18, RUHIG = 2.44, REIBT = [2.82, 3.7], STOCK = 6.1, BRAUN = 8.55, PUSTE = [11.08, 11.5], ZIEHT = 12, ISST = 12.74, STOCHERT = [14.14, 14.46];

// ------------------------------------------------------------------ Raum

/** Hüfte im Sitzen [x, Höhe, z] und Mitte des Feuers in der Welt; `hier` rechnet in den Raum der Hüfte um (Boden y 0, oben negativ). */
const HUEFTE = [0, 7, 4], FEUER = [0, 0, -14.5];
const hier = ([x, h, z]) => [x - HUEFTE[0], 12 + HUEFTE[1] - h, z - HUEFTE[2]];
const plus = (a, b) => a.map((v, i) => v + b[i]);

// ------------------------------------------------------------------ Holz, Steine, Flammen

const textures = {
  leer: bild({ a: "#4a2f1e" }, ["."], { fit: true }),
  rinde: bild({ a: "#5b3a24", b: "#6b4630", c: "#4a2f1e", d: "#7a5238", e: "#3c2517" }, ["abacdbacabdc", "ccabbacebacb", "badcacbabcab", "acebabdcacba"], { texel: 0.8 }),
  ringe: bild({ k: "#4a2f1e", a: "#c79a63", b: "#b5854f", c: "#d8b07a", d: "#9a6d3e" }, ["..kkkk..", ".kabbak.", "kabccbak", "kbcddcbk", "kbcdacbk", "kabccbak", ".kabbak.", "..kkkk.."], { fit: true }),
  stein: bild({ a: "#7d7f88", b: "#8b8d96", c: "#6a6c75", d: "#5a5c64" }, ["bbab", "abca", "cacd"], { fit: true }),
  kohle: bild({ a: "#2a1a14", b: "#ff7a1f", c: "#ffb13a", d: "#8a2a10", e: "#3a221a" }, ["abdacea", "dcbaebd", "eabcdba"], { fit: true }),
  flamme: bild({ r: "#e8481a", o: "#ff7d1e", p: "#ff9c2e", y: "#ffc94a", w: "#fff0a8" }, [
    "....r.....", "....o...r.", "..r.oo....", "....opo.r.", ".r.oppo.o.", ".o.opypoo.", ".oooyypoo.", "oppoyyypor", "opyyywyypo", "oyywwwwypo", "opywwwwyyo", "ropyywyypr", ".roppypor.",
  ], { fit: true }),
  kern: bild({ o: "#ff9c2e", y: "#ffc94a", w: "#fff0a8", v: "#fffbe0" }, ["...y....", "...yo...", "..yyo.y.", "..ywy.y.", ".oywwyy.", ".yywwwyo", "oywvvwyo", ".ywvvwy."], { fit: true }),
  mais: bild({ a: "#fffaf0", b: "#f3e8d8", c: "#fff4e4" }, ["acb", "cab", "bac"], { fit: true }),
  braun: bild({ a: "#d99c58", b: "#b97634", c: "#edc68c", d: "#8f5524" }, ["cab", "bdb", "abc"], { fit: true }),
  gold: bild({ a: "#e8b878", b: "#d2934e", c: "#f3d6a8", d: "#a9662c" }, ["cab", "bda", "dbd"], { fit: true }),
};
const NUR = (...da) => Object.fromEntries(["front", "back", "left", "right", "top", "bottom"].filter((s) => !da.includes(s)).map((s) => [s, "leer"]));
/** Liegender Stamm, Achse x. */
const stamm = (at, r, l, rot = [0, 0, 0]) => {
  const w = r * Math.tan(Math.PI / 8);
  return { at, rot, color: "#5b3a24", texture: { all: "rinde", left: "leer", right: "leer" }, boxes: [um(0, 0, 0, l, 2 * w, 2 * r), um(0, 0, 0, l - 0.02, 2 * r, 2 * w)], parts: [
    teil("#5b3a24", [um(0, 0, 0, l - 0.04, 2 * w, 2 * r), um(0, 0, 0, l - 0.06, 2 * r, 2 * w)], { rot: [45, 0, 0], texture: { all: "rinde", left: "leer", right: "leer" } }),
    teil("#c79a63", [um(0, 0, 0, l + 0.1, 2 * r, 2 * r)], { texture: { ...NUR(), left: "ringe", right: "ringe" } }),
  ] };
};
const SITZ = [stamm(hier([0.4, 2.5, 5]), 2.5, 17, [0, 4, 0]), teil("#6b4630", [um(0, 0, 0, 1.4, 2.6, 1.4)], { at: hier([7.4, 5, 5.6]), rot: [18, 0, 24], texture: "rinde" })];
const F = hier(FEUER);
const steine = [...Array(9)].map((_, i) => { const w = (i * 2 * Math.PI) / 9 + 0.2, g = 1 + 0.18 * Math.sin(i * 5); return teil(["#7d7f88", "#6a6c75", "#8b8d96"][i % 3], [um(0, 0, 0, 3 * g, 2.1 * g, 2.3)], { at: plus(F, [Math.sin(w) * 5.7, -0.85, Math.cos(w) * 5.7]).map((v) => Math.round(v * 100) / 100), rot: [0, Math.round((w * 180) / Math.PI), (i % 2) * 6], texture: "stein" }); });
const GRUBE = [
  ...steine, teil("#8a2a10", [um(0, -0.35, 0, 8, 0.7, 8)], { at: F, texture: { all: "kohle" } }),
  ...[[35, 0, -1.1, 0], [-38, 0.4, -1.5, 4], [92, 0, -2.6, -5]].map(([g, x, y, k]) => ({ at: plus(F, [x, y, 0]), rot: [0, g, k], color: "#5b3a24", texture: { all: "rinde", left: "ringe", right: "ringe" }, boxes: [um(0, 0, 0, 8.6, 1.7, 1.7)] })),
];
/** Die Platten sind nur der Kern: Die Spitzen darüber bilden die Flammen-Partikel, die sich wirklich bewegen. */
const flammen = [[20, 7.8, 7.4], [80, 7.2, 6.4], [140, 7.6, 6.8], [50, 4.4, 4.4], [115, 4.2, 5]].map(([g, b, h], i) => teil(i < 3 ? "#ff7d1e" : "#ffc94a", [[-b / 2, -h, -0.05, b, h, 0.1]], { rot: [0, g, 0], texture: { ...NUR(), front: i < 3 ? "flamme" : "kern", back: i < 3 ? "flamme" : "kern" } }));

// ------------------------------------------------------------------ Stock in der Faust

const rohr = (l) => [teil("#7a5232", [um(0, (l - 3) / 2, 0, 0.7, l + 3, 0.7)], { texture: { all: "rinde" } }), teil("#6b4630", [um(0.5, l * 0.45, 0, 0.8, 0.45, 0.45)])];
const LANG = 9.6, marsh = (tex, farbe) => teil(farbe, [um(0, LANG - 0.6, 0, 2.3, 2.7, 2.3)], { texture: tex });
/** Der Stock verlängert den Unterarm ein wenig nach unten geneigt; `tipp`: seine Spitze im Raum des Unterarms. */
const HALT = { on: "right_arm", at: [-1, 8.6, 0], rot: [-24, 0, 0] };
const tipp = dreh(winkel(HALT.rot), [0, LANG - 0.6, 0]).map((v, i) => v + HALT.at[i]);

// ------------------------------------------------------------------ Haltungen

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1], UNTEN_R = [-0.5, 1, 0.1], UNTEN_L = [0.5, 1, 0.1];
const li = ([x, y, z]) => [-x, y, z];
const ROEST = [24, -6, 2];
/** Hand, die die Stockspitze an diesen Punkt der Welt hält, solange die Brust wie `t` steht. */
const spitze = (p, t, hin = UNTEN_R) => halte("right_arm", inBrust(p, HUEFTE, t), tipp, hin);
/** Punkt der Brust (Haltung `t`) in der Welt [x, Höhe, z]. */
const inWelt = (p, t) => { const [x, y, z] = punkt(taille(t).haupt, p); return [x + HUEFTE[0], 12 - y + HUEFTE[1], z + HUEFTE[2]]; };
/**
 * Gedreht wird mit dem Ellbogen wie an einem Bratspieß: Er schwenkt von unten nach außen, die Spitze bleibt dabei über der Glut stehen, und
 * der Stock rollt um seine eigene Achse eine Vierteldrehung weiter.
 */
const UNTER = [0.1, 1, 0.2], AUSSEN = [-0.8, 0.55, 0.2], UEBER_GLUT = [-0.4, 12.4, -12.6];
const DREHT = [[6.8, UNTER], [7.5, AUSSEN], [8.2, UNTER], [8.9, AUSSEN], [9.6, UNTER], [10.3, AUSSEN]];
const elle = (t) => { const n = Math.min(DREHT.length - 1, Math.max(1, DREHT.findIndex((k) => k[0] > t))), [ta, a] = DREHT[n - 1], [tb, b] = DREHT[n], f = (1 - Math.cos(Math.PI * Math.min(1, (t - ta) / (tb - ta)))) / 2; return a.map((v, i) => v + (b[i] - v) * f); };
const AM_FEUER = [...Array(71)].map((_, i) => 6.8 + i * 0.05).map((t) => [Math.round(t * 100) / 100, ...inWelt(spitze(UEBER_GLUT, ROEST, elle(t)), ROEST), "linear"]);
const UEBER = spitze(UEBER_GLUT, ROEST, UNTER), UEBER2 = spitze(UEBER_GLUT, ROEST, AUSSEN);
/** Stochern: Die Stockspitze sticht vor dem Holz zweimal in die Glut. */
const STICH = [54, -8, 0], stich = (h, z = -11.6) => inWelt(spitze([-0.4, h, z], STICH), STICH), IN_GLUT = [[STOCHERT[0] - 0.18, 9, -10.5], [STOCHERT[0], 3.6, -12.8], [14.3, 6.4], [STOCHERT[1], 2.4], [14.64, 8]].map(([t, h, z]) => [t, ...stich(h, z)]);
const KNIE_L = [5.2, 11.4, -2.2];
const WARM = [-3.9, 2.6, -8.3], vor = (z, y = 0) => [WARM[0], WARM[1] + y, WARM[2] - z];
/** Vor dem Gesicht: Stock aufgerichtet, das Marshmallow vor dem Mund. */
const NAH = [-0.9, 0.7, 0.2], VOR = halte("right_arm", [1, -0.8, -8.6], tipp, NAH);
/** Die linke Hand hält es mit den Fingerspitzen (`FINGER`, im Raum des Unterarms): zieht es vom Stock und führt es genau an den Mund. */
const FINGER = [-1.6, 10, -2.4], LOS = [2.4, -0.5, -8.2], GRIFF_R = halte("right_arm", LOS, tipp, NAH), GRIFF_L = halte("left_arm", LOS, FINGER, [0.7, 0.8, 0]);
const K_ISST = [10, -14, 0], ESS_ELLE = [0.5, 0.8, 0.87], MUND = halte("left_arm", dreh(winkel(K_ISST), [0, -1.5, -5]), FINGER, ESS_ELLE);
const schwing = (a, b, hz, amp) => (t) => { const f = Math.max(0, Math.min(1, (t - a) * 6, (b - t) * 6)); return amp.map((v) => v * f * Math.sin((t - a) * 2 * Math.PI * hz)); };
const BAUCH = [1.4, 7, -6.9], KREIST = (t) => { const f = Math.max(0, Math.min(1, (t - 13.06) * 7, (13.78 - t) * 7)), w = (t - 13.06) * 2 * Math.PI * 1.9; return [1.2 * f * Math.cos(w), 1.2 * f * Math.sin(w), 0]; };
const REIB = schwing(...REIBT, 2.4, [0, 0.9, -1.4]), KAU = schwing(ISST + 0.2, 13.8, 2.4, [4, 0, 1.5]), FROST = schwing(5, 5.36, 5, [0, 0, 3.5]), ATMET = schwing(4.1, 5, 0.6, [2, 0, 0]);
/** Füße: Stand rechts und links; `wipp` hebt einen in gleichmäßigem Takt. */
const FR = [-4, 0, -3.2], FL = [4, 0, -2.2];
const wipp = (f, ab, n, takt, hub) => [...Array(n)].flatMap((_, i) => [[ab + i * takt, ...f], [ab + (i + 0.5) * takt, f[0], hub, f[2]]]).concat([[ab + n * takt, ...f]]).map(([t, ...w]) => [Math.round(t * 1000) / 1000, ...w]);

const campfire = {
  id: "campfire", names: { en_us: "Campfire", de_de: "Lagerfeuer" }, loop: true, icon: 8.95,
  textures,
  ...bewege({
    dauer: 15,
    ort: [[0, 0, 0], [0.2, 0, -0.6], [LAGER + 0.02, 0, HUEFTE[2]]],
    hoehe: [[0, 12], [0.18, 12], [0.28, 11.6, "in"], [SITZT, HUEFTE[1]]],
    rumpf: [[0, 0, 0, 0], [0.18, -2, 10, 0], [0.42, 13, 0, 0], [LAGER, 0, 0, 0]],
    taille: [
      [0, 0, 0, 0], [0.2, -3, 16, 0], [0.48, 24, 0, 0], [SITZT, 16, 0, 0], [0.8, 26, 0, 0], [0.96, 8, 0, 0], [TASCHE, 7, -14, -5], [1.3, 8, -8, 0], [FUNKE1 - 0.12, 34, -7, 0, "in"], [FUNKE1, 41, 4, 0], [FUNKE2 - 0.13, 35, -8, 0, "in"], [FUNKE2, 43, 5, 0], [LODERT - 0.06, 38, 0, 0], [LODERT + 0.16, -14, 0, 0], [2.76, 10, 0, 0],
      [3.2, 17, 0, 4], [3.7, 19, 0, -4], [4.1, 29, 0, 0], [5, 27, 0, 0], [5.4, 24, 0, 0], [5.75, 12, -8, 0], [STOCK - 0.05, 8, -22, -6], [6.35, 8, -16, -4], [6.8, ...ROEST], [7.7, 23, -8, 0], [8.6, ...ROEST], [9.4, 21, -8, 3], [10.3, ...ROEST],
      [10.85, 3, 6, 0], [PUSTE[0] - 0.08, 0, 4, 0], [PUSTE[0] + 0.06, 13, 4, 0], [11.4, 1, 4, 0], [PUSTE[1] + 0.06, 13, 4, 0], [ZIEHT - 0.02, 6, 6, 0], [12.24, -5, -10, -3], [12.5, -7, -8, -2], [ISST, 9, -2, 0], [12.98, -8, 0, 0], [13.2, -7, 0, 8], [13.54, -7, 0, -8], [13.86, 0, 0, 0], [STOCHERT[0], ...STICH], [14.3, 47, -8, 0], [STOCHERT[1], 55, -8, 0], [14.84, 8, 4, 3],
    ],
    kopf: [
      [0, 0, 0, 0], [0.2, 10, 46, 0], [0.5, 0, 10, 0], [SITZT + 0.04, 2, 0, 0], [0.84, 10, 0, 0], [TASCHE, 14, -20, 0], [1.34, 0, 0, 0], [FUNKE1, -10, 4, 0], [FUNKE2, -8, 4, 0], [LODERT - 0.02, -20, 0, 0], [LODERT + 0.2, 4, 0, 0], [2.8, 0, 0, 0],
      [3.4, -6, 6, 6], [4.1, -18, 0, 0], [4.6, -14, 12, 7], [5.3, -18, -8, -4], [5.72, 2, -20, 0], [STOCK, 10, -34, 0], [6.4, 0, -14, 0], [6.85, -14, 4, 0], [7.5, -12, 2, 8], [7.95, -3, 7, -6], [8.4, -14, 6, 0], [8.8, -29, 13, 6], [9.3, -29, 9, 4], [9.75, -24, -14, -6], [10.4, -12, 4, 0],
      [10.9, 0, -4, 0], [11.02, -11, -4, 0], [PUSTE[0] + 0.06, 4, -4, 0], [11.42, -11, -4, 0], [PUSTE[1] + 0.06, 4, -4, 0], [ZIEHT, 4, -8, 0], [12.26, 0, -24, -5], [12.52, -8, -20, -4], [ISST - 0.03, ...K_ISST], [ISST + 0.06, ...K_ISST], [13, -15, 4, 0], [13.24, -14, 4, -9], [13.58, -14, -2, 9], [13.9, -4, 0, 0], [STOCHERT[0], -22, 0, 0], [STOCHERT[1], -22, -4, -3], [14.88, -10, 6, 8],
    ],
    rh: [
      [0, ...RUHE_R], [0.22, -7.6, 8.8, 0.6], [0.5, -6.6, 6, -6.4], [SITZT, -8.6, 5, -5], [0.84, -7, 9, -4.6], [TASCHE - 0.02, -6.6, 9.6, -2.6], [TASCHE + 0.06, -6.6, 9.4, -2.8], [FUNKE1 - 0.12, -5.4, 0.4, -7, "in"], [FUNKE1 + 0.02, -2, 5, -8], [FUNKE2 - 0.13, -5.6, 0, -7, "in"], [FUNKE2 + 0.02, -2, 5.2, -8], [LODERT - 0.06, -3, 5, -7.8], [LODERT + 0.16, -7.4, -1, -5.4],
      [2.78, -2.5, 4, -7.4], [3.72, -2.5, 4, -7.4], [4.1, ...vor(1.2)], [4.6, ...vor(-0.8, 0.3)], [5.1, ...vor(1.2, -0.5)], [5.48, ...vor(0)], [5.72, -7, 6, -4], [STOCK - 0.04, -10, 7.4, 3.4], [6.24, -11.4, 5, 0.8], [6.44, -9.8, 2, -4.4], [6.8, ...UEBER], [10.2, ...UEBER2],
      [10.85, ...VOR], [11.62, ...VOR], [ZIEHT - 0.12, ...GRIFF_R], [ZIEHT, ...GRIFF_R], [12.3, -8.6, 7.4, -4.6], [13.76, -8.4, 7, -4.8], [STOCHERT[1], ...UEBER], [14.82, -7.6, 5, -6.4],
    ],
    rw: [...AM_FEUER, ...IN_GLUT], rwan: [[0, 0], [6.6, 0], [6.84, 1], [10.24, 1], [10.5, 0], [13.84, 0], [STOCHERT[0] - 0.12, 1], [STOCHERT[1] + 0.04, 1], [14.72, 0]],
    rhin: [
      [0, -0.2, 0, 1], [0.5, -0.8, 0.8, 0.4], [LODERT, -0.8, 0.8, 0.2], [2.7, -1, 0.7, 0.1], [3.8, -1, 0.7, 0.1], [4.1, ...UNTEN_R], [4.62, ...UNTEN_R], [4.86, -1, 0.3, 0.1], [5.4, -1, 0.3, 0.1], [STOCK, -0.4, -0.3, 0.8],
      ...DREHT.map(([t, h]) => [t, ...h]), [10.85, ...NAH], [ZIEHT, ...NAH], [12.3, -0.6, 0.8, 0.5], [13.76, -0.6, 0.8, 0.5], [STOCHERT[0] - 0.1, ...UNTEN_R], [STOCHERT[1], ...UNTEN_R], [14.82, -0.6, 0.8, 0.4],
    ],
    lh: [
      [0, ...RUHE_L], [0.22, 7.6, 8.8, 0.6], [0.5, 6.6, 6, -6.4], [SITZT, 8.6, 5, -5], [0.84, 7, 9, -4.6], [TASCHE, 5.4, 8, -6], [FUNKE1 - 0.12, 2, 4.8, -8], [FUNKE2 + 0.02, 2, 4.8, -8], [LODERT - 0.06, 3, 5, -7.8], [LODERT + 0.2, 7.4, -1, -5.4],
      [2.78, 2.5, 4, -7.4], [3.72, 2.5, 4, -7.4], [4.1, ...li(vor(-0.8))], [4.6, ...li(vor(1.3, -0.5))], [5.1, ...li(vor(-0.8, 0.3))], [5.5, ...li(vor(0.4))], [5.9, 6, 7, -5], [11.56, 6.4, 7, -5], [ZIEHT - 0.1, ...GRIFF_L], [ZIEHT + 0.02, ...GRIFF_L], [12.24, 9.2, 0.4, -7], [12.5, 8.6, 0.4, -6.8], [ISST - 0.03, ...MUND], [ISST + 0.06, ...MUND], [12.98, 5.4, 4.6, -7], [13.2, ...BAUCH], [13.7, ...BAUCH], [13.94, 6, 7, -5],
    ],
    lhin: [[0, 0.2, 0, 1], [0.5, 0.8, 0.8, 0.4], [LODERT, 0.8, 0.8, 0.2], [2.7, 1, 0.7, 0.1], [3.8, 1, 0.7, 0.1], [4.1, ...UNTEN_L], [4.66, ...UNTEN_L], [4.9, 1, 0.3, 0.1], [5.4, 1, 0.3, 0.1], [6, 0.8, 0.4, 0.6], [11.5, 0.8, 0.4, 0.6], [ZIEHT - 0.1, 0.7, 0.8, 0], [12.4, 0.7, 0.8, 0.2], [ISST - 0.04, ...ESS_ELLE], [ISST + 0.08, ...ESS_ELLE], [13.2, 0.9, 0.4, 0.3], [13.9, 0.8, 0.4, 0.6]],
    lw: [[0, ...KNIE_L], [8.4, ...KNIE_L], [8.95, 5, 13.6, -6], [9.35, 4.6, 12.6, -6.4], [9.9, ...KNIE_L], [13.96, ...KNIE_L], [STOCHERT[0], ...plus(KNIE_L, [0.4, 0, -2.2])], [STOCHERT[1], ...plus(KNIE_L, [0.4, 0, -2.2])], [14.86, ...KNIE_L]], lwan: [[0, 0], [5.6, 0], [6, 1], [11.5, 1], [11.76, 0], [13.6, 0], [13.94, 1]],
    // zurückzucken mit beiden Füßen, beim Rösten wippt der linke, beim Genießen baumeln sie abwechselnd
    fr: [[0, -1.9, 0, 0], [0.26, -1.9, 0, 0], [0.4, -3, 1.4, -1.6], [0.54, ...FR], [LODERT - 0.02, ...FR], [LODERT + 0.14, -4.2, 2.2, -4], [LODERT + 0.34, ...FR], ...wipp(FR, 7.72, 2, 0.32, 1.2), ...wipp(FR, 13.14, 2, 0.36, 1.5)],
    fl: [[0, 1.9, 0, 0], [0.44, 1.9, 0, 0], [0.56, 3, 1.4, -1], [0.68, ...FL], [LODERT, ...FL], [LODERT + 0.17, 4.2, 1.8, -3], [LODERT + 0.38, ...FL], ...wipp(FL, 8.9, 4, 0.34, 1.3), ...wipp(FL, 12.96, 2, 0.36, 1.5)],
    krhin: [[0, -0.2, 0, -1], [13.86, -0.2, 0, -1], [STOCHERT[0], 0.15, 0, -1], [STOCHERT[1], 0.15, 0, -1], [14.84, -0.3, 0, -1]], klhin: [[0, 0.2, 0, -1]],
    dazu: { rh: REIB, lh: (t) => plus(REIB(t).map((v) => -v), KREIST(t)), kopf: KAU, taille: (t) => FROST(t).map((v, i) => v + ATMET(t)[i]) },
    feder: { rumpf: false, rh: [8, 0.8], lh: [6, 0.8], taille: [4, 0.7], kopf: [4, 0.7] },
    wichtig: { right_arm: (t) => ((t > 7.26 && t < 7.72) || (t > 8.2 && t < 8.66) || (t > 9 && t < 9.44) ? 2 : t > 6.9 && t < 10.36 ? 1.2 : t > 1.42 && t < 2.1 ? 1.9 : t < 1.3 || (t > 3.8 && t < 5.8) || (t > 12.2 && t < 14) ? 0.6 : t > 11.7 && t < 12.1 ? 1.4 : t > 14 && t < 14.6 ? 2 : 1), left_arm: (t) => (t > 11.8 && t < 12.85 ? 1.8 : 1) },
  }),
  props: [
    { on: "body", half: "lower", from: LAGER, parts: [...SITZ, ...GRUBE] },
    // Stichflamme, dann ruhiges Feuer
    { on: "body", half: "lower", from: LODERT, to: RUHIG, at: plus(F, [0, -0.8, 0]), scale: 1.45, parts: flammen }, { on: "body", half: "lower", from: RUHIG, at: plus(F, [0, -0.8, 0]), parts: flammen },
    { on: "right_arm", from: TASCHE, to: LODERT + 0.04, at: [-1, 10, -0.6], rot: [20, 0, 10], parts: [teil("#3d4048", [um(0, 0.6, 0, 2, 2.4, 1.2), um(0.2, 1.6, 0, 1.2, 1.2, 0.8)], { texture: { all: "stein" } })] },
    { ...HALT, from: STOCK, parts: rohr(LANG) },
    // erst weiß; die zweite Drehung zeigt die geröstete Seite
    { ...HALT, from: STOCK, to: BRAUN, parts: [marsh("mais", "#fffaf0")] },
    { ...HALT, from: BRAUN, to: ZIEHT, parts: [marsh({ all: "gold", back: "braun" }, "#e8b878")] },
    { on: "left_arm", from: ZIEHT, to: ISST + 0.03, at: FINGER, parts: [teil("#e8b878", [um(0, 0, 0, 2.3, 2.5, 2.3)], { texture: { all: "gold", front: "braun" } })] },
  ],
  particles: [
    { kind: "flame", from: BRENNT, half: "lower", at: plus(F, [0, -4, 0]), rate: 36, spread: 3.6 }, { kind: "smoke", from: BRENNT, half: "lower", at: plus(F, [0, -12, 0]), rate: 5, spread: 1.5 },
    { kind: "smoke", from: LAGER - 0.12, to: LAGER + 0.16, half: "lower", at: hier([0, 2.5, -4]), rate: 40, spread: 13 },
    { kind: "spark", from: 1.67, to: LODERT, half: "lower", at: hier([0.5, 7.5, -7]), rate: 40, spread: 2 },
    { kind: "smoke", from: PUSTE[0], to: PUSTE[1] + 0.2, on: "head", at: [0, -1.5, -7], rate: 9, spread: 1 }, { kind: "spark", from: STOCHERT[0] - 0.02, to: STOCHERT[1] + 0.14, half: "lower", at: hier([-0.4, 4, -12]), rate: 40, spread: 5 },
  ],
  sounds: [{ t: LAGER, sound: "pop" }, { t: SITZT, sound: "step" }, { t: 1.68, sound: "pop" }, { t: 2.03, sound: "pop" }, { t: LODERT - 0.04, sound: "whoosh" }, { t: STOCK, sound: "pop" }, { t: ISST, sound: "eat" }, { t: STOCHERT[0], sound: "pop" }],
};

export default [campfire];
