/**
 * Tanzen: eigene Folge aus vier Figuren auf acht Schläge – Hüftschwung mit Hand am Hinterkopf (rechts, links), Händerolle in
 * die Hocke mit „Bogenschütze“, Knie gegen Ellbogen (rechts, links), Drehung auf dem linken Bein mit breiter Landung.
 * Beide Füße stehen fast die ganze Zeit fest; nur die Knie, ein Ausfallschritt, die Drehung und die Landung versetzen sie.
 */
import { biegung, dreh, glied, greife, mal, punkt, um, winkel } from "./gelenk.mjs";
import { figur } from "./werkzeug.mjs";

const TAKT = 5, B = TAKT / 8, RAD = Math.PI / 180;
/** Zeiten stehen in Schlägen (0–8). */
const s = (liste) => liste.map(([b, ...rest]) => [((b + 8) % 8) * B, ...rest]).sort((a, b) => a[0] - b[0]);
const weich = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : (1 - Math.cos(Math.PI * f)) / 2);

const WEGE = { sine: weich, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, hold: (f) => (f < 1 ? 0 : 1) };

/** Drehung um die Hochachse über dem linken Standfuß: eine ganze Runde. */
const RUNDE = [6.15, 7], STAND = [1.4, 0];
const drehung = (b) => 360 * weich((b - RUNDE[0]) / (RUNDE[1] - RUNDE[0]));
const herum = (x, z, w) => {
  const [dx, dz] = [x - STAND[0], z - STAND[1]];
  return [STAND[0] + dx * Math.cos(w * RAD) + dz * Math.sin(w * RAD), STAND[1] - dx * Math.sin(w * RAD) + dz * Math.cos(w * RAD)];
};

// ------------------------------------------------------------------ Beine

/** Füße [Schlag, x, z, angehoben] ohne die Drehung. */
const FUSS_R = [[0.55, -4, 0, 0], [1, -3.4, -0.6, 1.5], [1.5, -4, 0, 0], [2.35, -4, 0, 0], [2.6, -4.8, 0, 1], [2.85, -5.4, 0, 0], [3.45, -5.4, 0, 0], [3.95, -2, -5.4, 7.3], [4.1, -2, -5.4, 7.3], [4.55, -4, 0, 0], [5.95, -4, 0, 0], [6.35, -2.8, -3.4, 3.8], [6.75, -2.8, -3.4, 3.8], [7.05, -4, 0, 0]];
const FUSS_L = [[0, 3.4, -0.6, 1.5], [0.5, 4, 0, 0], [4.45, 4, 0, 0], [4.95, 2, -5.4, 7.3], [5.1, 2, -5.4, 7.3], [5.55, 1.4, 0, 0], [6.8, 1.4, 0, 0], [6.93, 4.6, 0.4, 1.4], [7.07, 7.6, 0.8, 0], [7.55, 7.6, 0.8, 0]];
/** Liest eine Liste [[Zeit, …Werte, "linear"?]], die im Kreis läuft (`takt` in derselben Einheit wie die Zeiten). */
export const kreis = (liste, b, takt = 8) => {
  let i = liste.findIndex((k) => k[0] > b);
  if (i < 0) i = liste.length;
  const a = liste[(i - 1 + liste.length) % liste.length], z = liste[i % liste.length];
  const ta = i === 0 ? a[0] - takt : a[0], tz = i === liste.length ? z[0] + takt : z[0], f = (a.at(-1) === "linear" ? WEGE.linear : weich)((b - ta) / (tz - ta));
  return a.slice(1).filter((v) => v !== "linear").map((v, j) => v + (z[j + 1] - v) * f);
};
const fuss = (liste, b) => { const [x, z, auf] = kreis(liste, b); return [...herum(x, z, drehung(b)), auf]; };
const dicht = (mache) => Array.from({ length: 192 }, (_, n) => [(n / 24) * B, ...mache(n / 24), "linear"]);

/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen. */
const nahAn = (vor, rot) => (!vor ? rot : [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)))
  .sort((p, q) => Math.hypot(...p.map((w, i) => w - vor[i])) - Math.hypot(...q.map((w, i) => w - vor[i])))[0]);

