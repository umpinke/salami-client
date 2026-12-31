/**
 * Verbeugen: Der rechte Fuß gleitet zurück, beide Arme öffnen sich mit dem Einatmen; dann malt der rechte einen großen Bogen bis vor den Bauch, der
 * linke legt sich hinter den Rücken, das Gewicht sinkt nach hinten und das linke Bein steht lang vorn auf der Ferse. Erst danach faltet sich die Brust
 * aus der Taille, der Kopf zuletzt. Aufgerollt wird von unten nach oben, oben gehen die Hände noch einmal zum Publikum auf.
 */
import { biegung, dreh, glied, greife, mal, um, winkel } from "./gelenk.mjs";
import { figur } from "./werkzeug.mjs";

const rund = (v, n) => +v.toFixed(n) || 0;
const WEGE = { linear: (f) => f, sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3 };

/** Glatter Weg durch alle Haltungen, ohne in jeder stehen zu bleiben und ohne Überschwingen. `hart`: kommt mit Schwung an und steht. */
function fluss(keys) {
  const zeit = keys.map((k) => k.t), werte = keys.map((k) => [k.x ?? 0, k.z ?? 0, k.knie ?? 0, ...(k.rot ?? [0, 0, 0]), ...(k.r ?? [0, 0, 0]), ...(k.l ?? [0, 0, 0]), k.kr ?? k.knie ?? 0, k.kl ?? k.knie ?? 0]);
  const steigt = (i, j) => (werte[i + 1][j] - werte[i][j]) / (zeit[i + 1] - zeit[i]);
  const am = (i, j) => {
    if (i === 0 || i === keys.length - 1 || keys[i].hart) return 0;
    const a = steigt(i - 1, j), b = steigt(i, j);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  return (t) => {
    const i = Math.max(0, Math.min(keys.length - 2, zeit.findLastIndex((z) => z <= t))), h = zeit[i + 1] - zeit[i], f = Math.min(1, (t - zeit[i]) / h);
    return werte[i].map((a, j) => {
      const b = werte[i + 1][j], ma = am(i, j) * h, mb = keys[i + 1].hart ? 1.6 * (b - a) : am(i + 1, j) * h;
      return (2 * f ** 3 - 3 * f ** 2 + 1) * a + (f ** 3 - 2 * f ** 2 + f) * ma + (3 * f ** 2 - 2 * f ** 3) * b + (f ** 3 - f ** 2) * mb;
    });
  };
}

/**
 * Hüfte und Beine aus Haltungen { t, x, z, knie, kr, kl, rot, r, l, hart }: Hüfte über dem Boden verschoben und gedreht, Füße r/l = [x, z, angehoben] gegen
 * den Stand. Die Höhe der Hüfte folgt aus dem längeren Bein, das mit `knie` Grad gebeugt steht; kr/kl sagen, wie gebeugt die Beine aussehen sollen –
 * so nah daran, wie es der Fuß am Boden erlaubt, und ohne dass ein Knie schnappt. Alle Spuren teilen sich die Schlüsselbilder, darum rutscht kein Fuß.
 */
function gang(dauer, keys) {
  const weg = fluss(keys), bilder = [];
  const teile = [["right_leg", -1, 6, 12], ["left_leg", 1, 9, 13]];
  for (let n = 0; n <= Math.round(dauer * 100); n++) {
    const t = Math.min(dauer, n / 100), w = weg(t), ganz = winkel(w.slice(3, 6));
    const beine = teile.map(([teil, s, ab, soll]) => {
      const an = dreh(ganz, [s * 1.9, 0, 0]), dx = s * 1.9 + w[ab] - w[0] - an[0], dz = w[ab + 1] - w[1] - an[2];
      // Bein mit so viel Grad im Knie → Haltung und Höhe des Ansatzes über dem Boden (die schräge Sohle steht auf ihrer Kante)
      const mit = (grad) => {
        const lang = Math.sqrt(Math.max(1, (12 * Math.cos((grad * Math.PI) / 360)) ** 2 - dx * dx - dz * dz)), v = dreh(um(ganz), [dx, lang, dz]);
        const da = greife(teil, [v[0] + s * 1.9, v[1] + 12, v[2]], [s * 0.18, 0, -1]);
        const quer = mal(ganz, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r);
        return { ...da, hoch: lang + Math.max(0, 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]) - 0.06) };
      };
      return { mit, an: an[1], hub: w[ab + 2], soll: w[soll] };
    });
    const hoch = Math.min(...beine.map((b) => b.mit(w[2]).hoch + b.hub + b.an));
    // welche Kniewinkel den Fuß dort lassen, wo er hingehört (steht er, auf 0,12 Pixel; schwebt er, darf er dem Bein folgen)
    for (const b of beine) {
      const passt = [], offen = 0.12 + Math.min(1.2, b.hub);
      let nah = [0, Infinity];
      for (let grad = 0; grad <= 110; grad++) {
        const fern = Math.abs(b.mit(grad).hoch + b.hub + b.an - hoch);
        if (fern <= offen) passt.push(grad);
        if (fern < nah[1]) nah = [grad, fern];
      }
      b.eng = passt.length ? [passt[0], passt.at(-1)] : [nah[0], nah[0]];
      b.knie = b.soll;
    }
    bilder.push({ t, beine, bild: [w[0], 12 - hoch, w[1], ...w.slice(3, 6)] });
  }
  for (const b of [0, 1]) {
    const reihe = bilder.map((x) => x.beine[b]);
    for (let n = 0; n < 600; n++) for (let i = 1; i < reihe.length - 1; i++) reihe[i].knie = Math.max(reihe[i].eng[0], Math.min(reihe[i].eng[1], (20 * (reihe[i - 1].knie + reihe[i + 1].knie) + reihe[i].soll) / 41));
  }
  for (const { bild, beine } of bilder) for (const b of beine) {
    const da = b.mit(b.knie);
    bild.push(...da.rot.map((v) => v - 360 * Math.round(v / 360)), da.grad);
  }
  // so lange Stücke wie möglich, für alle Spuren gemeinsam
  const mass = [0.08, 0.05, 0.08, 0.5, 0.5, 0.4, 0.6, 1.5, 0.6, 1, 0.6, 1.5, 0.6, 1];
  const lege = (g) => {
    const da = [];
    for (let von = 0; von < bilder.length - 1; ) {
      let gut = [von + 1, "linear"];
      for (let bis = von + 2; bis < bilder.length && bis < gut[0] + 12; bis++) {
        const passt = Object.keys(WEGE).find((k) => {
          for (let i = von + 1; i < bis; i++) {
            const f = WEGE[k]((i - von) / (bis - von));
            if (bilder[i].bild.some((v, j) => Math.abs(bilder[von].bild[j] + (bilder[bis].bild[j] - bilder[von].bild[j]) * f - v) > g * mass[j])) return false;
          }
          return true;
        });
        if (passt) gut = [bis, passt];
      }
      da.push([von, gut[1]]);
      von = gut[0];
    }
    return [...da, [bilder.length - 1, "sine"]];
  };
  let g = 0.5, stuecke;
  while ((stuecke = lege(g)).length > 32) g *= 1.1;
  if (g > 1.6) console.warn(`  Beine nur auf ${g.toFixed(1)} genau`);
  const schreibe = (was) => ({ keys: stuecke.map(([i, curve]) => ({ t: rund(bilder[i].t, 2), ...was(bilder[i].bild), ...(curve === "sine" ? {} : { curve }) })) });
  const bein = (ab) => schreibe((b) => ({ rot: b.slice(ab, ab + 3).map((v) => rund(v, 1)), bend: rund(b[ab + 3], 1) }));
  return { body: schreibe((b) => ({ pos: b.slice(0, 3).map((v) => rund(v, 2)), rot: b.slice(3, 6).map((v) => rund(v, 1)) })), tracks: { right_leg: bein(6), left_leg: bein(10) } };
}

