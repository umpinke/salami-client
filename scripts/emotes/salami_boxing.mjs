/**
 * Salami-Boxsack: Links, Links, rechter Haken – die Riesensalami fliegt weg, der Boxer dreht sich um, jubelt und springt vor Freude,
 * da kommt sie zurück und haut ihn mitten im Sprung von hinten flach auf den Boden.
 *
 * Alle Requisiten hängen an einem Körperteil, der Boxsack soll aber in der Welt hängen. Deshalb hängt er immer an dem Glied, das sich
 * gerade so bewegen kann wie er:
 *   beim Boxen am Kopf (der Blick folgt dem Sack, der Hals fährt den Bogen des Pendels mit – das ist der Druck hinter dem Schlag),
 *   vom Umdrehen bis zum Freudensprung am linken Unterarm: die hochgerissene Faust kippt genau wie das Pendel, Ellbogen, Schulter und
 *   Sprung tragen ihn auf dessen Bogen; der Körper dreht sich darunter weg,
 *   im Absprung am rechten Unterarm: Ellbogen kommt hoch, die Faust fliegt nach hinten – so legt er die lange Strecke zum Rücken sichtbar zurück,
 *   beim Treffer am linken Unterschenkel, der neben ihm in der Luft bleibt: die Hüfte fliegt auf einem Bogen um dieses Knie nach vorn und unten,
 *   sobald das rechte Knie aufkommt, an diesem Unterschenkel, bis er wieder aufsteht: die Hüfte kippt um das Knie flach auf den Boden.
 * `sackAm` rechnet dafür aus einem Platz in der Welt den Platz am Glied aus.
 */
