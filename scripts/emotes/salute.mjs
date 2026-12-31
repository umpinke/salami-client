/**
 * Salutieren: Das rechte Bein schwingt gestreckt zur Seite und knallt an den linken Hacken – der Stoß läuft nach oben durch Taille und Kinn –, dann erst
 * schießt der Arm außen herum an die Schläfe: Ellbogen auf Schulterhöhe zur Seite, linke Hand an der Hosennaht. Die Brust hebt sich mit einem tiefen
 * Atemzug, die Hand schneidet ebenso zackig weg, zuletzt fällt die Spannung ab.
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
        return { ...da, hoch: lang + Math.max(0, 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]) - 0.1) };
      };
      return { mit, an: an[1], hub: w[ab + 2], soll: w[soll] };
    });
    const hoch = Math.min(...beine.map((b) => b.mit(w[2]).hoch + b.hub + b.an));
    // welche Kniewinkel den Fuß dort lassen, wo er hingehört (steht er, auf 0,12 Pixel; schwebt er, darf er dem Bein folgen)
    for (const b of beine) {
      const passt = [], offen = 0.12 + Math.min(1.5, b.hub);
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

/** Hacken zusammen, Hand an der Schläfe, Hand schneidet weg. */
const KNALL = 0.44, HAND = 0.66, WEG = 1.62;
const stand = gang(2.55, [
  { t: 0 }, { t: 0.15, x: 0.9, knie: 8, kr: 0, rot: [0, 0, 1.5], r: [-1.8, 0.2, 0.3] }, { t: 0.3, x: 1.3, rot: [-0.5, 0, 4], r: [-6, 0.3, 2.3] },
  { t: KNALL, rot: [-1, 0, 0], hart: true }, { t: 0.66, rot: [-1.5, 0, 0] }, { t: WEG, rot: [-1.5, 0, 0] }, { t: 1.8, rot: [0, 0, 0] }, { t: 1.95, rot: [-1, 0, 0] },
  { t: 2.14, rot: [-1, 0, 0] }, { t: 2.55 },
]);
const HAENGT = [-6.8, 10.8, -0.8], NAHT = [6.6, 11, 0], SCHLAEFE = [-6.8, -2.7, -2.4];
const bewegung = figur({
  dauer: 2.55,
  taille: [[0, 0, 0, 0], [0.26, 2, 3, 4, "in"], [KNALL, -3, 0, 0, "out"], [0.51, 3, 0, 0], [0.68, -6, 3, 0], [0.92, -3, 3, 0], [1.34, -11, 3, 0], [WEG, -6, 3, 0], [1.86, 4, 0, 0], [2.02, -4, 0, 0], [2.16, -4, 0, 0], [2.36, 2, 0, 0], [2.55, 0, 0, 0]],
  rh: [[0, ...HAENGT], [0.26, -7, 10.2, 1], [0.4, -8.4, 9.8, -0.6, "in"], [0.52, -13.4, 1.6, -1.6, "out"], [HAND, ...SCHLAEFE], [WEG - 0.06, ...SCHLAEFE], [WEG + 0.07, -10.4, -3.4, -5.2, "in"], [WEG + 0.15, -13, 4, -3.4, "out"], [WEG + 0.27, -7, 11, 0.2], [2.1, -6.8, 11, 0], [2.5, ...HAENGT]],
  rhin: [[0, -0.3, 0.2, 1], [0.3, -0.6, 0.2, 1], [0.5, -1, 0.3, 0.6], [HAND, -1, 0.3, 0.1], [WEG, -1, 0.3, 0.1], [WEG + 0.12, -0.8, 0.5, 0.6], [WEG + 0.22, -0.4, 0.2, 1]],
  lh: [[0, 6.8, 10.8, -0.8], [0.26, 7.8, 9.8, -1.8, "in"], [KNALL + 0.02, ...NAHT], [2.1, ...NAHT], [2.5, 6.8, 10.8, -0.8]],
  lhin: [[0, 0.3, 0.2, 1]],
  kopf: [[0, 0, 0, 0], [0.24, 1, 0, 2], [KNALL, 0, 0, 0], [0.52, 4, 0, 0], [0.7, 1, -3, 0], [0.92, 1, -3, 0], [1.34, 5, -3, 0], [WEG, 2, -3, 0], [WEG + 0.26, 4, 0, 0], [2.04, -1, 0, 0], [2.16, -1, 0, 0], [2.34, 3, 0, 0], [2.55, 0, 0, 0]],
  feder: { taille: [8, 0.7], rh: [11, 0.7], lh: [8, 0.7], kopf: [7, 0.65] },
});
const salute = {
  id: "salute", names: { en_us: "Salute", de_de: "Salutieren" }, duration: 2.55, icon: 1.1,
  waist: bewegung.waist, body: stand.body, tracks: { ...bewegung.tracks, ...stand.tracks },
  sounds: [{ t: KNALL, sound: "step" }, { t: HAND, sound: "snowball" }, { t: 1.72, sound: "whoosh" }],
};
export default [salute];