/** Arme offen, Hand am Bauch, unten, hoch, Arme zum Publikum. */
const OFFEN = 0.48, BAUCH = 0.94, UNTEN = 1.22, HOCH = 1.86, GRUSS = 2.4;
const HINTEN = [-2, 6.4, 0];
const stand = gang(3.15, [
  { t: 0 }, { t: 0.18, x: 0.9, knie: 10, kr: 22, rot: [0, 0, 1], r: [0.2, 0.8, 0.5] }, { t: 0.34, x: 0.8, z: 0.5, knie: 8, kr: 34, rot: [-1, 3, 1], r: [-1, 4.4, 0.8] },
  { t: 0.5, x: 0.4, z: 1.6, knie: 4, kr: 24, rot: [-3, 5, 0], r: HINTEN }, { t: 0.72, x: 0.3, z: 2.7, kr: 4, rot: [-2, 2, 0], r: HINTEN }, { t: BAUCH, x: 0.3, z: 3.1, kr: 4, rot: [3, -2, 0], r: HINTEN },
  { t: UNTEN, x: 0.3, z: 3.6, kr: 8, rot: [15, -4, 0], r: HINTEN }, { t: 1.5, x: 0.3, z: 3.75, kr: 16, kl: 6, rot: [18, -4, 0], r: HINTEN }, { t: HOCH, x: 0.3, z: 3.6, kr: 8, rot: [16, -3, 0], r: HINTEN },
  { t: 2.12, x: 0.3, z: 3, kr: 6, rot: [1, 0, 0], r: HINTEN }, { t: 2.36, x: 0.4, z: 1.9, knie: 4, kr: 18, rot: [-3, 2, 0], r: HINTEN }, { t: 2.52, x: 0.8, z: 1, knie: 8, kr: 30, rot: [-3, 2, 1], r: HINTEN },
  { t: 2.68, x: 0.9, z: 0.5, knie: 10, kr: 34, rot: [-1, 1, 1], r: [-0.8, 3.2, 0.8] }, { t: 2.86, x: 0.5, z: 0.2, knie: 12, rot: [0.5, 0, 0.5] }, { t: 3.15 },
]);
const RECHTS = [-6.8, 10.8, -0.8], LINKS = [6.8, 10.8, -0.8], AMBAUCH = [-1.2, 5.7, -5.5], RUECKEN = [1.3, 7.9, 4.5];
const bewegung = figur({
  dauer: 3.15,
  taille: [[0, 0, 0, 0], [0.16, 5, 0, 0], [OFFEN, -10, 12, 3], [0.72, -9, 4, 0], [BAUCH, 10, -8, 0], [UNTEN, 38, -4, 0], [1.5, 47, -3, 0], [HOCH, 43, -3, 0], [2.18, 10, 0, 0], [GRUSS, -11, 0, 2], [2.62, -7, 0, 1], [2.86, 5, 0, 0], [3.15, 0, 0, 0]],
  rh: [[0, ...RECHTS], [0.16, -6, 9.6, -4], [OFFEN, -12.4, 0, -4], [0.64, -10, 0.4, -5.8], [0.8, -3.6, 3.8, -7.8], [BAUCH, ...AMBAUCH], [HOCH + 0.06, ...AMBAUCH], [2.16, -5.6, 6, -7.4], [GRUSS, -11.6, 5.4, -5], [2.6, -11.2, 6, -4.6], [2.95, ...RECHTS]],
  rhin: [[0, -0.3, 0.2, 1], [OFFEN, -0.5, 1, 0.3], [0.78, -1, 0.5, 0], [BAUCH, -1, -0.2, -0.5], [HOCH, -1, -0.2, -0.5], [GRUSS, -0.5, 1, 0.4], [2.95, -0.3, 0.2, 1]],
  lh: [[0, ...LINKS], [0.18, 6.4, 10, -3], [OFFEN + 0.04, 11, 6, -4], [0.76, 9.6, 7, 3], [BAUCH + 0.04, ...RUECKEN], [HOCH + 0.08, ...RUECKEN], [2.06, 5.6, 7.2, 6], [2.22, 10.2, 6.8, 2.4], [GRUSS + 0.06, 11.4, 5.6, -4.6], [2.66, 11.2, 5.8, -4.6], [3, ...LINKS]],
  lhin: [[0, 0.3, 0.2, 1], [OFFEN, 0.5, 1, 0.3], [0.72, 1, 0.3, 0.5], [BAUCH, 1, -0.2, 0.5], [HOCH, 1, -0.2, 0.5], [2.2, 1, 0.3, 0.5], [GRUSS, 0.5, 1, 0.4], [3, 0.3, 0.2, 1]],
  kopf: [[0, 0, 0, 0], [0.18, 5, 0, 0], [OFFEN, -6, -10, 5], [0.72, -4, 4, 0], [BAUCH + 0.04, 2, 6, 0], [UNTEN + 0.08, 8, 3, 0], [1.56, 16, 2, 0], [HOCH + 0.08, 10, 2, 0], [2.2, 12, 0, 0], [GRUSS + 0.04, -4, 0, 7], [2.66, -3, 0, 6], [2.9, 4, 0, 0], [3.15, 0, 0, 0]],
  feder: { taille: [4.5, 0.75], rh: [6, 0.82], lh: [6, 0.85], kopf: [4.5, 0.7] },
});
const bow = {
  id: "bow", names: { en_us: "Take a bow", de_de: "Verbeugen" }, duration: 3.15, icon: 1.06,
  waist: bewegung.waist, body: stand.body, tracks: { ...bewegung.tracks, ...stand.tracks },
  sounds: [{ t: 0.48, sound: "step" }, { t: 0.74, sound: "whoosh" }, { t: 2.84, sound: "step" }],
};
export default [bow];