import { biegeDrehung, biegung, dann, dreh, glied, greife, knickpunkt, lage, mal, punkt, taille, TEILE, um as quer, winkel, winkelAus } from "./gelenk.mjs";
import { bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

const DAUER = 6.6, DA = 0.3, LINKS1 = 0.97, LINKS2 = 1.39, HAKEN = 1.93, FREI = 2.18;
const AB = 3.1, NAH = 3.17, TREFFER = 3.3, KNIE = 3.5, LIEGT = 3.63, STERN = 3.92, WEG = 4.9;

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

/** Die ganze Szene steht schräg: Im Spiel schaut man bei Emotes von vorn, sonst verdeckt der Sack den Boxer. Grad um die Hochachse. */
const SCHRAEG = -62;
const szene = (t) => winkel([0, SCHRAEG * stufe(t, 0, DA) * (1 - stufe(t, WEG + 0.5, DAUER - 0.15)), 0]);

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
 * `r`/`l`: Arm als { hand, hin } – Hand im Raum der Brust, dazu `welt` und `an` (0 bis 1: wie sehr sie an einem Punkt der Welt klebt) und `z`
 * (Zusatzdrehung zur Seite); `fr`/`fl`: Sohle in der Welt [x, hoch, z], `kr`/`kl`: wohin das Knie zeigt, `flach` (0 bis 1): die Sohle steht nicht,
 * das Bein liegt. `fest`: { right_arm: { r, p, mit } } – Unterarm oder Unterschenkel hält diese Drehung in der Welt, sein Gelenk ist so nah
 * wie möglich an p; daran hängen Dinge, die in der Welt schwingen sollen. `mit` blendet zwischen beidem.
 * Jede Spur gleicht aus, was die vorige an Genauigkeit verloren hat: Füße und Fäuste bleiben, wo sie hingehören.
 */
function spuren(pose, wichtig = {}) {
  const zeiten = [...Array(Math.round(DAUER * TAKT) + 1)].map((_, i) => i / TAKT), p = zeiten.map(pose), fertig = {};
  // nur der Rumpf weiß von der gedrehten Szene, alles andere rechnet weiter ohne
  let davor = null;
  fertig.body = verdichte("Rumpf", p.map((h, i) => {
    const q = szene(zeiten[i]), [x, , z] = dreh(q, [h.ort[0], 0, h.ort[2]]);
    davor = naechste(winkelAus(mal(q, winkel(h.rot))), davor ?? h.rot);
    return [...[x, h.ort[1], z].map((v) => v * 4), ...davor];
  }), wichtig.body);
  const huefte = (t) => {
    const w = wertAm(fertig.body, t), r = winkel(w.slice(3)), zurueck = quer(szene(t));
    return { r: mal(zurueck, r), p: dreh(zurueck, plus(dreh(r, [0, -12, 0]), [w[0] / 4, 12 - w[1] / 4, w[2] / 4])) };
  };
  const folge = (f) => { let vor = null; return zeiten.map((t, i) => { const w = f(t, p[i], i); if (vor) w.splice(0, 3, ...naechste(w.slice(0, 3), vor)); vor = w.slice(0, 3); return w; }); };
  fertig.waist = verdichte("Taille", folge((t, h) => naechste(winkelAus(mal(quer(huefte(t).r), mal(winkel(h.rot), winkel(h.taille)))), h.taille)), wichtig.waist);
  const gemischt = (name, h, basis, w) => { const f = h.fest?.[name]; if (!f?.mit) return w; const g = halte(name, basis, f); return misch(w, [...naechste(g.slice(0, 3), w), ...g.slice(3)], f.mit); };
  const brust = (t) => dann(huefte(t), taille(wertAm(fertig.waist, t)).haupt);
  fertig.head = verdichte("Kopf", folge((t, h) => naechste(winkelAus(mal(quer(brust(t).r), mal(mal(winkel(h.rot), winkel(h.taille)), winkel(h.kopf)))), h.kopf)), wichtig.head);
  for (const [name, seite] of Object.entries(ARME)) fertig[name] = verdichte(name, folge((t, h) => {
    const { hand, hin, welt, an = 0, z = 0 } = h[seite], b = brust(t);
    const g = greife(name, an ? misch(hand, dreh(quer(b.r), minus(welt, b.p)), an) : hand, hin);
    return gemischt(name, h, b, [g.rot[0], g.rot[1], g.rot[2] + z, -g.grad, 0]);
  }), wichtig[name]);
  for (const [name, s] of Object.entries(BEINE)) fertig[name] = verdichte(name, folge((t, h) => {
    const l = huefte(t), [x, hoch, z] = h[s < 0 ? "fr" : "fl"], knie = h[s < 0 ? "kr" : "kl"] ?? [s * 0.2, 0, -1];
    let kippt = 0, g;
    for (let n = 0; n < 14; n++) {
      g = greife(name, dreh(quer(l.r), minus([x, 24 - hoch - kippt, z], l.p)), knie);
      // die Sohle steht schräg, wenn der Unterschenkel kippt: so weit anheben, dass keine Ecke sichtbar im Boden steckt
      const m = mal(l.r, glied(name, g.rot, biegung(name, g.grad)).haupt.r);
      kippt = (1 - (h.flach ?? 0)) * Math.max(0, 2 * Math.abs(m[3]) + 2 * Math.abs(m[5]) - SOHLE);
    }
    return gemischt(name, h, l, [...g.rot, g.grad, 0]);
  }), wichtig[name]);
  const bilder = (keys, f) => ({ keys: keys.map(({ t, w, ...k }) => ({ t, ...f(w), ...k })) }), grad = (w) => ({ rot: w.slice(0, 3).map((v) => rund(v, 1)) });
  /** Lage in der Welt zur Zeit t: "body" = Hüfte, "chest", "head", sonst Unterarm/Unterschenkel oder (`oben`) Oberarm/Oberschenkel. */
  const weltlage = (on, t, oben = false) => {
    if (on === "body") return huefte(t);
    if (on === "chest") return brust(t);
    const w = wertAm(fertig[on], t);
    if (on === "head") return dann(brust(t), lage(winkel(w)));
    const { haupt, neben } = glied(on, w.slice(0, 3), w.slice(3));
    return dann(on in ARME ? brust(t) : huefte(t), oben ? dann(haupt, neben) : haupt);
  };
  return {
    weltlage,
    bewegung: {
      // der Kopf trägt beim Boxen den Sack: ohne `base`, sonst kippt er mit der Blickrichtung des Spielers
      tracks: { head: bilder(fertig.head, grad), ...Object.fromEntries([...Object.keys(ARME), ...Object.keys(BEINE)].map((n) => [n, bilder(fertig[n], (w) => {
        const b = Math.hypot(w[3], w[4]), { b: vorn, innen } = TEILE[n], richtung = Math.round(Math.atan2(-w[4] * innen, w[3] * vorn) / RAD);
        return { ...grad(w), ...(b > 0.5 ? { bend: richtung ? [rund(b, 1), richtung] : rund(b, 1) } : {}) };
      })])) },
      waist: bilder(fertig.waist, grad),
      body: bilder(fertig.body, (w) => ({ pos: [w[0] / 4, -w[1] / 4, w[2] / 4].map((v) => rund(v)), rot: w.slice(3).map((v) => rund(v, 1)) })),
    },
  };
}
/** Unterarm oder Unterschenkel mit fester Drehung r (Welt); p: wo sein Gelenk (Ellbogen, Knie) sein soll. → [Winkel, Biegung] */
function halte(name, basis, { r, p }) {
  const R = mal(quer(basis.r), r), ziel = minus(dreh(quer(basis.r), minus(p, basis.p)), TEILE[name].an), e = knickpunkt(name);
  let oben = R, bieg = [0, 0];
  for (let n = 0; n < 8; n++) {
    const d = minus(ziel, dreh(oben, [e[0], 0, e[2]])), lang = Math.hypot(...d), [x, y, z] = dreh(quer(R), d.map((v) => -v / lang));
    const w = Math.min(125, Math.acos(Math.max(-1, Math.min(1, -y))) / RAD), breit = Math.hypot(x, z) || 1;
    bieg = [(w * z) / breit, (-w * x) / breit];
    oben = mal(R, quer(biegeDrehung(bieg)));
  }
  return [...winkelAus(oben), ...bieg];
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
// ------------------------------------------------------------------ Der Sack

/** Oberes Seilende gegen die Mitte des Sacks (MITTE darunter) in der Welt, wenn er ruhig hängt. */
const SEIL = [2.4, -20, -18.8], MITTE = 21;
/** Ausschlag nach vorn (Grad), gerechnet als gedämpftes Pendel mit drei Stößen, jeder stärker; zum Boxer hin schwingt es weniger. */
const PENDEL = (() => {
  const w = 2 * Math.PI * 1.15, stoesse = [[LINKS1, 115], [LINKS2, 205], [HAKEN + 0.002, 560]], liste = [];
  let x = 0, v = 0, n = 0;
  for (let i = 0; i <= DAUER * HZ; i++) {
    while (n < stoesse.length && i / HZ >= stoesse[n][0]) v = stoesse[n++][1];
    v += (-w * w * x - 2 * 0.2 * w * v) / HZ; x += v / HZ; liste.push(x < 0 ? x * 0.4 : x);
  }
  return (t) => liste[Math.max(0, Math.min(liste.length - 1, Math.round(t * HZ)))];
})();
const drehx = (grad) => winkel([grad, 0, 0]);
/** Nach dem Haken: weit hinaus, oben ein langer Augenblick, dann immer schneller zurück bis an seinen Rücken; dort prallt er ab und pendelt aus. */
const AUSSCHLAG = weg([[HAKEN, PENDEL(HAKEN), "linear"], [HAKEN + 0.05, 9, "linear"], [FREI, 30, "out"], [2.6, 43], [2.86, 42, "fall"], [AB, 37, "linear"], [NAH, 29, "linear"], [TREFFER, 0]]);
const winkelSack = (t) => (t < HAKEN ? PENDEL(t) : AUSSCHLAG(t)[0]);
/** Der Sack schiebt ihn noch ein Stück vor sich her, dann kommt er fast zur Ruhe. */
const PRALL = weg([[TREFFER, 0, "out"], [TREFFER + 0.09, -6], [KNIE, -3.4, "linear"], [KNIE + 0.2, 1.6], [KNIE + 0.6, -1], [KNIE + 1, 0]]);

// ------------------------------------------------------------------ Haltung: Drehungen in der Welt [t, Gier (rechts herum +), Neigung nach vorn, Rolle]

const SCHWUNG = federnd([
  [0, 0, 0, 0], [0.12, -6, 6, 0], [0.36, 30, 10, 0], [0.54, 20, 9, 7], [0.75, 34, 10, -7], [0.88, 4, 8, 3], [LINKS1 - 0.03, 40, 12, 0, "linear"], [LINKS1 + 0.07, 40, 12, 0], [1.16, 22, 9, 0], [1.28, 2, 8, 2],
  [LINKS2 - 0.03, 38, 14, 0, "linear"], [LINKS2 + 0.07, 38, 14, 0], [1.58, 30, 12, -2], [1.72, 66, 18, -8], [1.77, 66, 18, -8, "in"], [HAKEN - 0.06, -78, 8, 4, "linear"], [2.04, -78, 12, 8], [FREI, -88, 6, 4], [2.46, -184, -4, 0],
  [2.62, -184, -8, 3], [2.76, -178, 0, -3], [2.88, -184, -8, 3], [3.02, -180, 24, 0], [AB, -180, 20, 0], [TREFFER, -180, -16, 0, "linear"],
  [TREFFER + 0.05, -180, -36, 0], [KNIE - 0.02, -180, 22, 0, "linear"], [LIEGT - 0.02, -180, 76, 0], [LIEGT + 0.1, -180, 66, 0], [LIEGT + 0.24, -180, 76, 0], [STERN + 0.1, -182, 70, 0], [4.2, -176, 68, 3], [4.55, -184, 69, -3], [WEG, -180, 74, 0],
  [WEG + 0.24, -180, 44, 0], [WEG + 0.44, -178, 42, 4], [WEG + 0.62, -186, 30, -4], [WEG + 0.84, -178, 10, -7], [WEG + 1.02, -196, 4, 7], [WEG + 1.36, -372, 6, -4], [WEG + 1.52, -358, 2, 2], [DAUER - 0.05, -360, 0, 0],
], 8, 0.75);
const HUEFTE = federnd([
  [0, 0, 0, 0], [0.14, 0, 2, 0], [0.36, 40, 2, 0], [0.54, 34, 2, -4], [0.75, 42, 2, 4], [0.88, 26, 0, 0], [LINKS1 - 0.03, 38, 4, 0], [1.14, 34, 2, 0], [1.28, 26, 0, 0],
  [LINKS2 - 0.03, 40, 5, 0], [1.6, 38, 2, 0], [1.72, 42, 0, -4], [1.77, 42, 0, -4, "in"], [HAKEN - 0.07, -48, 0, 4], [2.02, -52, 4, 4], [FREI, -76, 2, 0], [2.44, -184, 0, 0],
  [2.62, -178, 4, -3], [2.76, -182, 0, 3], [2.88, -178, 4, -3], [3.02, -180, -4, 0], [AB, -180, -2, 0], [TREFFER, -180, 10, 0, "linear"],
  [TREFFER + 0.05, -180, 12, 0], [KNIE - 0.02, -180, 44, 0, "linear"], [LIEGT - 0.02, -180, 90, 0], [LIEGT + 0.1, -180, 86, 0], [LIEGT + 0.22, -180, 90, 0], [WEG, -180, 90, 0],
  [WEG + 0.24, -180, 56, 0], [WEG + 0.44, -180, 14, 0], [WEG + 0.62, -184, 10, 0], [WEG + 0.84, -182, 0, 5], [WEG + 1.02, -190, 0, -4], [WEG + 1.36, -364, 0, 2], [DAUER - 0.05, -360, 0, 0],
], 8, 0.8);
/** Die Brust, höchstens 40 Grad gegen die Hüfte verdreht. */
const BRUST = (t) => { const [gier, ...b] = SCHWUNG(t), [h] = HUEFTE(t); return [h + Math.max(-40, Math.min(40, gier - h)), ...b]; };
/** Kopf in der Welt, sobald der Sack nicht mehr an ihm hängt: [Gier, Nicken, Rolle]. */
const BLICK = federnd([
  [FREI, 0, -AUSSCHLAG(FREI)[0], 0], [FREI + 0.12, -76, -16, 0], [2.42, -174, -2, 0], [2.6, -182, -22, 6], [2.76, -180, -10, -4], [2.9, -184, -24, 6], [3.04, -180, 14, 0], [TREFFER - 0.04, -180, -30, 0, "linear"], [TREFFER + 0.05, -180, -58, 0], [LIEGT, -180, 60, 0],
  [LIEGT + 0.1, -186, 66, 0], [STERN + 0.06, -228, 22, 0], [WEG - 0.12, -128, 18, 0], [WEG + 0.14, -176, 24, 0], [WEG + 0.44, -180, 40, 0], [WEG + 0.64, -204, 20, -9], [WEG + 0.84, -164, 10, 8], [WEG + 1.02, -188, 0, 6],
  [WEG + 1.3, -372, -2, -4], [WEG + 1.5, -360, 4, 0], [DAUER - 0.05, -360, 0, 0],
], 9, 0.75);

// ------------------------------------------------------------------ Wo der Körper ist

/** Hals beim Boxen, ohne den Schwung des Schlags [x, y, z]; y wie im Modell (nach unten). */
const HALS = federnd([[0, 0, 0, 0], [0.14, 0, 1.6, -0.8], [0.3, 0, 1.6, 1.4], [0.43, 0.4, 2.2, 1.5], [0.54, 0.6, 1.5, 1.3], [0.65, -0.2, 2.2, 1.3], [0.755, -0.6, 1.5, 1.5], [0.87, 0, 2.1, 2], [LINKS1, 0, 1.6, 2], [1.28, 0, 1.6, 2], [LINKS2, 0, 1.9, 1.8], [1.6, 0, 1.6, 1.0], [1.8, -0.3, 2, 1.0], [HAKEN, 0, 1.8, -0.8], [FREI, 0, 1.4, 0.4]], 7, 0.8);
const HALTUNG = [0, 1.6, 1.1];
/** Wie viel vom Bogen des Pendels der Hals mitmacht. */
const MIT = weg([[LINKS1, 0.85], [1.3, 0.85], [LINKS2, 0.75], [1.8, 0.8], [HAKEN, 0.85], [FREI, 0.85]]);
const hals = (t) => {
  const p = winkelSack(t), o = minus(HALTUNG, SEIL), b = minus(dreh(drehx(-p), o), o), k = p > 0 ? MIT(t)[0] : 0.7;
  return plus(HALS(t), [0, b[1] * k * 0.8, b[2] * k]);
};
/** Der Sack, solange er am Kopf hängt: oberes Ende. */
const seilAmKopf = (t) => plus(hals(t), dreh(drehx(-winkelSack(t)), minus(SEIL, HALTUNG)));
/** Linke Schulter vom Umdrehen bis zum Treffer: daran hängt der Arm mit dem Sack. */
const SCHULTER = weg([[FREI, -2.4, 6, -8], [2.4, -1.3, 4.6, -9], [2.48, -1.3, 4.8, -9], [2.62, -1.3, 3.6, -9], [2.76, -1.3, 7.4, -9], [2.89, -1.3, 3.6, -9], [3.04, -1.3, 7.6, -9, "in"], [AB + 0.03, -2.6, 5, -9, "hoch"], [TREFFER, -2.6, -7, -8]]);
/** Hüfte beim Aufstehen: [x, hoch, z]. */
const AUF = weg([[WEG, 0, -9.8, -2.6], [WEG + 0.1, 0, -8, -2.6], [WEG + 0.24, 0, -6.2, -2.6], [WEG + 0.43, 0, -3.5, -2.4], [WEG + 0.62, 0.4, -3, 0], [WEG + 0.84, 0.8, -0.8, 1.2], [WEG + 1.02, -0.6, -0.8, 1.1], [WEG + 1.36, 0.3, -0.7, 0], [DAUER - 0.08, 0, 0, 0]]);
/** Oberschenkel nach dem Treffer, gegen „Hüfte über dem Knie“ nach vorn gekippt (Grad): erst um das linke Knie in der Luft, dann um das rechte am Boden. */
const KIPPT_L = weg([[TREFFER, 8, "linear"], [TREFFER + 0.04, 16, "linear"], [KNIE, 140]]), KIPPT_R = weg([[KNIE, 0, "linear"], [LIEGT, 88, "hoch"], [LIEGT + 0.09, 76, "fall"], [LIEGT + 0.18, 88]]);

// ------------------------------------------------------------------ Füße [x, z] und wie hoch sie sind

const RS = [-3.6, 6.2], LS = [2.8, -3.6];
/** Der Fuß läuft beim Umdrehen auf einem Bogen: Winkel wie die Hüfte. */
const kreis = (t0, t1, [x0, z0], w0, w1, r0, r1) => [0, 1, 2, 3, 4, 5].map((i) => { const f = i / 5, w = (w0 + (w1 - w0) * f) * RAD, r = r0 + (r1 - r0) * f; return [t0 + (t1 - t0) * f, x0 + r * Math.cos(w), z0 - r * Math.sin(w), i < 5 ? "linear" : "sine"]; });
const FR = weg([[0, -1.9, 0], [0.16, -1.9, 0], [0.34, ...RS], [0.46, ...RS], [0.6, -3.6, 5], [0.67, -3.6, 5], [0.81, ...RS], [1.2, ...RS], [1.32, -3.4, 4.4], [1.64, -3.4, 4.4], [1.81, -3.6, -1.5], [2.1, -3.6, -1.5], [2.27, 1.9, -13], [2.38, 1.9, -13], [2.53, 7.5, -9], [AB, 7.5, -9], [TREFFER, 3.4, -11.6], [TREFFER + 0.09, 3, -8.6], [KNIE, 2.4, -12.4], [WEG + 0.2, 2.8, -14.2], [WEG + 0.42, 2.8, -12.4], [WEG + 0.63, 3.2, 0.6], [WEG + 0.98, 3.2, 0.6], ...kreis(WEG + 1, WEG + 1.24, [0, 0], -10, -180, 3.2, 1.9)]);
const FL = weg([[0, 1.9, 0], [0.12, 1.9, 0], [0.28, ...LS], [0.44, ...LS], [0.57, 2.8, -4.8], [0.65, 2.8, -4.8], [0.78, ...LS], [0.87, ...LS], [LINKS1, 2.4, -7.4], [1.14, 2.4, -7.4], [1.26, ...LS], [1.3, ...LS], [LINKS2, 2.2, -8.4], [1.66, 2.2, -8.4], [1.8, 2.8, -6.2], [2.25, 2.8, -6.2], [2.4, -0.1, -9], [AB, -0.1, -9],
  [TREFFER, -5, -19], [KNIE, -5, -18], [LIEGT + 0.14, -3.8, -15.6], [WEG, -3.6, -15.6], [WEG + 0.24, -2.8, -14], [WEG + 0.42, -2.6, -11], [WEG + 0.66, -2.6, -9.4], [WEG + 0.84, -2.4, 0.6], [WEG + 1.2, -2.4, 0.6], ...kreis(WEG + 1.22, WEG + 1.42, [0, 0.4], -190, -360, 2.4, 1.9), [WEG + 1.44, 1.9, 0]]);
const HR = weg([[0, 0], ...hub(0.16, 0.34, 1.6), ...hub(0.46, 0.6, 1.8), ...hub(0.67, 0.81, 1.8), ...hub(1.2, 1.32, 1.6), ...hub(1.64, 1.81, 3), ...hub(2.1, 2.27, 3), ...hub(2.38, 2.53, 2.2),
  [AB, 0, "hoch"], [TREFFER, 5.4, "linear"], [TREFFER + 0.09, 6, "fall"], [KNIE, 2], [WEG, 2], [WEG + 0.18, 3.2], [WEG + 0.36, 2.4, "hoch"], [WEG + 0.5, 4.2, "fall"], [WEG + 0.64, 0], ...hub(WEG + 1, WEG + 1.24, 2)]);
const HL = weg([[0, 0], ...hub(0.12, 0.28, 1.6), ...hub(0.44, 0.57, 1.8), ...hub(0.65, 0.78, 1.8), ...hub(0.87, LINKS1, 2.2), ...hub(1.14, 1.26, 1.7), ...hub(1.3, LINKS2, 2.2), ...hub(1.66, 1.8, 1.4), ...hub(2.25, 2.4, 1.8),
  [AB, 0, "hoch"], [TREFFER, 13, "linear"], [KNIE, 13, "fall"], [LIEGT + 0.14, 2, "hoch"], [LIEGT + 0.22, 3.4, "fall"], [LIEGT + 0.3, 2], [WEG + 0.64, 2.4, "hoch"], [WEG + 0.75, 3.2, "fall"], [WEG + 0.86, 0], ...hub(WEG + 1.22, WEG + 1.42, 2)]);
/** 1 = der Fuß liegt oder ist in der Luft, die Sohle steht nicht. */
const FLACH = weg([[AB, 0], [AB + 0.08, 1], [WEG + 0.16, 1], [WEG + 0.36, 0]]);

// ------------------------------------------------------------------ Hände im Raum der Brust und Ellbogen

const WACHE_R = [-5.2, 0.8, -6.3], WACHE_L = [4.2, -0.2, -6.3], UNTEN = [-0.2, 1, 0.1];
const an = ([x, y, z], a, b, c) => [x + a, y + b, z + c];
const RECHTS = federnd([
  [0, -6, 10.8, -0.6], [0.16, -8, 8, -4], [0.34, ...WACHE_R], [0.55, ...an(WACHE_R, -0.3, -0.2, -0.4)], [0.76, ...an(WACHE_R, 0, 1.4, -0.6)], [LINKS1, ...an(WACHE_R, 0, 0.4, 0.4)], [1.2, ...WACHE_R], [LINKS2, ...an(WACHE_R, 0, 0.4, 0.4)], [1.58, ...WACHE_R],
  [1.72, -9.6, 6.4, 2], [1.78, -9.6, 6.4, 2], [1.85, -11, 2.6, -3.2, "linear"], [HAKEN - 0.02, -7, 1, -6, "linear"], [HAKEN + 0.02, -5.6, 0.8, -6.4], [2.06, -1, 1.2, -5.6], [FREI, -2, 4, -6.6], [2.4, -9.4, 3.4, -3], [2.54, -9.4, -5.6, 0.4], [2.62, -9, -6, 0], [2.76, -8, 1.4, -4.6], [2.89, -9, -6, 0], [3.03, -8.8, 3.4, -5.6], [AB + 0.02, -9, 3.2, -5.6], [TREFFER - 0.03, -9.6, -5.4, 1, "linear"],
  [TREFFER + 0.05, -11.4, -3, 5], [LIEGT, -11.6, -3.6, -3], [WEG - 0.04, -11.6, -3.6, -3], [WEG + 0.18, -7.6, 3.4, -6.6], [WEG + 0.36, -6.6, 5, -6.4], [WEG + 0.58, -6, 8.4, -4], [WEG + 0.76, -3.4, -2.6, -7], [WEG + 0.98, -4.2, -2.8, -6.6], [WEG + 1.2, -10, 5.6, -2], [WEG + 1.4, -8.4, 8.8, 0], [DAUER - 0.12, -6, 10.8, -0.6],
], 7, 0.7);
const RHIN = federnd([[0, -0.8, 0.5, 0.6], [0.3, ...UNTEN], [1.6, ...UNTEN], [1.78, -0.6, 0.2, 0.9], [HAKEN - 0.03, -1, -0.6, 0.1], [2.1, -1, -0.2, 0.2], [2.4, -0.8, 0.7, 0.2], [TREFFER, -0.8, 0.7, 0.2], [LIEGT, -0.9, 0.2, 0.4], [WEG, -0.9, 0.2, 0.4], [WEG + 0.2, -0.8, 0.2, 0.7], [WEG + 0.7, -1, 0.7, 0.1], [WEG + 1.1, -0.8, 0.5, 0.6]], 9, 1);
const LINKSH = federnd([
  [0, 6, 10.8, -0.6], [0.14, 8, 8, -4], [0.32, ...WACHE_L], [0.55, ...an(WACHE_L, 0.3, 1, 0)], [0.74, ...an(WACHE_L, 0, -0.6, -0.2)], [0.88, ...an(WACHE_L, 0.6, 1.2, 1.4), "in"], [LINKS1 - 0.02, 4.4, 1, -9], [LINKS1 + 0.06, 4.4, 1, -9], [LINKS1 + 0.18, ...WACHE_L], [1.29, ...an(WACHE_L, 0.6, 1.2, 1.4), "in"], [LINKS2 - 0.02, 4.4, 1, -9], [LINKS2 + 0.06, 4.4, 1, -9], [LINKS2 + 0.18, ...WACHE_L],
  [1.8, ...WACHE_L], [HAKEN, 4.4, -0.8, -5.2], [FREI - 0.08, 4.4, -0.8, -5.2], [FREI - 0.04, 7.4, -5.4, -2.4], [TREFFER, 9, -5.6, 1, "linear"], [TREFFER + 0.05, 11.4, -3, 5], [LIEGT, 11.8, -2.6, -3], [WEG - 0.04, 11.8, -2.6, -3], [WEG + 0.18, 7.6, 3.4, -6.6], [WEG + 0.36, 6.6, 5, -6.4], [WEG + 0.6, 6.4, 8.6, -3.6],
  [WEG + 0.84, 10.6, 5, -3], [WEG + 1.02, 9.6, 6, -4], [WEG + 1.24, 9.4, 6.6, -2], [WEG + 1.42, 8, 9, 0], [DAUER - 0.12, 6, 10.8, -0.6],
], 7, 0.7);
const LHIN = federnd([[0, 0.8, 0.5, 0.6], [0.3, 0.5, 1, 0.2], [2, 0.5, 1, 0.2], [FREI, 0.9, 0.5, 0], [TREFFER, 0.8, 0.7, 0], [LIEGT, 0.9, 0.2, 0.4], [WEG, 0.9, 0.2, 0.4], [WEG + 0.2, 0.8, 0.2, 0.7], [WEG + 0.8, 0.8, 0.5, 0.6]], 9, 1);
/** Wie sehr die Faust auf dem Sack klebt (links bei den Geraden, rechts beim Haken). */
const KLEBT_L = weg([[0.88, 0, "in"], [LINKS1 - 0.015, 1], [LINKS1 + 0.06, 1], [LINKS1 + 0.16, 0], [1.3, 0, "in"], [LINKS2 - 0.015, 1], [LINKS2 + 0.06, 1], [LINKS2 + 0.16, 0]]);
const KLEBT_R = weg([[1.84, 0, "in"], [HAKEN - 0.01, 1], [HAKEN + 0.02, 1], [HAKEN + 0.11, 0]]);
/** Wo die Hand dabei ist, gegen die Mitte des Sacks. */
const TREFF_L = [0.4, 0.5, 8.8], TREFF_R = [-3.5, 2.6, 9];
/** Beim Hochstemmen und Liegen kleben die Hände am Boden der Welt: [an, x, y, z]. */
const BODEN = weg([[LIEGT - 0.02, 0], [LIEGT + 0.02, 1], [WEG + 0.3, 1], [WEG + 0.44, 0]]);
const BODEN_R = weg([[LIEGT, 11, 17.8, 11.6], [WEG, 11, 17.8, 11.6], [WEG + 0.05, 10, 20, 10.6], [WEG + 0.17, 7.4, 21, 7.4]]), BODEN_L = weg([[LIEGT, -11.4, 17.8, 9.4], [WEG, -11.4, 17.8, 9.4], [WEG + 0.05, -10, 20, 9.2], [WEG + 0.17, -7.4, 21, 7.4]]);

// ------------------------------------------------------------------ Alles zusammen

const welt = ([gier, neig, roll]) => winkel([neig, gier, roll]);
/** Hüfte unter einem Hals an diesem Ort. */
const unterHals = (n, brust, huefte) => plus(plus(n, dreh(brust, [0, 8, 0])), dreh(huefte, [0, 4, 0]));
/** Beim Haken legt sich der ganze Körper dem Sack nach, quer zu seiner Drehung (Grad um die x-Achse der Welt): [Brust, Hüfte]. */
const LEHNE = federnd([[1.82, 0, 0], [HAKEN, 12, 4], [FREI, 34, 14], [2.4, 0, 0]], 9, 0.9);
const brustlage = (t) => mal(drehx(LEHNE(t)[0]), welt(BRUST(t))), hueftlage = (t) => mal(drehx(LEHNE(t)[1]), welt(HUEFTE(t)));
const alsOrt = ([x, y, z]) => [x, 12 - y, z];
let naht = null, sprung = null;
const ort = (t) => {
  const br = brustlage(t), hu = hueftlage(t), schulter = dreh(br, [5, 2, 0]);
  if (t < FREI) return alsOrt(unterHals(hals(t), br, hu));
  if (t < TREFFER) {
    naht ??= (() => { const b = brustlage(FREI); return minus(plus(hals(FREI), dreh(b, [5, 2, 0])), SCHULTER(FREI)); })();
    const s = plus(SCHULTER(t), naht.map((v) => v * (1 - stufe(t, FREI, FREI + 0.3))));
    const frei = alsOrt(unterHals(minus(s, schulter), br, hu));
    if (t < AB) return frei;
    // der Sprung endet genau dort, wo ihn der Sack trifft
    if (!sprung) { sprung = [0, 0, 0]; sprung = minus(gekippt(TREFFER), ort(TREFFER - 1 / HZ)); }
    return plus(frei, sprung.map((v) => v * stufe(t, AB, TREFFER)));
  }
  return t < WEG ? gekippt(t) : plus(AUF(t), minus(gekippt(WEG - 1 / HZ), AUF(WEG)).map((v) => v * (1 - stufe(t, WEG, WEG + 0.5))));
};
/** Sack in der Welt: [oberes Seilende, Ausschlag]. */
const seil = (t) => {
  if (t < FREI) return [seilAmKopf(t), winkelSack(t)];
  if (t < TREFFER) return [misch(seilAmKopf(FREI), SEIL, stufe(t, FREI, TREFFER)), AUSSCHLAG(t)[0]];
  return [SEIL, PRALL(t)[0]];
};
/** Lage des Sacks (Nullpunkt = Mitte). */
const sack = (t) => { const [p, w] = seil(t), r = drehx(-w); return { r, p: plus(p, dreh(r, [0, MITTE, 0])) }; };
/** Ein Glied, das zur Zeit t0 so in der Welt steht (r, p) und sich mit dem Sack mitbewegt. */
const mitSack = (t0, r, p) => { const s = sack(t0), zu = quer(s.r), rr = mal(zu, r), pp = dreh(zu, minus(p, s.p)); return (t) => { const j = sack(t); return { r: mal(j.r, rr), p: punkt(j, pp) }; }; };

const ZURUECK = winkel([0, -180, 0]), SCHENKEL = 6;
// linker Unterschenkel nach dem Treffer: in der Luft neben dem Sack; so hoch, dass das rechte Knie bei KNIE gerade den Boden berührt
const SEITLICH = 1.6, LANG_L = Math.sqrt(SCHENKEL ** 2 - SEITLICH ** 2);
const wadeL = (y) => mitSack(TREFFER, mal(ZURUECK, winkel([106, 0, 0])), [-4.7, y, -12.6]);
let WADE_L = null, WADE_R = null;
const kippe = (knie, x, lang, grad) => plus(knie, [x, -Math.cos(grad * RAD) * lang, Math.sin(grad * RAD) * lang]);
/** Hüfte nach dem Treffer: der Oberschenkel hängt am Knie, das der Sack hält. */
const gekippt = (t) => {
  const links = (y, z) => minus(kippe(wadeL(y)(z).p, SEITLICH, LANG_L, KIPPT_L(z)[0]), dreh(hueftlage(z), [1.9, 0, 0]));
  if (!WADE_L) {
    let y = 13;
    for (let n = 0; n < 4; n++) y += 21.2 - SCHENKEL - plus(links(y, KNIE), dreh(hueftlage(KNIE), [-1.9, 0, 0]))[1];
    WADE_L = wadeL(y); WADE_L.y = y;
    WADE_R = mitSack(KNIE, mal(ZURUECK, winkel([90, 0, 0])), plus(plus(links(y, KNIE), dreh(hueftlage(KNIE), [-1.9, 0, 0])), [0, SCHENKEL, 0]));
  }
  return alsOrt(t < KNIE ? links(WADE_L.y, t) : minus(kippe(WADE_R(t).p, 0, SCHENKEL, KIPPT_R(t)[0]), dreh(hueftlage(t), [-1.9, 0, 0])));
};
gekippt(TREFFER);
/** Unterarm, der dem Sack folgt (Drehung r und Suchraum zur Zeit von[1]): der Platz des Ellbogens, den die Schulter von t0 bis t1 am besten erreicht. */
const greifbar = (seite, r, t0, t1, von) => {
  const zeiten = [...Array(14)].map((_, i) => t0 + ((t1 - t0) * i) / 13), schulter = zeiten.map((t) => {
    const [x, h, z] = ort(t), br = brustlage(t);
    return plus(minus(minus([x, 12 - h, z], dreh(hueftlage(t), [0, 4, 0])), dreh(br, [0, 8, 0])), dreh(br, [5 * seite, 2, 0]));
  });
  const lang = Math.hypot(1, 4);
  let best = [Infinity];
  for (let x = von[0]; x <= von[0] + (von[2] ?? 4); x += 0.5) for (let y = -16; y <= 10; y += 0.5) for (let z = -22; z <= 6; z += 0.5) {
    const f = mitSack(von[1], r, [x, y, z]), e = Math.max(...zeiten.map((t, i) => Math.abs(Math.hypot(...minus(f(t).p, schulter[i])) - lang)));
    if (e < best[0]) best = [e, f, [x, y, z]];
  }
  if (process.env.PRUEFEN) console.log("  Ellbogen", seite, best[0].toFixed(1), best[2]);
  return best[1];
};
// linker Unterarm: hochgereckt, wenn der Sack oben hängt
const FAUST = greifbar(1, mal(ZURUECK, winkel([-158, 0, 10])), 2.46, NAH, [-3.8, 2.7, 0.4]);
/** Beim Umdrehen macht der Arm einen Bogen um den Kopf. */
const faustlage = (t) => { const f = FAUST(Math.min(t, TREFFER - 0.005)); return { r: f.r, p: plus(f.p, [1, 0, 2].map((v) => v * (1 - stufe(t, FREI + 0.04, 2.46)))) }; };
/** Vom Haken bis dahin fliegt die linke Faust aus der Deckung in der Welt hoch zum Seil: [Hand, wohin der Ellbogen zeigt (Brust), Anteil]. */
const HOCH_AB = 1.92;
const hochreissen = (t) => {
  const am = (z) => { const br = brustlage(z), n = hals(z); return { br, n, schulter: plus(n, dreh(br, [5, 2, 0])) }; };
  const ende = am(FREI), f = faustlage(FREI), d = minus(f.p, ende.schulter), arm = d.map((v) => (v * 4.1) / Math.hypot(...d)), jetzt = am(t), w = misch([stufe(t, HOCH_AB, FREI)], [(t - HOCH_AB) / (FREI - HOCH_AB)], 0.8)[0];
  const ziel = plus(plus(ende.schulter, arm), dreh(f.r, [0, 5, 0])), wache = plus(jetzt.n, dreh(jetzt.br, LINKSH(Math.min(t, FREI - 0.08))));
  // außen am Kopf vorbei, nicht hindurch
  return [plus(misch(wache, ziel, w), [4.6, -2.7, 6.4].map((v) => v * Math.sin(Math.PI * w) * (1.2 - w))), dreh(quer(jetzt.br), arm), w];
};
// rechter Unterarm im Absprung: der Ellbogen kommt von hinten hoch, die Faust fliegt über die Schulter – genau so weit, wie der Sack herumschwingt
const FAUST_R = greifbar(-1, mal(ZURUECK, winkel([-206, 0, -12])), NAH, TREFFER - 0.002, [6, TREFFER - 0.002]);


/** Wie genau eine Spur sein muss: ab der Zeit [t, Gewicht]. */
const stark = (liste) => (t) => liste.findLast(([ab]) => t >= ab - 1e-9)[1];
/** Steht ein Fuß, zeigt sein Knie in der Welt immer in dieselbe Richtung, auch wenn die Hüfte dreht – sonst wandert die Sohle; beim Umdrehen geht es mit der Hüfte. */
const KNIE_R = weg([[1.64, -0.8, 0, -0.7], [1.81, 0.6, 0, -0.8]]);
const knie = (t, hu) => (t > 2.35 ? {} : Object.fromEntries([["kr", KNIE_R(t), [-0.2, 0, -1], 2.1], ["kl", [0.2, 0, -1], [0.2, 0, -1], 2.25]].map(([k, fest, mit, ab]) => [k, misch(dreh(quer(hu), fest), mit, stufe(t, ab, ab + 0.1))])));
const { weltlage, bewegung } = spuren((t) => {
  const h = HUEFTE(t), br = brustlage(t), hu = hueftlage(t), rot = naechste(winkelAus(hu), [h[1], h[0], h[2]]);
  let [x, hoch, z] = ort(t);
  const fr = [FR(t)[0], HR(t)[0], FR(t)[1]], fl = [FL(t)[0], HL(t)[0], FL(t)[1]];
  if (t < AB || t > WEG + 0.7) hoch = Math.min(hoch, standhoehe(x, z, rot, [fr, fl], 0));
  const s = sack(t), faust = t < FREI, tail = winkelAus(mal(quer(hu), br));
  const kopf = t < FREI ? mal(quer(br), misch(winkel([0, 0, 0]), drehx(-winkelSack(t)), 1)) : mal(quer(br), welt(BLICK(t)));
  const boden = BODEN(t)[0], hoch_l = t > HOCH_AB && t < FREI ? hochreissen(t) : null;
  return {
    ort: [x, hoch, z], rot, taille: tail, kopf: winkelAus(kopf), fr, fl, flach: FLACH(t)[0], ...knie(t, hu),
    r: { hand: RECHTS(t), hin: RHIN(t), ...(boden ? { welt: BODEN_R(t), an: boden } : { welt: punkt(s, TREFF_R), an: faust ? KLEBT_R(t)[0] : 0 }) },
    l: { hand: LINKSH(t), hin: hoch_l ? misch(LHIN(t), hoch_l[1], hoch_l[2]) : LHIN(t), ...(hoch_l ? { welt: hoch_l[0], an: 1 } : boden ? { welt: BODEN_L(t), an: boden } : { welt: punkt(s, TREFF_L), an: faust ? KLEBT_L(t)[0] : 0 }) },
    fest: {
      left_arm: { ...faustlage(t), mit: (t < FREI ? 0 : 1) * (1 - stufe(t, NAH, NAH + 0.1)) },
      right_arm: { ...FAUST_R(Math.min(t, TREFFER - 0.002)), mit: stufe(t, NAH - 0.12, NAH - 0.01) * (1 - stufe(t, TREFFER, TREFFER + 0.08)) },
      left_leg: { ...WADE_L(Math.max(TREFFER, Math.min(t, KNIE - 0.002))), mit: stufe(t, TREFFER - 0.08, TREFFER) * (1 - stufe(t, KNIE, KNIE + 0.14)) },
      right_leg: { ...WADE_R(Math.max(KNIE, t)), mit: stufe(t, KNIE - 0.1, KNIE) * (1 - stufe(t, WEG, WEG + 0.16)) },
    },
  };
}, {
  head: stark([[0, 1], [DA - 0.02, 8], [LINKS1 - 0.13, 40], [1.74, 80], [1.9, 40], [FREI, 1], [TREFFER, 0.3]]),
  left_arm: stark([[0, 0.5], [0.8, 6], [0.85, 60], [0.94, 8], [1.24, 60], [1.34, 8], [1.6, 1], [1.93, 30], [2.1, 60], [FREI - 0.01, 500], [NAH + 0.01, 0.6], [LIEGT, 2], [WEG + 0.35, 0.5]]),
  right_arm: stark([[0, 1], [1.72, 14], [2.1, 1], [NAH - 0.02, 40], [TREFFER + 0.01, 1], [LIEGT, 2], [WEG - 0.1, 8], [WEG + 0.1, 5], [WEG + 0.35, 1]]),
  right_leg: stark([[0, 1.5], [0.42, 40], [0.82, 12], [1.5, 6], [1.64, 10], [1.79, 90], [2.1, 10], [2.34, 20], [2.6, 14], [2.5, 9], [AB, 0.6], [KNIE - 0.01, 30], [LIEGT + 0.1, 3], [WEG, 4], [WEG + 0.3, 5], [WEG + 0.7, 2]]),
  left_leg: stark([[0, 1.5], [0.42, 16], [0.82, 6], [1.3, 7], [1.7, 14], [1.8, 80], [2.0, 24], [2.25, 6], [2.5, 5], [AB, 1], [TREFFER - 0.01, 120], [KNIE, 0.6], [WEG + 0.1, 5], [WEG + 0.75, 2]]),
  body: stark([[0, 1], [0.36, 3], [1.76, 8], [2.0, 4], [TREFFER, 6], [LIEGT, 1]]),
});

// ------------------------------------------------------------------ Aufhängen in der Welt

/** Platz und Drehung am Glied für etwas, das zur Zeit t in der Welt die Lage { r, p } hat. */
const amGlied = (on, t, { r, p }) => {
  const g = weltlage(on, t), Q = quer(g.r);
  return { on, at: dreh(Q, minus(p, g.p)).map((v) => rund(v)), rot: winkelAus(mal(Q, r)).map((v) => rund(v, 1)) };
};
/** Der Sack am Glied `on`, richtig gestellt zur Zeit t (oder zwischen zwei Zeiten, Anteil der zweiten dahinter). Weiter als 32 Pixel darf keine Requisite vom Glied weg: hier steckt ein Teil des Wegs in einem leeren Oberteil. */
const sackAm = (on, t, parts) => {
  const [a, b] = (Array.isArray(t) ? t : [t, t]).slice(0, 2).map((z) => amGlied(on, z, sack(z))), h = { on }, f = t[2] ?? 0.5;
  const at = misch(a.at, b.at, f).map((v) => rund(v)), rot = misch(a.rot, naechste(b.rot, a.rot), f).map((v) => rund(v, 1));
  if (Math.max(...at.map(Math.abs)) < 30) return { ...h, at, rot, parts };
  return { ...h, at: at.map((v) => rund(v * 0.6)), rot, parts: [{ color: "#8e1f2a", at: dreh(quer(winkel(rot)), at.map((v) => v * 0.4)).map((v) => rund(v)), boxes: [], parts }] };
};

// ------------------------------------------------------------------ Texturen

/**
 * Netz über der Salami: Fäden mit Steigung 1:1 und zwei Bildpunkten Breite (hell, darunter dunkler), dadurch ohne Lücken. Die Rauten sind
 * 12 breit und laufen über alle acht Seiten durch (eine Seite ist 6 breit). Mitten in den Rauten liegen rosige Fettstücke.
 */
const FETT = [["55", "56", "65", "66"], ["57", "67", "66"], ["45", "55", "56", "46", "87"], ["56", "66", "76", "75"]];
const netz = (von) => [...Array(28)].map((_, v) => [...Array(6)].map((_, i) => {
  const u = von + i, a = u + v + 3, b = v - u + 63, l = a % 12, r = b % 12;
  if (l < 2 || r < 2) return l < 2 && r < 2 ? "K" : l === 0 || r === 0 ? "n" : "m";
  const raute = (Math.floor(a / 12) * 3 + Math.floor(b / 12)) % 4;
  if (FETT[raute].includes(`${l - 1}${r - 1}`)) return "f";
  if (l === 2 || r === 2) return "c";
  return "aaabaaab"[(u * 3 + v * 5) % 8];
}).join(""));
const ROT = { a: "#8e1f2a", b: "#982630", c: "#7e1823", d: "#64101b", e: "#b03a42", f: "#dd9684", n: "#f2d9c4", m: "#cda58e", K: "#fff0dc" };
const KNALLROT = { r: "#d8322e", o: "#ff9a4a", w: "#fff0dc" };
/** Stern mit acht Zacken, abwechselnd lang und kurz: innen creme, dann orange, roter Rand. */
const KNALLBILD = [...Array(23)].map((_, y) => [...Array(23)].map((_, x) => {
  const [a, b] = [x - 11, y - 11], w = ((Math.atan2(b, a) / RAD + 360 + 8) % 45) / 45, n = Math.floor((Math.atan2(b, a) / RAD + 360 + 8) / 45) % 2, r = Math.hypot(a, b);
  const zacke = Math.abs(w - 0.5) * 2, weit = (lang) => (n ? 7.8 : 11.6) * lang * (1 - zacke) + 4.2 * lang * zacke;
  return r > weit(1) ? "." : r > weit(0.78) ? "r" : r > weit(0.52) ? "o" : "w";
}).join(""));
const textures = {
  leer: bild({ a: "#8e1f2a" }, ["."], { fit: true }),
  netz_a: bild(ROT, netz(0), { fit: true }), netz_b: bild(ROT, netz(6), { fit: true }),
  kuppe: bild(ROT, ["bama", "abfm", "amab", "dcdc"], { fit: true }),
  seil: bild({ a: "#6b4630", b: "#8a5e40", c: "#4c2f20" }, ["ab", "bc", "ca"], { texel: 0.6 }),
  leder: bild({ a: "#d8322e", b: "#e5473b", c: "#c02729", d: "#9c1b24", h: "#ff8a6a" }, ["cabbac", "ahbbba", "abbbaa", "cabaac", "ccaacd", "dccccd"], { fit: true }),
  lederseite: bild({ a: "#c92c2b", b: "#d8322e", c: "#ad2026", d: "#8c1620" }, ["abba", "bbba", "abac", "cacd"], { fit: true }),
  binde: bild({ a: "#fff0dc", b: "#ecd3b8", c: "#d9b797" }, ["aaba", "bbcb", "abaa"], { fit: true }),
  scheibe: bild({ k: "#7e1823", r: "#b03a42", f: "#f2d9c4" }, [".kkk.", "krfrk", "kfrrk", "krrfk", ".kkk."], { fit: true }),
  knall_r: bild(KNALLROT, KNALLBILD.map((z) => z.slice(11)), { fit: true }), knall_l: bild(KNALLROT, KNALLBILD.map((z) => z.slice(0, 12)), { fit: true }),
};
const ALLE = ["front", "back", "left", "right", "top", "bottom"];
/** Nur diese Seiten zeichnen; was niemand sieht, ist durchsichtig und kostet nichts. */
const nur = (seiten, name) => Object.fromEntries(ALLE.flatMap((s) => (seiten.includes(s) ? (name ? [[s, name]] : []) : [[s, "leer"]])));

// ------------------------------------------------------------------ Riesensalami (Nullpunkt = Mitte, Seilende bei y −MITTE)

const W = Math.tan(22.5 * RAD);
/** Achteckige Säule um die y-Achse aus vier Würfeln. */
const saeule = (color, y, r, h, mehr = {}) => [0, 45].map((g) => teil(color, [um(0, y, 0, 2 * r, h, 2 * r * W), um(0, y, 0, 2 * r * W, h - 0.02, 2 * r)], { ...(g ? { rot: [0, g, 0] } : {}), ...mehr }));
const ring = (y, r = 4.62) => saeule("#f2d9c4", y, r, 0.75, { texture: { top: "leer", bottom: "leer" } });
const R = 4.4, LANG = 17.4;
const SALAMI = [
  teil("#6b4630", [[-0.6, -MITTE, -0.6, 1.2, 14.6, 1.2]], { texture: { ...nur(["front", "back", "left", "right"], "seil"), top: "seil" } }),
  // oben franst das Seil aus
  teil("#8a5e40", [um(0, -6.4, 0, 2, 1.5, 2), [-0.75, -MITTE - 1.5, -0.2, 0.45, 2.4, 0.45], [0.3, -MITTE - 2.3, 0.2, 0.45, 3, 0.45], [0.1, -MITTE - 1, -0.7, 0.45, 2, 0.45]]),
  teil("#8e1f2a", [um(0, 7, 0, 2 * R, LANG, 2 * R * W)], { texture: nur(["left", "right"], "netz_a") }),
  teil("#8e1f2a", [um(0, 7, 0, 2 * R * W, LANG, 2 * R)], { texture: nur(["front", "back"], "netz_a") }),
  teil("#8e1f2a", [um(0, 7, 0, 2 * R, LANG, 2 * R * W)], { rot: [0, 45, 0], texture: nur(["left", "right"], "netz_b") }),
  teil("#8e1f2a", [um(0, 7, 0, 2 * R * W, LANG, 2 * R)], { rot: [0, 45, 0], texture: nur(["front", "back"], "netz_b") }),
  ...saeule("#7e1823", 7, R - 0.03, LANG - 0.02, { texture: nur(["top", "bottom"]) }),
  ...saeule("#8e1f2a", -2.4, 3.3, 1.6, { texture: { all: "kuppe", bottom: "leer" } }), ...saeule("#7e1823", -3.8, 1.9, 1.4, { texture: { bottom: "leer" } }),
  ...saeule("#8e1f2a", 16.4, 3.3, 1.6, { texture: { all: "kuppe", top: "leer" } }), ...saeule("#7e1823", 17.7, 1.9, 1.2, { texture: { top: "leer" } }),
  teil("#f2d9c4", [um(0, -5, 0, 2.6, 1.2, 2.6), um(0, 18.7, 0, 1.6, 1, 1.6), um(0, 19.4, 0, 2.4, 0.7, 2.4)]),
  ...ring(0.4), ...ring(7), ...ring(13.6),
  teil("#fff0dc", [um(0, 1.9, 0, 0.3, 2.8, 2.2)], { at: [2.4, -4.4, -1.2], rot: [0, 0, -34], texture: "binde" }),
];

/** Wischspur des Rückschlags: Bögen um das obere Seilende auf der Seite, von der der Sack kommt. */
const bogen = (s, xs, dick, farben, start) => farben.map((f, i) => { const w = start + i * 11, l = s * 11.6 * RAD, d = dick * (1 - i * 0.24); return teil(f, xs.map((x) => um(x, 0, 0, d, d, l)), { at: [0, rund(s * Math.cos(w * RAD) - MITTE), rund(-s * Math.sin(w * RAD))], rot: [-w, 0, 0] }); });
const WISCH = [...bogen(34, [0], 1.5, ["#fff0dc", "#ff9a4a", "#d8322e"], 14), ...bogen(26, [-3.2, 3.2], 1.3, ["#fff0dc", "#ff9a4a", "#d8322e"], 15)];

/** Zackiger Knall zwischen Sack und Rücken: zwei halbe Sterne, die schräg am Sack vorbei nach hinten stehen – so ist er von hinten, vorn und der Seite ein Stern. */
const zacken = (at) => [
  teil("#ff9a4a", [[0, -15.5, 0, 15.5, 31, 0.4]], { rot: [0, 38, 0], texture: { ...nur([]), front: "knall_r", back: "knall_l" }, at }),
  teil("#ff9a4a", [[-15.5, -15.5, 0, 15.5, 31, 0.4]], { rot: [0, -38, 0], texture: { ...nur([]), front: "knall_l", back: "knall_r" }, at }),
];

// ------------------------------------------------------------------ Boxhandschuhe (Nullpunkt = Schulter, s = Seite der Hand)

const HAND = (s) => [
  teil("#fff0dc", [um(s, 6.5, 0, 4.9, 2.2, 4.9)], { texture: { all: "binde", bottom: "leer" } }),
  teil("#9c1b24", [um(s, 7.9, 0, 5.3, 0.9, 5.3)]),
  teil("#d8322e", [um(s, 10.9, 0, 6.6, 4, 4.8), um(s, 10.9, 0, 4.8, 4, 6.6), um(s, 11, 0, 5.4, 5.8, 5.4)], { texture: { all: "leder", top: "lederseite", bottom: "lederseite" } }),
  teil("#c02729", [um(0, 0, 0, 2, 3.4, 2.4)], { at: [s - s * 3.3, 10, -1.5], rot: [10, 0, s * 12], texture: "lederseite" }),
  teil("#fff0dc", [um(s, 9, -2.75, 2.6, 0.35, 0.3), um(s, 9, 2.75, 2.6, 0.35, 0.3)]),
  teil("#b03a42", [um(s, 11, -3.36, 3, 3, 0.16)], { texture: nur(["front"], "scheibe") }),
];

// ------------------------------------------------------------------ Sternchen: ein Kranz, der waagerecht über dem liegenden Kopf steht

const STERNE = [...Array(5)].map((_, i) => {
  const w = i * 72 * RAD, r = 9.4;
  // vier spitze Zacken (zur Spitze hin schmaler), ein Karo als Leib, ein heller Kern, der vorn und hinten heraussteht
  return { at: [rund(Math.sin(w) * r), i % 2 ? -1.2 : 0.9, rund(Math.cos(w) * r)], rot: [0, i * 72, i % 2 ? 12 : -12], parts: [
    teil("#ff9a4a", [um(0, 0, 0, 6.8, 0.9, 1.1), um(0, 0, 0, 0.9, 6.8, 1.1), um(0, 0, 0, 4.6, 1.7, 1.3), um(0, 0, 0, 1.7, 4.6, 1.3)]),
    teil("#ff9a4a", [um(0, 0, 0, 2.3, 2.3, 1.4)], { rot: [0, 0, 45] }),
    teil("#ffd89c", [um(0, 0, 0, 1.5, 1.5, 1.9)], { rot: [0, 0, 45] }),
  ] };
});
const sterne = () => { const t = STERN + 0.41; return { ...amGlied("head", t, { r: winkel([0, 0, 0]), p: plus(punkt(weltlage("head", t), [0, -4, 0]), [0, -10.8, 0]) }), parts: STERNE }; };

const salami_boxing = {
  id: "salami_boxing", names: { en_us: "Salami Punching Bag", de_de: "Salami-Boxsack" }, duration: DAUER, icon: 1.5, reward: "salami_salami_boxing",
  ...bewegung, textures,
  props: [
    { on: "right_arm", from: DA - 0.02, to: WEG, parts: HAND(-1) }, { on: "left_arm", from: DA - 0.02, to: WEG, parts: HAND(1) },
    { ...sackAm("head", [1.3, 1.88], SALAMI), from: DA, to: FREI },
    { ...sackAm("left_arm", [FREI, 2.7, 0.4], SALAMI), from: FREI, to: NAH },
    { ...sackAm("right_arm", 3.19, [...SALAMI, ...WISCH]), from: NAH, to: TREFFER },
    { ...sackAm("left_leg", TREFFER + 0.08, [...SALAMI, ...zacken([0, 3, 5.2])]), from: TREFFER, to: KNIE },
    { ...sackAm("right_leg", KNIE + 0.05, SALAMI), from: KNIE, to: WEG },
    { ...sterne(), from: STERN, to: WEG },
  ],
  particles: [
    { kind: "spark", from: LINKS1, to: LINKS1 + 0.14, on: "left_arm", at: [1, 14, 0], rate: 40, spread: 2 },
    { kind: "spark", from: LINKS2, to: LINKS2 + 0.18, on: "left_arm", at: [1, 14, 0], rate: 40, spread: 4 },
    { kind: "spark", from: HAKEN, to: HAKEN + 0.18, on: "right_arm", at: [-1, 14, 0], rate: 40, spread: 9 },
    { kind: "flame", from: HAKEN + 0.02, to: 2.16, on: "right_arm", at: [-1, 14, 0], rate: 40, spread: 5 },
    { kind: "spark", from: TREFFER, to: TREFFER + 0.22, at: [0, 5, 3], rate: 40, spread: 9 },
    { kind: "spark", from: WEG - 0.08, to: WEG + 0.1, on: "right_leg", at: amGlied("right_leg", WEG - 0.02, sack(WEG)).at.map((v) => rund(Math.max(-32, Math.min(32, v)))), rate: 40, spread: 9 },
  ],
  sounds: [
    { t: DA - 0.02, sound: "bell" }, { t: LINKS1, sound: "snow" }, { t: LINKS2, sound: "snow" }, { t: HAKEN, sound: "boom" },
    { t: AB, sound: "whoosh" }, { t: TREFFER, sound: "boom" }, { t: STERN, sound: "chime" }, { t: WEG, sound: "pop" },
  ],
};
export default [salami_boxing];
