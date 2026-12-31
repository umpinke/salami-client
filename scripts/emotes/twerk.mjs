/**
 * Twerk nach der Player Animation Library (MIT, © 2025 ZigyTheBird, vorlagen/twerk.pal.json, Lizenz in vorlagen/LIZENZEN.md).
 * Aus der Vorlage kommen Takt (0,4 s je Wackler), das feine Auf und Ab der Hüfte, das Zittern des Rumpfs, die breiten Fußpunkte und die
 * Hände an den Knien. Dort ist der Körper steif und die Glieder lösen sich ab; hier steckt dieselbe Bewegung in Gelenken: Das Becken
 * kippt gegen die ruhige Brust (Taille), die Knie federn, die Sohlen stehen. Acht Schläge sind eine Schleife: vier Wackler rechts und
 * links, tief in die Hocke – die rechte Hand schwingt ein Lasso –, der große Wackler, drei schnelle hinterher und eine kurze Pause.
 * Der Kopf braucht zwei Schleifen: einmal zum Zuschauer, einmal nach hinten zum eigenen Po.
 */
import { readFileSync } from "node:fs";
import { biegung, dreh, glied, greife, mal, punkt, taille, um, winkel, winkelAus } from "./gelenk.mjs";
import { gliedspur, leser, rund, spur, stehe } from "./dance.mjs";
import { figur } from "./werkzeug.mjs";

const VORLAGE = JSON.parse(readFileSync(new URL("./vorlagen/twerk.pal.json", import.meta.url), "utf8")).emote;
const GRAD = 180 / Math.PI;
const RUNDE = (VORLAGE.endTick - VORLAGE.returnTick) / 20;
const grad = (teil) => [teil.pitch ?? 0, teil.yaw ?? 0, teil.roll ?? 0].map((w) => w * GRAD);
const ende = (teil, lang) => { const v = dreh(winkel(grad(teil)), [0, lang, 0]); return [teil.x ?? 0, teil.y ?? 0, teil.z ?? 0].map((w, i) => w + v[i]); };

/** Ein Wackler der Vorlage: Zeit, Hüfte, Neigung und Rollen des Rumpfs. */
const wackler = VORLAGE.moves.filter((m) => m.tick >= VORLAGE.returnTick && m.tick <= VORLAGE.endTick)
  .map((m) => ({ t: (m.tick - VORLAGE.returnTick) / 20, huefte: ende(m.torso, 12), rumpf: grad(m.torso), fuss: ende(m.leftLeg, 12) }));
const mittel = (lesen) => wackler.reduce((n, w) => n + lesen(w), 0) / wackler.length;
const NEIGUNG = mittel((w) => w.rumpf[0]), BREIT = mittel((w) => w.fuss[0]), HOCH = mittel((w) => w.huefte[1]);
/** Zwischen den Bildern der Vorlage weich weiter, im Kreis (Catmull-Rom); das Bild am Ende ist das erste. */
function vorlageBei(t) {
  const n = wackler.length, zeit = (i) => wackler[((i % n) + n) % n].t + RUNDE * Math.floor(i / n), w = (i) => wackler[((i % n) + n) % n];
  let i = n - 1;
  while (i > 0 && zeit(i) > t) i--;
  const f = (t - zeit(i)) / (zeit(i + 1) - zeit(i));
  const weich = (lesen) => {
    const [p, a, b, q] = [-1, 0, 1, 2].map((k) => lesen(w(i + k))), dt = zeit(i + 1) - zeit(i);
    const ma = ((b - p) / (zeit(i + 1) - zeit(i - 1))) * dt, mb = ((q - a) / (zeit(i + 2) - zeit(i))) * dt;
    return a + ma * f + (3 * (b - a) - 2 * ma - mb) * f * f + (2 * (a - b) + ma + mb) * f ** 3;
  };
  return { huefte: [0, 1, 2].map((k) => weich((x) => x.huefte[k])), rumpf: [0, 1, 2].map((k) => weich((x) => x.rumpf[k])) };
}

// ------------------------------------------------------------------ Choreografie