/** Liest eine fertige Schleife: `wert` macht aus einem Schlüsselbild die Zahlen. */
export const leser = ({ keys, cycle }, wert) => (t) => {
  let n = keys.findIndex((k) => k.t > t);
  if (n < 0) n = keys.length;
  const a = keys[(n - 1 + keys.length) % keys.length], z = keys[n % keys.length], von = n ? a.t : a.t - cycle, bis = n === keys.length ? z.t + cycle : z.t;
  const f = WEGE[a.curve ?? "sine"]((t - von) / (bis - von)), ende = wert(z);
  return wert(a).map((v, i) => v + (ende[i] - v) * f);
};
/**
 * Legt höchstens 32 Schlüsselbilder so durch eine Schleife, dass die Punkte `enden(w)` möglichst wenig vom Weg abweichen (die ersten
 * drei Zahlen – Hand, Sohle, Hüfte – zählen voll, alle weiteren ein Viertel). Erst ist jedes Bild ein Schlüsselbild, dann fällt immer
 * das entbehrlichste weg, zuletzt rücken die übrigen an die beste Stelle. Das Werkzeug misst in Grad und geht der Reihe nach vor;
 * bei viel Bewegung kommt es nur auf einen Pixel genau. So stehen die Füße, und die Hände treffen.
 * `bilder`: { w, schwer }, `hertz` je Sekunde; `schwer` ist das Gewicht. `schreib` macht aus w ein Schlüsselbild.
 * `offen`: ohne `cycle`, mit eigenem Schlüsselbild `ende` am Schluss (für Emotes, deren Schleife so lang ist wie sie selbst).
 * Bei `armspur` darf `wie` auch `schwer(t)` enthalten: Zeitpunkte, an denen die Hand genau treffen muss.
 */
export function spur(takt, bilder, enden, schreib, { hertz = 60, offen = false, ende = bilder[0] } = {}) {
  const N = bilder.length, hoechstens = offen ? 31 : 32, alle = [...bilder, ende].map(({ w, schwer = 1 }) => ({ w, schwer, e: enden(w) }));
  const gemerkt = new Map();
  /** Kosten und bester Weg eines Stücks von Bild i bis j. */
  const stueck = (i, j) => {
    let gut = gemerkt.get(i * 10000 + j);
    if (gut) return gut;
    gut = [Infinity];
    for (const kurve of ["sine", "linear", "in", "out"]) {
      let p = 0;
      for (let k = i + 1; k < j && p < gut[0]; k++) {
        const f = WEGE[kurve]((k - i) / (j - i)), d = enden(alle[i].w.map((v, n) => v + (alle[j].w[n] - v) * f)).map((v, n) => (v - alle[k].e[n]) ** 2);
        const q = d[0] + d[1] + d[2];
        p += alle[k].schwer * (q + q * q * 4) + 0.25 * d.slice(3).reduce((n, v) => n + v, 0);
      }
      if (p < gut[0]) gut = [p, kurve];
    }
    gemerkt.set(i * 10000 + j, gut);
    return gut;
  };
  const preis = (i, j) => stueck(i, j)[0], da = alle.map((_, i) => i);
  const entbehrlich = () => {
    let wo = 1, wenig = Infinity;
    for (let n = 1; n < da.length - 1; n++) { const p = preis(da[n - 1], da[n + 1]) - preis(da[n - 1], da[n]) - preis(da[n], da[n + 1]); if (p < wenig) [wo, wenig] = [n, p]; }
    return [wo, wenig];
  };
  while (da.length > hoechstens + 1) da.splice(entbehrlich()[0], 1);
  const ruecken = () => {
    for (let runde = 0, neu = true; neu && runde < 12; runde++) {
      neu = false;
      for (let n = 1; n < da.length - 1; n++) for (const x of [-3, -1, 1, 3].map((d) => da[n] + d)) {
        if (x > da[n - 1] && x < da[n + 1] && preis(da[n - 1], x) + preis(x, da[n + 1]) < preis(da[n - 1], da[n]) + preis(da[n], da[n + 1]) - 1e-6) { da[n] = x; neu = true; }
      }
    }
  };
  ruecken();
  // ein Schlüsselbild von dort, wo es kaum fehlt, dorthin, wo es am meisten bringt
  for (let mal = 0; mal < 12; mal++) {
    const [weg, kostet] = entbehrlich();
    let viel = 0, stelle = 0;
    for (let n = 0; n < da.length - 1; n++) {
      if (preis(da[n], da[n + 1]) < kostet) continue;
      for (let x = da[n] + 1; x < da[n + 1]; x += Math.max(1, Math.floor((da[n + 1] - da[n]) / 8))) { const p = preis(da[n], da[n + 1]) - preis(da[n], x) - preis(x, da[n + 1]); if (p > viel) [viel, stelle] = [p, x]; }
    }
    if (viel <= kostet * 1.05) break;
    da.splice(weg, 1);
    if (!da.includes(stelle)) da.push(stelle);
    da.sort((p, q) => p - q);
    ruecken();
  }
  const folge = da.slice(0, -1).map((i, n) => [i, stueck(i, da[n + 1])[1]]);
  let daneben = 0, wann = 0;
  folge.forEach(([i, kurve], n) => {
    const j = folge[n + 1]?.[0] ?? N;
    for (let k = i + 1; k < j; k++) {
      const f = WEGE[kurve]((k - i) / (j - i)), e = enden(alle[i].w.map((v, m) => v + (alle[j].w[m] - v) * f)), d = Math.hypot(...[0, 1, 2].map((m) => e[m] - alle[k].e[m]));
      if (d > daneben) [daneben, wann] = [d, k / hertz];
    }
  });
  if (daneben > 1) console.warn(`  Spur bei ${wann.toFixed(2)} s um ${daneben.toFixed(1)} Pixel daneben`);
  if (offen) folge.push([N, "sine"]);
  return { ...(offen ? {} : { cycle: takt }), keys: folge.map(([i, kurve]) => ({ t: Math.round((i / hertz) * 1000) / 1000, ...schreib(alle[i].w), ...(kurve === "sine" ? {} : { curve: kurve }) })) };
}
export const rund = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n || 0;

