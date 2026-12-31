/**
 * Liegestütze: in die Hocke, Hände auf den Boden, Füße nach hinten. Zwei saubere, einer mit Klatschen – beim letzten zittern die Arme, der Rücken
 * hängt durch, der Schweiß läuft, er kommt gerade noch hoch. Füße wieder heran, Hände auf die Knie, verschnaufen, aufstehen.
 *
 * Alles steht auf festen Punkten im Raum: Zehen und Hände bleiben, wo sie sind, Ellbogen und Knie ergeben sich daraus. Die Hände stehen neben
 * der unteren Brust: So bleiben die Unterarme senkrecht, die Ellbogen gehen nach hinten und nie über den Rücken.
 */
import { biegung, dann, dreh, ENDE, glied, greife, lage, mal, punkt, taille, um, winkel } from "./gelenk.mjs";
import { teil, um as wuerfel } from "./werkzeug.mjs";

const DAUER = 8.9, RAD = Math.PI / 180, BODEN = 24;

// ------------------------------------------------------------------ Schlüsselbilder lesen

/** Wege des Emote-Formats. */
const KURVE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3 };
/** Wert einer Schlüsselliste [[t, …werte, kurve?]] zur Zeit t. */
function lies(liste, t) {
  const zahlen = (k) => k.slice(1).filter((v) => typeof v === "number");
  const n = liste.findIndex((k) => k[0] > t);
  if (n < 0) return zahlen(liste.at(-1));
  if (n === 0) return zahlen(liste[0]);
  const a = liste[n - 1], b = zahlen(liste[n]), f = KURVE[typeof a.at(-1) === "string" ? a.at(-1) : "sine"]((t - a[0]) / (liste[n][0] - a[0]));
  return zahlen(a).map((v, i) => v + (b[i] - v) * f);
}

// ------------------------------------------------------------------ Bewegung

/** Zehen hinten, Hände vorn; oben und unten im Stütz (Neigung in Grad, 90 = flach). */
const ZEHEN = 12, HAND_Z = -6, HAND_X = 6.8, OBEN = 67.6, UNTEN = 80.5;
const LANDE = 0.92, LOS = 6.62, HUB = 0.05;

/** Neigung des ganzen Körpers, solange er im Stütz ist. */
const STUETZ = [
  [LANDE, 70], [1.0, 73], [1.2, OBEN],
  [1.54, UNTEN], [1.88, OBEN], [2.0, OBEN],
  [2.34, UNTEN], [2.68, OBEN],
  [3.0, UNTEN + 1.5, "in"], [3.14, OBEN, "out"], [3.3, 56, "in"], [3.46, OBEN, "out"], [3.62, 75], [3.92, OBEN], [4.1, OBEN],
  [4.68, UNTEN + 0.5], [4.88, UNTEN + 0.5], [5.32, 75.5], [5.64, 78], [6.04, 73.5], [6.38, 69.2], [LOS, 69],
];
/** Brust gegen Hüfte: beim letzten drückt sich erst die Brust hoch, die Hüfte hängt. */
const TAILLE = [
  [0, 0], [0.16, -5], [0.52, 52], [0.76, 36], [LANDE, 0], [3.0, 0], [3.3, 6], [3.62, -6], [3.92, 0], [5.14, -12],
  [5.62, -12], [6.04, -9], [6.36, 2], [LOS, 0], [6.79, 34], [7.1, 50], [7.5, 36], [7.72, 42], [8, 31], [8.38, 35], [8.74, -4], [DAUER, 0],
];
/** Das Zittern im letzten: schnelle kleine Ausschläge der Brust, abwechselnd zu beiden Seiten und immer stärker. */
const VON = 5.06, TAKT = 0.11, ZITTRIG = [0, -0.3, 0.38, -0.5, 0.62, -0.74, 0.87, -1, 0.9, -0.5, 0].map((w, i) => [VON + TAKT * i, 4 * w, -6 * w, 4 * w]), BIS = ZITTRIG.at(-1)[0];
const WAIST = [...TAILLE.filter(([t]) => t < VON - 0.01 || t > BIS + 0.05).map(([t, x]) => [t, x, 0, 0]), ...ZITTRIG.map(([t, y, z, x]) => [t, lies(TAILLE, t)[0] + x, y, z])]
  .sort((a, b) => a[0] - b[0]).map(([t, ...rot]) => ({ t: +t.toFixed(3), rot: rot.map((v) => +v.toFixed(1) || 0) }));