const TAKT = 8 * RUNDE, HERTZ = 60, RAD = Math.PI / 180;
const weich = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : (1 - Math.cos(Math.PI * f)) / 2);
/** Zwischen −TAKT/2 und TAKT/2 – so weit ist t von `mitte` weg, im Kreis. */
const abstand = (t, mitte) => ((((t - mitte + TAKT / 2) % TAKT) + TAKT) % TAKT) - TAKT / 2;
/** Buckel: steigt in `auf` Sekunden, bleibt `halt` oben, fällt in `ab` Sekunden. */
const buckel = (t, mitte, auf, ab, halt = 0) => { const d = abstand(t, mitte); return d < 0 ? weich(1 + d / auf) : weich(1 - (d - halt) / ab); };
/** Die Wackler: [Höhepunkt, Stärke, Seite (−1 rechts), Anlauf, Rückweg, oben halten]. */
const WACKLER = [
  [0.14, 0.7, -1, 0.13, 0.23], [0.54, 0.82, 1, 0.13, 0.23], [0.94, 0.95, -1, 0.13, 0.23], [1.34, 1.08, 1, 0.13, 0.24],
  [2.14, 1.2, -1, 0.2, 0.2, 0.06], [2.52, 0.6, 1, 0.1, 0.1], [2.72, 0.55, -1, 0.1, 0.1], [2.92, 0.45, 1, 0.1, 0.12],
];
const raus = (t) => WACKLER.reduce((n, [m, stark, , auf, ab, halt]) => n + stark * buckel(t, m, auf, ab, halt), 0);
const seitlich = (t) => WACKLER.reduce((n, [m, stark, seite, auf, ab, halt]) => n + seite * stark * buckel(t, m, auf, ab, halt), 0);
/** Tief in die Hocke vor dem großen Wackler. */
const hocke = (t) => buckel(t, 1.84, 0.3, 0.2);
/** Die rechte Hand ist nicht am Knie, sondern über dem Kopf. */
const lasso = (t) => buckel(t, 1.92, 0.32, 0.32, 0.8);

/** Die ganze Figur steht schräg: So schaut die Hüfte auch von vorn neben der Brust hervor. */
const SCHRAEG = -52, schraeg = winkel([0, SCHRAEG, 0]), quer = (x, y, z) => dreh(schraeg, [x, y, z]);
const drehungen = (w) => w.map((v) => rund(v));
const punkteAn = (w) => { const r = winkel(w.slice(-3)); return [...dreh(r, [0, -8, 0]), ...dreh(r, [0, 0, -8])]; };

/**
 * Die Hüfte folgt aus den Beinen: Unterschenkel fast senkrecht (die Sohle steht flach), der Oberschenkel klappt. `ruhe` liegt
 * zwischen den Wacklern, `oben` auf dem Höhepunkt, `unten` in der Hocke – je [Unterschenkel nach vorn, Oberschenkel nach hinten] in Grad.
 */
const RUHE = [15, 64], OBEN = [-3, 42], UNTEN = [22, 77];
const beine = (r, h) => RUHE.map((v, i) => v + (OBEN[i] - v) * r + (UNTEN[i] - v) * h);
const takte = Array.from({ length: Math.round(TAKT * HERTZ) }, (_, i) => {
  const t = i / HERTZ, w = vorlageBei(t % RUNDE), r = raus(t), s = seitlich(t), h = hocke(t);
  const [unter, ober] = beine(r, h).map((v) => v * RAD), fein = 0.25;
  return {
    t, w, h,
    huefte: [s * 2.4, 12 - 6 * (Math.cos(unter) + Math.cos(ober)) + fein * (w.huefte[1] - HOCH), 6 * (Math.sin(ober) - Math.sin(unter))],
    becken: [28 + 41 * r - 14 * h + 0.35 * (w.rumpf[0] - NEIGUNG), s * 5, -s * 20 + 0.4 * w.rumpf[2]],
    // Schultern und Kopf bleiben fast auf der Stelle, während der Po hüpft: Je höher die Hüfte, desto flacher die Brust
    brust: [47 + (9 - 6 * lasso(t)) * raus(t - 0.03) + 4 * hocke(t - 0.04) - 6 * lasso(t), -seitlich(t - 0.05) * 6 + 9 + 6 * lasso(t), seitlich(t - 0.05) * 7 - 2 + 15 * lasso(t)],
  };
});

const body = spur(TAKT, takte.map((x) => {
  const [px, , pz] = quer(x.huefte[0], 0, x.huefte[2]);
  return { w: [px, x.huefte[1], pz, ...winkelAus(mal(schraeg, winkel(x.becken)))] };
}), (w) => [...w.slice(0, 3), ...punkteAn(w)], (w) => ({ pos: w.slice(0, 3).map((v) => rund(v, 2)), rot: drehungen(w.slice(3)) }));
const waist = spur(TAKT, takte.map((x) => ({ w: winkelAus(mal(um(winkel(x.becken)), winkel(x.brust))) })), punkteAn, (w) => ({ rot: drehungen(w) }));