/** Spur eines Arms oder Beins aus { rot, grad, schwer }, gemessen an Hand oder Sohle, Gelenk und Drehung um die eigene Achse. */
export function gliedspur(name, takt, soll, wie) {
  const bein = name.endsWith("leg"), mitte = bein ? 0 : name === "right_arm" ? -1 : 1, [ende, gelenk] = bein ? [12, 6] : [9, 4], punkte = [[mitte, ende, 0], [mitte, gelenk, 0], [mitte + 2, ende, 0]];
  let vor;
  const bilder = [...soll, soll[0]].map(({ rot, grad, schwer }) => ({ w: [...(vor = nahAn(vor, rot)), ...biegung(name, grad)], schwer })), schluss = bilder.pop();
  if (!wie?.offen && schluss.w.some((v, i) => Math.abs(v - bilder[0].w[i]) > 1)) console.warn(`  ${name}: die Winkel kommen anders an der Naht an, als sie losgehen`);
  return spur(takt, bilder,
    (w) => { const { haupt } = glied(name, w.slice(0, 3), w.slice(3)); return punkte.flatMap((v) => punkt(haupt, v)); },
    (w) => ({ rot: w.slice(0, 3).map((v) => rund(v)), bend: rund(Math.hypot(w[3], w[4])) }), { ...wie, ende: schluss });
}
/** Bein, dessen Sohle bei [x, z, angehoben] steht, wenn die Figur bei `pos` (y nach unten) mit Drehung `r` ist. */
export function stehe(name, pos, r, [x, z, auf], knie) {
  let kippt = 0, da;
  for (let m = 0; m < 5; m++) {
    const v = dreh(um(r), [x - pos[0], 12 - auf - kippt - pos[1], z - pos[2]]);
    da = greife(name, [v[0], v[1] + 12, v[2]], knie);
    // die Sohle kippt mit dem Unterschenkel: so weit anheben, dass keine Ecke im Boden steckt
    const quer = mal(r, glied(name, da.rot, biegung(name, da.grad)).haupt.r);
    kippt = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
  }
  return { rot: da.rot, grad: da.grad, schwer: auf < 0.05 ? 4 : 1 };
}

/** Bein nach der fertigen Figur-Spur: `fuss(t)` = [x, z, angehoben], `knie(t)` = wohin das Knie zeigt. */
export function beinspur(name, takt, koerper, fuss, knie, wie) {
  const wo = leser({ cycle: takt, ...koerper }, (k) => [...(k.pos ?? [0, 0, 0]), ...(k.rot ?? [0, 0, 0])]), hertz = wie?.hertz ?? 60;
  return gliedspur(name, takt, Array.from({ length: Math.round(takt * hertz) }, (_, i) => {
    const t = i / hertz, w = wo(t);
    return stehe(name, w.slice(0, 3), winkel(w.slice(3)), fuss(t), knie(t));
  }), wie);
}
/** Läuft `ziel(t)` gefedert nach (Frequenz, Dämpfung); eine Runde Vorlauf, damit die Naht stimmt. → ein Wert je Bild */
export function nachlauf(takt, [frequenz, daempfung], ziel, hertz = 60) {
  const w = 2 * Math.PI * frequenz, fein = 240 / hertz, dt = 1 / 240, raus = [], n = Math.round(takt * 240);
  const x = [...ziel(0)], v = x.map(() => 0);
  for (let i = -n; i < n; i++) {
    const z = ziel(((i + n) % n) * dt);
    if (i >= 0 && i % fein === 0) raus.push([...x]);
    for (let j = 0; j < x.length; j++) { v[j] += (w * w * (z[j] - x[j]) - 2 * daempfung * w * v[j]) * dt; x[j] += v[j] * dt; }
  }
  return raus;
}
/** Arm: Die Hand läuft `hand(t)` federnd nach, der Ellbogen zeigt nach `hin(t)`; `dazu(t)` kommt nach der Feder obendrauf. */
export function armspur(name, takt, hand, hin, feder, dazu = () => [0, 0, 0], wie) {
  const hertz = wie?.hertz ?? 60;
  return gliedspur(name, takt, nachlauf(takt, feder, hand, hertz).map((x, i) => {
    const t = i / hertz, da = greife(name, x.map((v, j) => v + dazu(t)[j]), hin(t));
    if (da.daneben > 0.8) console.warn(`  ${name} zu kurz bei ${t.toFixed(2)} s: ${da.daneben.toFixed(1)}`);
    return { ...da, schwer: wie?.schwer?.(t) };
  }), wie);
}