/** Hüfte außerhalb des Stützes: Höhe über den Sohlen, z, Neigung. */
const HUEFTE_VOR = [[0, 12, 0, 0], [0.16, 11.8, 0.4, -2], [0.5, 6, 3.4, 40], [0.6, 6.4, 2.6, 46], [0.76, 9, 2, 62]];
const HUEFTE_NACH = [[6.79, 9, 2, 62], [6.96, 6.4, 2.6, 46], [7.1, 6, 3.4, 40], [7.5, 9.6, 3.2, 22], [7.72, 9.2, 3.4, 24], [7.96, 9.8, 3, 21], [8.18, 9.4, 3.2, 23], [8.38, 9.8, 3, 21], [8.74, 11.8, 0, -2], [DAUER, 12, 0, 0]];
/** Mitte der Sohle auf dem Weg nach hinten und zurück: z und Höhe. */
const SOHLE = [[0.6, 0, 0], [0.76, 6.5, 3], [0.85, 11, 2.6], [LANDE, 0, 0]], SOHLE_ZURUECK = [[LOS, 0, 0], [6.7, 11, 2.6], [6.79, 6.5, 3], [6.96, 0, 0]];
/** Kopf (nach dem ersten kurz zum Zuschauer); er kommt immer etwas nach dem Rumpf an. */
const KOPF = [
  [0, 0, 0, 0], [0.18, 6, 0, 0], [0.54, -50, 0, 0], [1.02, -38, 0, 0], [1.24, -52, 0, 0], [1.6, -58, 0, 0], [1.88, -66, 16, 5], [2.02, -65, 16, 5], [2.36, -57, 0, 0], [2.7, -52, 0, 0],
  [3.04, -60, 0, 0], [3.3, -40, 0, 0], [3.54, -58, 0, 0], [3.94, -50, 0, 0], [4.7, -36, 0, 0], [4.96, -30, 0, 0], [5.2, -50, 0, 6], [5.42, -53, 0, -7], [5.64, -46, 0, 8], [5.86, -54, 0, -10], [6.06, -50, 0, 5], [6.38, -36, 0, 0], [LOS, -26, 0, 0],
  [7.12, -36, 0, 0], [7.54, -8, 0, 0], [7.76, 0, 0, 0], [8, -22, 0, 0], [8.22, -12, 0, 0], [8.42, -38, 0, 0], [8.76, 2, 0, 0], [DAUER, 0, 0, 0],
];
/** Hände am Körper (Raum der Brust, rechts), dahinter wohin der Ellbogen zeigt – und wie weit sie stattdessen am Boden stehen. */
const HAENGT = [-6.4, 10.8, -0.6, -0.3, 0.2, 1], HOLT = [-7, 9.8, 2.4, -0.3, 0.2, 1], GREIFT = [-7, 5, -6, -0.6, 0.8, 0.4], KLATSCHT = [-2.8, 5.4, -6.6, -1, 0.6, 0.4], LAEUFT = [-8, 5.5, -7, -1, 0.3, 0.6];
const HAND = [[0, ...HAENGT], [0.16, ...HOLT], [0.4, ...GREIFT], [3.12, ...GREIFT], [3.26, ...KLATSCHT], [3.32, ...KLATSCHT], [3.46, ...GREIFT], [7.1, ...GREIFT], [7.32, ...LAEUFT], [8.38, ...LAEUFT], [8.72, ...HAENGT], [DAUER, ...HAENGT]];
const AMBODEN = [[0.28, 0], [0.5, 1], [3.12, 1], [3.24, 0], [3.33, 0], [3.46, 1], [7.1, 1], [7.34, 0]], AMKNIE = [[7.26, 0], [7.52, 1], [8.38, 1], [8.66, 0]];
/** Ellbogen im Stütz, im Raum: nach hinten, etwas nach außen. */
const STUETZT = [-0.28, -0.1, 1];

/** Hüfte im Stütz: gerade Linie von den Zehen aus. */
function imStuetz(w) {
  const s = Math.sin(w * RAD), c = Math.cos(w * RAD);
  return [12 * c + 2 * s, ZEHEN - 12 * s + 2 * c, w];
}
const VOR = [...HUEFTE_VOR, [LANDE, ...imStuetz(STUETZ[0][1])]], NACH = [[LOS, ...imStuetz(STUETZ.at(-1)[1])], ...HUEFTE_NACH];
const huefte = (t) => (t < LANDE ? lies(VOR, t) : t <= LOS ? imStuetz(lies(STUETZ, t)[0]) : lies(NACH, t));
/** Sohle im geraden Stütz: 12 Pixel unter der Hüfte. */
const sohle = (w) => { const [h, z] = imStuetz(w), v = dreh(winkel([w, 0, 0]), [0, 12, 0]); return [z + v[2], h - v[1]]; };
SOHLE[3] = [LANDE, ...sohle(STUETZ[0][1])]; SOHLE_ZURUECK[0] = [LOS, ...sohle(STUETZ.at(-1)[1])];
/**
 * Bein: im Stütz gestreckt, sonst zur Sohle gebeugt. `auf`: so viel höher muss die Figur, damit bei schrägem Unterschenkel keine Ecke im
 * Boden steckt – beim Stehen (`hoch` 0–1) hebt das die Sohle, im Flug nicht.
 */