// Füße und Hände rechnen mit den fertigen Spuren von Figur und Taille: Die Sohlen stehen, die Hände liegen auf den Knien und gehen mit
const figurBei = leser(body, (k) => [...k.pos, ...k.rot]), tailleBei = leser(waist, (k) => k.rot);
const lage = takte.map((x) => { const w = figurBei(x.t); return { ...x, pos: w.slice(0, 3), r: winkel(w.slice(3)), oben: taille(tailleBei(x.t)).haupt }; });
/**
 * Gliederspur mit nachgezogenen Werten: `gliedspur` wählt nur die Zeitpunkte. Hier rücken die Winkel jedes Schlüsselbilds noch so
 * lange, bis Sohle oder Hand auch zwischen den Bildern am wenigsten vom Ziel abweicht – sonst rutscht der Fuß um einen halben Pixel.
 */
function gliedGenau(name, soll) {
  const roh = gliedspur(name, TAKT, soll), punkte = name.endsWith("leg") ? [[0, 12, 0], [0, 6, 0]] : [[name === "right_arm" ? -1 : 1, 9, 0], [0, 4, 0]];
  const orte = (rot, bieg) => { const { haupt } = glied(name, rot, bieg); return punkte.map((v) => punkt(haupt, v)); };
  const ziel = soll.map(({ rot, grad }) => orte(rot, biegung(name, grad))), n = roh.keys.length;
  const werte = roh.keys.map((k) => [...k.rot, Math.min(128, k.bend ?? 0)]), stelle = roh.keys.map((k) => Math.round(k.t * HERTZ));
  const weg = { sine: weich, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3 };
  /** Fehler auf dem Stück nach Schlüsselbild i. */
  const fehler = (i) => {
    const a = werte[i], b = werte[(i + 1) % n], von = stelle[i], bis = i + 1 < n ? stelle[i + 1] : stelle[0] + soll.length;
    let summe = 0;
    for (let k = von; k < bis; k++) {
      const f = weg[roh.keys[i].curve ?? "sine"]((k - von) / (bis - von)), w = a.map((v, j) => v + (b[j] - v) * f), [ende, mitte] = orte(w.slice(0, 3), biegung(name, w[3])), [e, m] = ziel[k % soll.length];
      const d = ende.reduce((x, v, j) => x + (v - e[j]) ** 2, 0);
      summe += d + 6 * d * d + 0.15 * mitte.reduce((x, v, j) => x + (v - m[j]) ** 2, 0);
    }
    return summe;
  };
  for (const schritt of [2, 1, 0.5, 0.2, 0.1]) for (let runde = 0; runde < 12; runde++) {
    let neu = false;
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) for (const d of [schritt, -schritt]) {
      const davor = (i + n - 1) % n, alt = fehler(davor) + fehler(i);
      werte[i][j] += d;
      if (werte[i][3] >= 0 && werte[i][3] <= 128 && fehler(davor) + fehler(i) < alt - 1e-6) neu = true; else werte[i][j] -= d;
    }
    if (!neu) break;
  }
  return { ...roh, keys: roh.keys.map((k, i) => ({ ...k, rot: drehungen(werte[i].slice(0, 3)), bend: rund(werte[i][3]) })) };
}
const bein = (name, seite) => gliedGenau(name, lage.map((x) => {
  const [fx, , fz] = quer(seite * BREIT, 0, 0);
  const da = stehe(name, x.pos, x.r, [fx, fz, 0], dreh(um(winkel(x.becken)), [seite * 0.45, 0, -1]));
  // zu kurz? Dann hebt der Fuß ab, ohne dass es jemand merkt
  const { haupt } = glied(name, da.rot, biegung(name, da.grad)), [x0, , z0] = dreh(x.r, punkt(haupt, [0, 12, 0]).map((v, i) => v - [0, 12, 0][i])).map((v, i) => v + x.pos[i]);
  if (Math.hypot(x0 - fx, z0 - fz) > 0.5) console.warn(`  ${name} bei ${x.t.toFixed(2)} s: Bein zu kurz`);
  return da;
}));
const right_leg = bein("right_leg", -1), left_leg = bein("left_leg", 1);