// ------------------------------------------------------------------ Körper

/** Händerolle: beide Hände laufen vor dem Bauch umeinander, immer genau gegenüber. */
const ROLLE = [1.75, 2.78];
const rolle = (seite) => Array.from({ length: 10 }, (_, n) => {
  const b = ROLLE[0] + ((ROLLE[1] - ROLLE[0]) * n) / 9, w = (n / 9) * 540 * RAD + (seite > 0 ? 0 : Math.PI);
  return [b, seite * 2.2, 4 + 2.4 * Math.cos(w), -6.8 - 1.9 * Math.sin(w), "linear"];
});

/** Hände [Schlag, x, y, z] im Raum der Brust und wohin die Ellbogen zeigen. */
const HAND_R = [
  [0, -12.6, 3.6, -1], [1, -7.9, -5.2, -2], [1.3, -9.6, -1, -5.5], ...rolle(-1), [3.1, -11.3, -3.8, -2], [3.4, -11.2, -3.6, -2],
  [3.95, -11, 5.4, 0], [4.12, -11, 5.4, 0], [4.82, -2.2, -0.5, -7], [5.12, -2.2, -0.5, -7], [5.5, -7.8, 2.4, -5.6], [6, -10, 5.4, -2.4], [6.4, -2.8, 4, -6.2], [6.8, -2.8, 4, -6.2], [7.1, -9.8, 8.2, -3.4], [7.55, -9.8, 8.2, -3.4],
];
const HAND_L = [
  [0, 7.9, -5.2, -2], [1, 12.6, 3.6, -1], ...rolle(1), [3.1, -0.8, 2.6, -7.2], [3.4, -0.8, 2.6, -7.2],
  [3.82, 2.2, -0.5, -7], [4.12, 2.2, -0.5, -7], [4.45, 7.6, 2.4, -5.6], [4.95, 11, 5.4, 0], [5.12, 11, 5.4, 0], [6, 0.8, 4, -8.2], [6.4, 2.8, 5, -6.2], [6.8, 2.8, 5, -6.2], [7.1, 10, -4.8, -1.8], [7.55, 9.8, -4.8, -1.8],
];
const ELLBOGEN_R = [[0, -1, 0.5, 0], [1, -1, 0.5, 0], [1.6, -1, 0.3, -0.2], [2.9, -1, 0.3, -0.2], [3.9, -0.7, 0.8, 0.6], [4.5, -0.7, 0.8, 0.2], [4.85, 0.4, 1, -0.5], [5.12, 0.4, 1, -0.5], [6, -1, 0.6, 0.6], [7.1, -1, 0.4, 0.6]];
const ELLBOGEN_L = [[0, 1, 0.5, 0], [1, 1, 0.5, 0], [1.6, 1, 0.3, -0.2], [2.9, 1, 0.3, -0.2], [3.85, -0.4, 1, -0.5], [4.12, -0.4, 1, -0.5], [5, 0.7, 0.8, 0.6], [6, 1, 0.6, 0.3], [7.1, 1, 0.5, 0.2]];