function bein(teil, s, t, [h, z, w], hoch = 0) {
  if (t >= LANDE && t <= LOS) return { rot: [0, 0, s * -1.5], grad: 0, auf: 0 };
  const [fz, fh] = t < LANDE ? lies(SOHLE, t) : lies(SOHLE_ZURUECK, t), r = winkel([w, 0, 0]);
  let auf = 0, da;
  for (let n = 0; n < (hoch ? 5 : 1); n++) {
    const v = dreh(um(r), [s * 2.2, h - fh - auf * hoch, fz - z]);
    da = greife(teil, [v[0], v[1] + 12, v[2]], [s * 0.35, 0, -1]);
    const quer = mal(r, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r);
    auf = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
  }
  return { ...da, auf };
}
/** Wie weit die Figur auf den Sohlen steht. */
const STEHT = [[0.58, 1], [0.74, 0], [6.82, 0], [6.96, 1]];
/** Bein zur Figur, wie sie gerade ist. */
const beinJetzt = (teil, s, t) => bein(teil, s, t, spurwert(RUMPF, "w", t), lies(STEHT, t)[0]);

const nah = (vor, rot) => {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return fern(a) <= fern(b) ? a : b;
};
/** Ecken am Ende des Glieds (Hand oder Sohle). */
const ecken = (teil) => (teil.endsWith("leg") ? [-2, 2] : teil === "right_arm" ? [-3, 1] : [-1, 3]).flatMap((x) => [-2, 2].map((z) => [x, teil.endsWith("leg") ? 12 : 10, z]));

/** Arm, dessen Hand mitten über (x, z) steht und dessen tiefste Ecke `hub` über dem Boden ist. `raum`: Lage der Brust. */
function stelle(teil, raum, anker, [x, z, hub], hin) {
  const zu = um(raum.r), ende = [anker[0], ENDE[teil], 0];
  let ziel = [x, BODEN - hub - 1, z], da;
  for (let n = 0; n < 24; n++) {
    da = greife(teil, dreh(zu, ziel.map((v, i) => v - raum.p[i])), hin);
    const r = mal(raum.r, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r), weg = (e) => dreh(r, e.map((v, i) => v - ende[i]));
    const a = weg(anker), tief = Math.max(...ecken(teil).map((e) => weg(e)[1])), neu = [x - a[0], BODEN - hub - tief, z - a[2]];
    ziel = ziel.map((v, i) => v + (neu[i] - v) * 0.7);
  }
  return ziel;
}

// ------------------------------------------------------------------ Höchstens 32 Schlüsselbilder durch eine Bewegung

const HERTZ = 50, ZEITEN = Array.from({ length: Math.round(DAUER * HERTZ) + 1 }, (_, i) => i / HERTZ);
/**
 * Legt höchstens 32 Schlüsselbilder durch die Haltungen `werte`. Gemessen wird an Punkten (`orte(haltung)`, in Pixeln): `frei[i]` sagt, wie viel mal
 * gröber es zur Zeit i sein darf. Erst sucht es die beste Aufteilung (oder nimmt `alt`), dann schiebt es die Haltungen selbst zurecht, bis der größte Fehler klein ist.
 */