/** Hand am Knie, im Raum der Figur. */
const amKnie = (beinName, spurBein) => {
  const beinBei = leser(spurBein, (k) => [...k.rot, ...biegung(beinName, k.bend)]);
  return (x, weg) => { const w = beinBei(x.t), knie = punkt(glied(beinName, w.slice(0, 3), w.slice(3)).haupt, [0, 6, -2]); return knie.map((v, i) => v + dreh(um(x.r), quer(...weg))[i]); };
};
const inBrust = (x, ziel) => dreh(um(x.oben.r), ziel.map((v, i) => v - x.oben.p[i]));
/** Richtung im Raum der schrägen Figur → Raum der Brust. */
const richtung = (x, v) => dreh(um(x.oben.r), dreh(um(x.r), quer(...v)));
const rechtsAmKnie = amKnie("right_leg", right_leg), linksAmKnie = amKnie("left_leg", left_leg);
const left_arm = gliedGenau("left_arm", lage.map((x) => greife("left_arm", inBrust(x, linksAmKnie(x, [1.6, -2.2, -2])), richtung(x, [1, -0.2, 0.5]))));
const right_arm = gliedGenau("right_arm", lage.map((x) => {
  const f = lasso(x.t), knie = inBrust(x, rechtsAmKnie(x, [-2.4, -2.5, -1.8])), g = Math.max(0, Math.min(1, (x.t - 1.92) / (2 * RUNDE))), rund = 4 * Math.PI * (0.6 * g + 0.4 * weich(g));
  // der Kreis liegt waagerecht über dem Scheitel, der Arm ist dabei fast gestreckt
  const kreis = [-1.8 + 2.6 * Math.cos(rund), -8.3, 0.4 + 2.6 * Math.sin(rund)], lang = Math.min(1, 8.9 / Math.hypot(...kreis));
  const oben = richtung(x, kreis.map((v) => v * lang)).map((v, i) => v + [-5, 2, 0][i]);
  const bogen = richtung(x, [-3.5, 0, 0]).map((v) => v * Math.sin(Math.PI * f));
  return greife("right_arm", knie.map((v, i) => v + (oben[i] - v) * f + bogen[i]), richtung(x, [-0.7 - 0.3 * f, 0.5 * f, 1 - 0.5 * f]));
}));

/** Kopf aufrecht trotz gebeugter Brust, [nicken, drehen, neigen] gegenüber der schrägen Figur; der Zuschauer steht bei −SCHRAEG. */
const blick = (nick, gier, neig) => winkelAus(mal(um(winkel([50, 6, -2])), mal(winkel([0, gier, 0]), mal(winkel([nick, 0, 0]), winkel([0, 0, neig])))));
const { tracks: { head } } = figur({
  takt: 2 * TAKT, kopfBasis: "none",
  kopf: [
    [0, ...blick(0, 50, -5)], [0.4, ...blick(3, 48, 5)], [0.8, ...blick(0, 50, -5)], [1.2, ...blick(3, 48, 5)], [1.75, ...blick(12, 44, 0)], [2.1, ...blick(-8, 52, -6)], [2.5, ...blick(0, 52, 4)], [2.75, ...blick(-12, 50, 0)], [2.95, ...blick(8, 50, 0)],
    [3.2, ...blick(0, 54, 0)], [3.5, ...blick(10, 84, 0)], [3.72, ...blick(18, 100, 0)], [3.98, ...blick(15, 100, 0)], [4.14, ...blick(-4, 52, -4)], [4.36, ...blick(-2, 52, -4)], [4.54, ...blick(18, 100, 0)], [4.76, ...blick(14, 96, 0)], [5.0, ...blick(12, 50, 0)], [5.3, ...blick(-8, 52, 6)], [5.7, ...blick(0, 52, 2)], [5.95, ...blick(-12, 50, 0)], [6.15, ...blick(8, 50, 0)],
  ],
  feder: { kopf: [3.8, 0.6] },
});
const twerk = {
  id: "twerk", names: { en_us: "Twerk", de_de: "Twerk" }, loop: true, icon: 5.36, reward: "salami_twerk",
  tracks: { head, right_arm, left_arm, right_leg, left_leg }, waist, body,
  particles: [{ kind: "note", on: "head", at: [0, -11, 0], rate: 2, spread: 9 }],
};
export default [twerk];