const dance = {
  id: "dance", names: { en_us: "Dance", de_de: "Tanzen" }, loop: true, icon: 4.6,
  ...figur({
    takt: TAKT,
    rumpf: s([
      [7.94, -3.4, null, 0.8, 0, 10, 12], [0.12, -3.6, null, 0.8, 0, 10, 13], [0.55, 0, null, 1.8, 5, 0, 0], [0.92, 3.4, null, 0.8, 0, -10, -12], [1.12, 3.6, null, 0.8, 0, -10, -13], [1.55, 0, null, 1.8, 5, 0, 0],
      [2.1, 0, null, 4, 16, 0, 0], [2.6, 0.5, null, 2.4, 9, -4, 0], [3, 2.6, null, 1.2, -4, 12, -9], [3.4, 2.4, null, 1.4, -3, 10, -8],
      [4, 2.2, null, 0.8, 2, 8, 0], [4.12, 2.2, null, 0.8, 2, 8, 0], [4.5, 0, null, 1.8, 5, 0, 0], [5, -2.2, null, 0.8, 2, -8, 0], [5.12, -2.2, null, 0.8, 2, -8, 0], [5.5, 0, null, 1.8, 5, 0, 0],
      [6, 0, null, 1.6, 8, -26, 0], [6.4, 1.2, null, 0, 0, 0, 0], [6.8, 1.2, null, 0, 0, 0, 0], [7.1, -2.4, null, 1.8, 3, 0, -4], [7.55, -2.4, null, 1.6, 2, 0, -4],
    ]),
    tief: s([[0, 0.5], [0.5, 1.8], [1, 0.5], [1.5, 1.6], [2.1, 4.6], [2.6, 2.8], [3, 2.1], [3.45, 2.7], [4, 0.6], [4.12, 0.6], [4.5, 1.9], [5, 0.6], [5.12, 0.6], [5.5, 1.6], [6, 2.6], [6.35, 0.2], [6.8, 0.2], [7.12, 4.2], [7.55, 3.4]]),
    taille: s([
      [7.94, 0, -4, -28], [0.12, 0, -4, -30], [0.55, 4, 0, 0], [0.92, 0, 4, 28], [1.12, 0, 4, 30], [1.55, 4, 0, 0], [2.1, 20, 0, 0], [2.6, 8, 0, 0], [3, -10, 14, 20], [3.4, -6, 12, 18],
      [3.86, 44, 36, -8], [4.12, 44, 36, -8], [4.5, 0, 0, 0], [4.86, 44, -36, 8], [5.12, 44, -36, 8], [5.5, 0, 0, 0], [6, 10, -22, 0], [6.4, 0, 12, 0], [6.85, 0, 0, 0], [7.1, 6, 0, -30], [7.55, 4, 0, -26],
    ]),
    feder: { rumpf: [6, 0.7], taille: [5.4, 0.7] },
    genau: { rb: 9, lb: 9 }, // die rechnet `bein` gleich neu
    fr: dicht((b) => { const [x, z] = fuss(FUSS_R, b); return [x + 1.9, z]; }), fl: dicht((b) => { const [x, z] = fuss(FUSS_L, b); return [x - 1.9, z]; }),
    hr: dicht((b) => [fuss(FUSS_R, b)[2]]), hl: dicht((b) => [fuss(FUSS_L, b)[2]]),
    kopf: s([[0, 4, -10, 12], [0.5, 8, 0, 0], [1, 4, 10, -12], [1.5, 8, 0, 0], [2, -6, 0, 0], [3, -10, 22, -4], [3.5, -8, 22, -4], [3.95, -16, -22, 4], [4.12, -16, -22, 4], [4.5, 0, 0, 0], [4.95, -16, 22, -4], [5.12, -16, 22, -4], [5.5, 0, 0, 0], [6, 0, 24, 0], [6.6, 0, -10, 0], [7.1, -6, -14, 15], [7.5, -3, -10, 14]]),
    dazu: { rumpf: (t) => { const w = drehung(t / B >= 8 ? 0 : t / B), [x, z] = herum(0, 0, w); return [x, 0, z, 0, w, 0]; } },
  }),
  particles: [{ kind: "note", on: "head", at: [0, -11, 0], rate: 2, spread: 9 }],
};
// die ganze Runde endet genau auf der Naht: dort springt der Winkel, statt zurückzudrehen
Object.assign(dance.body.keys.at(-1), { curve: "hold" });
const arm = (name, hand, hin) => armspur(name, TAKT, (t) => kreis(hand, t / B), (t) => kreis(hin, t / B), [6.5, 0.75]);
const bein = (name, liste, seite) => beinspur(name, TAKT, dance.body, (t) => fuss(liste, t / B), () => [seite * 0.2, 0, -1]);
dance.tracks = {
  head: dance.tracks.head, right_arm: arm("right_arm", HAND_R, ELLBOGEN_R), left_arm: arm("left_arm", HAND_L, ELLBOGEN_L),
  right_leg: bein("right_leg", FUSS_R, -1), left_leg: bein("left_leg", FUSS_L, 1),
};
export default [dance];