function lege(name, werte, orte, frei, alt) {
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
  const keys = alt ?? aufteilen();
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
/** Schlüsselbilder eines Arms oder Beins aus [x, y, z, Beugung]. */
function gliedspur(teil, werte, frei, alt) {
  const an = [...ecken(teil).slice(0, 3), [0, 4, 0]];
  return lege(teil, werte, (w) => { const { haupt } = glied(teil, w, biegung(teil, Math.max(0, w[3]))); return an.map((p) => punkt(haupt, p)); }, frei, alt);
}
const fertig = (keys) => ({ keys: keys.map(alsBild).map(({ w, t, ...weiter }) => ({ t, rot: w.slice(0, 3).map((v) => +v.toFixed(1) || 0), ...(w[3] >= 0.5 ? { bend: +w[3].toFixed(1) } : {}), ...weiter })) });

// ------------------------------------------------------------------ Erst die Hüfte, dann die Glieder genau dazu

/** Lage der ganzen Figur: Hüfte `h` über dem Boden, `z`, Neigung `w`. */
const figurLage = ([h, z, w]) => { const r = winkel([w, 0, 0]), p = dreh(r, [0, -12, 0]); return lage(r, [p[0], p[1] + 24 - h, p[2] + z]); };
const hueften = ZEITEN.map((t) => { const [h, z, w] = huefte(t); return [h + bein("right_leg", -1, t, [h, z, w]).auf * lies(STEHT, t)[0], z, w]; });
const legeFigur = (soll) => lege("Figur", soll, (w) => { const l = figurLage(w); return [punkt(l, [0, 2, 0]), punkt(l, [0, 24, -2])]; }, ZEITEN.map((t) => (t >= LANDE && t <= LOS ? 1 : 3))).map(alsBild);
let RUMPF = legeFigur(hueften);
/** Wert einer fertigen Spur. */
function spurwert(keys, was, t) {
  const n = keys.findIndex((k) => k.t > t);
  if (n < 0) return keys.at(-1)[was];
  const a = keys[n - 1], f = KURVE[a.curve ?? "sine"]((t - a.t) / (keys[n].t - a.t));
  return a[was].map((v, i) => v + (keys[n][was][i] - v) * f);
}
/** Die Figur, wie das Spiel sie aus den Schlüsselbildern zeigt: Lage der Hüfte und der Brust. */
function lagen(t) {
  const ganz = figurLage(spurwert(RUMPF, "w", t));
  return { ganz, brust: dann(ganz, taille(spurwert(WAIST, "rot", t)).haupt) };
}

const beine = {}, arme = {};
/** Haltung des Arms zur Figur, wie sie gerade ist. */
function arm(teil, s, t) {
  const { ganz, brust } = lagen(t), [fest] = lies(AMBODEN, t), zu = um(brust.r);
  const [x, y, z, hx, hy, hz] = lies(HAND, t), frei = [-s * x, y, z];
  const stuetzt = dreh(zu, [-s * STUETZT[0], STUETZT[1], STUETZT[2]]), hin = [-s * hx, hy, hz].map((v, j) => v + (stuetzt[j] - v) * fest);
  let ziel = frei;
  if (fest > 0) {
    const innen = dreh(zu, stelle(teil, brust, [s, 10, 0], [s * HAND_X, HAND_Z, HUB], hin).map((v, j) => v - brust.p[j]));
    ziel = frei.map((v, j) => v + (innen[j] - v) * fest);
  }
  const [knie] = lies(AMKNIE, t);
  if (knie > 0) {
    // auf dem Oberschenkel, knapp über dem Knie
    const b = beinJetzt(s < 0 ? "right_leg" : "left_leg", s, t), bogen = 4 * knie * (1 - knie), auf = punkt(dann(ganz, glied(s < 0 ? "right_leg" : "left_leg", b.rot, biegung("right_leg", b.grad)).haupt), [0, 6, 0]);
    const innen = dreh(zu, [auf[0] + s * (1.2 + bogen), auf[1] - 4.2 - bogen, auf[2] - 1.6 - bogen].map((v, j) => v - brust.p[j]));
    ziel = ziel.map((v, j) => v + (innen[j] - v) * knie);
  }
  return greife(teil, ziel, hin);
}
function legeArme() {
  for (const [teil, s] of [["right_arm", -1], ["left_arm", 1]]) {
    let vor = [0, 0, 0];
    arme[teil] = gliedspur(teil, ZEITEN.map((t) => { const da = arm(teil, s, t); return [...(vor = nah(vor, da.rot)), da.grad]; }),
      ZEITEN.map((t) => (lies(AMBODEN, t)[0] > 0.98 || (t > 3.25 && t < 3.33) ? 1 : t > 7.5 && t < 8.4 ? 2 : 4)), arme[teil]);
  }
}
/**
 * Die Arme können mit 32 Bildern nicht jede Höhe der Schultern genau mitmachen. Also gibt auch der Rumpf nach: Hüfte und Neigung so, dass Hände
 * und Zehen zusammen möglichst wenig rutschen.
 */
function gibNach() {
  const spuren = Object.fromEntries(Object.entries(arme).map(([teil, keys]) => [teil, keys.map(alsBild)]));
  return ZEITEN.map((t, i) => {
    if (t < LANDE + 0.04 || t > LOS - 0.04 || (t > 3.08 && t < 3.5)) return hueften[i];
    const brust = taille(spurwert(WAIST, "rot", t)).haupt;
    const haende = Object.entries(spuren).map(([teil, keys]) => { const w = spurwert(keys, "w", t), { haupt } = glied(teil, w, biegung(teil, Math.max(0, w[3]))), l = dann(brust, haupt); return ecken(teil).map((e) => punkt(l, e)); });
    const schlecht = (w) => {
      const l = figurLage(w), zeh = punkt(l, [0, 24, -2]);
      let d = 1.5 * ((zeh[1] - BODEN) ** 2 + (zeh[2] - ZEHEN) ** 2);
      for (const e of haende) { const o = e.map((p) => punkt(l, p)); d += (Math.max(...o.map((p) => p[1])) - BODEN + HUB) ** 2 + (o.reduce((a, p) => a + p[2] / 4, 0) - HAND_Z) ** 2; }
      return d;
    };
    const w = [...hueften[i]];
    let jetzt = schlecht(w);
    for (let schritt = 0.4; schritt > 0.01; schritt *= 0.75) for (const [j, k] of [[0, 1], [1, 1], [2, 3]]) for (const v of [schritt * k, -schritt * k]) {
      w[j] += v;
      const neu = schlecht(w);
      if (neu < jetzt) jetzt = neu; else w[j] -= v;
    }
    return w;
  });
}
legeArme();
RUMPF = legeFigur(gibNach());
legeArme();
for (const [teil, s] of [["right_leg", -1], ["left_leg", 1]]) {
  let vor = [0, 0, 0];
  beine[teil] = gliedspur(teil, ZEITEN.map((t) => { const b = beinJetzt(teil, s, t); return [...(vor = nah(vor, b.rot)), b.grad]; }), ZEITEN.map((t) => (lies(STEHT, t)[0] || (t >= LANDE && t <= LOS) ? 1 : 3)));
}
const tracks = { head: { keys: KOPF.map(([t, ...rot]) => ({ t, rot })) }, ...Object.fromEntries(Object.entries({ ...beine, ...arme }).map(([teil, keys]) => [teil, fertig(keys)])) };
const body = { keys: RUMPF.map(({ t, w: [h, z, w], ...weiter }) => ({ t, pos: [0, +(12 - h).toFixed(2) || 0, +z.toFixed(2) || 0], rot: [+w.toFixed(1) || 0, 0, 0], ...weiter })) };

/** Schweißtropfen an der Schläfe: oben spitz, unten rund, mit Glanz. */
const TROPFEN = [
  teil("#4aa3e8", [wuerfel(0, 0.5, 0, 1.6, 1.6, 1.6), wuerfel(0, -0.7, 0, 1, 0.9, 1), wuerfel(0, -1.5, 0, 0.5, 0.8, 0.5)]),
  teil("#8fd0ff", [wuerfel(0.1, 0.3, -0.1, 1.6, 1, 1.6)]), teil("#f2fbff", [wuerfel(-0.35, 0.05, -0.2, 0.4, 0.5, 1.5)]),
];
const tropfen = (from, to, y, scale, s = 1) => ({ on: "head", from, to, at: [s * 4.3, y, -4.1], scale, parts: TROPFEN });

const pushups = {
  id: "pushups", names: { en_us: "Push-ups", de_de: "Liegestütz" }, duration: DAUER, icon: 1.95, reward: "salami_pushups",
  tracks, waist: { keys: WAIST }, body,
  props: [
    tropfen(4.98, 5.4, -5.6, 0.9), tropfen(5.4, 5.8, -4.4, 1.15), tropfen(5.8, 6.12, -3, 1.3),
    tropfen(7.5, 7.8, -5.4, 1), tropfen(7.8, 8.06, -4, 1.2), tropfen(8.06, 8.3, -2.6, 1.3),
  ],
  particles: [
    { kind: "smoke", on: "head", at: [0, -1, -7], from: 7.5, to: 7.64, rate: 28, spread: 0.8 }, { kind: "smoke", on: "head", at: [0, -1, -7], from: 7.86, to: 8, rate: 28, spread: 0.8 },
  ],
  sounds: [{ t: 0.5, sound: "step" }, { t: LANDE, sound: "step" }, { t: 3.04, sound: "whoosh" }, { t: 3.28, sound: "pop" }, { t: 3.46, sound: "step" }, { t: 6.96, sound: "step" }],
};

export default [pushups];
