/**
 * Werkzeug für Emotes: aus wenigen Haltungen wird eine Bewegung mit Gewicht. Man schreibt Schlüsselhaltungen für Rumpf,
 * Kopf, Arme und Füße; das Werkzeug lässt die Glieder federnd nachziehen, hält die Füße am Boden (die Beine richten sich
 * nach Fußpunkten, die Hüfte nach den Beinen) und legt am Ende höchstens 32 Schlüsselbilder je Spur durch das Ergebnis.
 *
 * Maße wie im Modell (Pixel, Grad, x+ links vom Spieler, z− vorn), nur die Höhe `y` der Figur zählt hier nach OBEN.
 *
 *   figur({ dauer: 2.2 | takt: 1.2 (Schleife) | lang: 15 (Schleife, nicht wiederholt),
 *     rumpf: [[t, x, y, z, rx, ry, rz, kurve]],  Drehung um die Hüfte. y = null: am Boden, Zahl: Hüfte so hoch über dem Stand
 *     hoehe: [[t, y, kurve]],                    nur die Höhe, wenn sie eine andere Kurve braucht als die Drehung (Salto)
 *     kopf | ra | la: [[t, x, y, z, kurve]],     rechter und linker Arm
 *     fr | fl: [[t, dx, dz, kurve]],             Fußpunkt rechts/links, verschoben gegenüber dem Stand (in der Welt)
 *     rb | lb: [[t, x, y, z, kurve]],            statt fr/fl: Bein als Drehung wie im Format
 *
 *     Gelenke (alles Weitere geht nur mit Spielen, die sie können; ältere zeigen gestreckte Glieder):
 *     taille: [[t, x, y, z, kurve]],             Brust, Kopf und Arme gegen die Hüfte (höchstens 100/45/60 Grad)
 *     re | le: [[t, grad, richtung, kurve]],     Ellbogen zu ra/la: 0–130 Grad; Richtung 0 = Unterarm nach vorn, 90 = zur Mitte
 *     rk | lk: [[t, grad, richtung, kurve]],     Knie zu rb/lb: 0–130 Grad; Richtung 0 = Unterschenkel nach hinten
 *     rh | lh: [[t, x, y, z, kurve]],            statt ra/la: Punkt, an dem die HAND ist – im Raum der Brust (Hals = 0, Schultern bei x ∓5 y 2,
 *                                                Taille y 8), Arm und Ellbogen ergeben sich. `ausHand: { rh: "welt" }`: Punkt im Raum (Boden y 24)
 *     rhin | lhin: [[t, x, y, z, kurve]],        wohin dabei der Ellbogen zeigt; ohne: nach außen, unten, hinten
 *     tief: [[t, px, kurve]],                    so weit sinkt die Hüfte unter den Stand: die Knie beugen sich, die Füße bleiben stehen
 *     hr | hl: [[t, px, kurve]],                 Fuß rechts/links angehoben; tief: [[0, 0]] genügt, damit fr/fl mit Knien gerechnet werden
 *     krhin | klhin: [[t, x, y, z, kurve]],      wohin das Knie zeigt; ohne: nach vorn und ein wenig nach außen
 *
 *     feder: { ra: [4, 0.5] },                   Frequenz (Hz) und Dämpfung (1 = kein Überschwingen); false = keine
 *     dazu: { ra: (t) => [x, y, z] },            kommt nach der Feder obendrauf (Zittern, Pendeln)
 *     weicherAnfang: true,                      das erste Schlüsselbild kommt ohne `curve` aus
 *     pivot, kopfBasis, boden: "beine" | "alles" | false, genau: { ra: 1 } })
 */
import { biegeDrehung, biegung, dann, dreh, glied, gliedNetz, greife, KOPF, knickpunkt, lage, LEIB, mal as matmal, punkt, taille, TEILE, um as gegen, winkel } from "./gelenk.mjs";

const RAD = Math.PI / 180;
const HERTZ = 120;
export const PI2 = Math.PI * 2;
const runden = (v, n) => { const r = Math.round(v * 10 ** n) / 10 ** n; return r === 0 ? 0 : r; };
const mische = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

// ------------------------------------------------------------------ Kurven

/** Wege des Emote-Formats – dieselben Formeln wie `curveAt` im Launcher und `Emote.Curve` im Spiel. */
const FORMAT = {
  sine: (f) => (1 - Math.cos(Math.PI * f)) / 2,
  linear: (f) => f,
  in: (f) => f ** 3,
  out: (f) => 1 - (1 - f) ** 3,
};
/** Nur zum Schreiben: Wurfbahn (hoch, fall), hartes Umschalten (hart), Überschwingen (ueber). */
const KURVEN = {
  ...FORMAT,
  hoch: (f) => 1 - (1 - f) ** 2,
  fall: (f) => f * f,
  hart: (f) => (f < 1 ? 0 : 1),
  ueber: (f) => 1 + 2.70158 * (f - 1) ** 3 + 1.70158 * (f - 1) ** 2,
};

/** Wert einer Schlüsselliste [[t, …werte, kurve?]] zur Zeit t; mit `takt` läuft sie im Kreis. */
function lies(liste, breite, t, takt) {
  const wert = (k) => k.slice(1, 1 + breite);
  const kurve = (k) => KURVEN[k[1 + breite] ?? "sine"];
  if (liste.length === 1) return wert(liste[0]);
  if (takt) {
    t = ((t % takt) + takt) % takt;
    let n = liste.findIndex((k) => k[0] > t);
    if (n < 0) n = liste.length;
    const a = liste[(n - 1 + liste.length) % liste.length], b = liste[n % liste.length];
    const ta = n === 0 ? a[0] - takt : a[0], tb = n === liste.length ? b[0] + takt : b[0];
    return mische(wert(a), wert(b), kurve(a)((t - ta) / (tb - ta)));
  }
  if (t <= liste[0][0]) return wert(liste[0]);
  if (t >= liste.at(-1)[0]) return wert(liste.at(-1));
  const n = liste.findIndex((k) => k[0] > t), a = liste[n - 1], b = liste[n];
  return mische(wert(a), wert(b), kurve(a)((t - a[0]) / (b[0] - a[0])));
}

// ------------------------------------------------------------------ Raum

/** Drehung wie im Spiel: erst x, dann y, dann z. */
function matrix([x, y, z]) {
  const [a, b, c] = [x * RAD, y * RAD, z * RAD];
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
}
const mal = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const zurueck = (m, [x, y, z]) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];

const GELENKE = { ra: "right_arm", la: "left_arm", rb: "right_leg", lb: "left_leg" };
const GELENK = { kopf: [0, 0, 0], ra: [-5, 2, 0], la: [5, 2, 0], rb: [-1.9, 12, 0], lb: [1.9, 12, 0], leib: [0, 0, 0] };
const WUERFEL = { kopf: [-4, -8, -4, 4, 0, 4], ra: [-3, -2, -2, 1, 10, 2], la: [-1, -2, -2, 3, 10, 2], rb: [-2, 0, -2, 2, 12, 2], lb: [-2, 0, -2, 2, 12, 2], leib: [-4, 0, -2, 4, 12, 2] };

/** Tiefster Punkt der genannten Körperteile (y im Modell, 24 = Boden), ohne die Verschiebung der Figur. */
function tiefster(haltung, teile, pivot) {
  const m = matrix(haltung.rumpf.slice(3));
  let tief = -Infinity;
  for (const teil of teile) {
    const w = WUERFEL[teil], g = GELENK[teil], glied = matrix(haltung[teil] ?? [0, 0, 0]);
    for (let i = 0; i < 8; i++) {
      const p = mal(glied, [w[i & 1 ? 3 : 0], w[i & 2 ? 4 : 1], w[i & 4 ? 5 : 2]]);
      tief = Math.max(tief, mal(m, [p[0] + g[0], p[1] + g[1] - pivot, p[2] + g[2]])[1] + pivot);
    }
  }
  return tief;
}

/** Lage eines Körperteils im Modell, ohne die Bewegung der ganzen Figur. */
function teillage(haltung, teil) {
  const oben = haltung.taille && teil !== "rb" && teil !== "lb" ? taille(haltung.taille) : null;
  if (teil === "leib") return { haupt: oben?.haupt ?? lage(), neben: oben?.neben };
  if (teil === "kopf") return { haupt: dann(oben?.haupt ?? lage(), lage(winkel(haltung.kopf ?? [0, 0, 0]))) };
  const { haupt, neben } = glied(GELENKE[teil], haltung[teil] ?? [0, 0, 0], haltung.bieg?.[teil]);
  return { haupt: oben ? dann(oben.haupt, haupt) : haupt, neben };
}

/** Tiefster Punkt wie `tiefster`, mit Gelenken. */
function tiefsterGebogen(haltung, teile, pivot) {
  const ganz = lage(winkel(haltung.rumpf.slice(3)));
  let tief = -Infinity;
  const nimm = (v) => { tief = Math.max(tief, punkt(ganz, [v[0], v[1] - pivot, v[2]])[1] + pivot); };
  for (const teil of teile) {
    const { haupt, neben } = teillage(haltung, teil), name = GELENKE[teil];
    if (name) {
      for (const f of gliedNetz(TEILE[name].wuerfel, knickpunkt(name), biegeDrehung(haltung.bieg?.[teil] ?? [0, 0]))) for (const e of f.ecken) nimm(punkt(haupt, e));
      continue;
    }
    const w = teil === "kopf" ? KOPF : LEIB;
    for (let i = 0; i < 8; i++) {
      const v = [w[i & 1 ? 3 : 0], w[i & 2 ? 4 : 1], w[i & 4 ? 5 : 2]];
      nimm(punkt(neben && i & 2 ? dann(haupt, neben) : haupt, v));
    }
  }
  return tief;
}

/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen – sonst springt eine Spur um 360°. */
function nahAn(vor, rot) {
  if (!vor) return rot;
  const rund = (w, v) => w + 360 * Math.round((v - w) / 360);
  return [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => rund(w, vor[i])))
    .sort((a, b) => Math.max(...a.map((w, i) => Math.abs(w - vor[i]))) - Math.max(...b.map((w, i) => Math.abs(w - vor[i]))))[0];
}

/** Drehung eines Arms, der von der Schulter in diese Richtung zeigt (Modellraum des Rumpfs, y+ unten); `dreh` rollt ihn. */
export function zeig(x, y, z) {
  const n = Math.hypot(x, y, z);
  return [-Math.acos(y / n) / RAD, Math.atan2(-x, -z) / RAD, 0];
}
/** Dasselbe für Arme zur Seite: Neigung nach vorn um x, Heben um z. */
export function seit(x, y, z) {
  const n = Math.hypot(x, y, z);
  return [Math.asin(z / n) / RAD, 0, Math.atan2(-x, y) / RAD];
}

// ------------------------------------------------------------------ Bewegung rechnen

/** Gedämpfte Feder, die einem Ziel nachläuft – dadurch ziehen Arme und Kopf nach und schwingen über. */
class Feder {
  constructor([hertz, daempfung], start) { this.w = PI2 * hertz; this.d = daempfung; this.x = [...start]; this.v = start.map(() => 0); }
  schritt(ziel, dt) {
    for (let i = 0; i < ziel.length; i++) {
      this.v[i] += (this.w * this.w * (ziel[i] - this.x[i]) - 2 * this.d * this.w * this.v[i]) * dt;
      this.x[i] += this.v[i] * dt;
    }
    return [...this.x];
  }
}

const FEDERN = { taille: [5, 0.6], re: [5, 0.55], le: [5, 0.55], rh: [4.6, 0.55], lh: [4.6, 0.55], rumpf: [6, 0.62], kopf: [4.2, 0.55], ra: [4.6, 0.5], la: [4.6, 0.5] };
const SPUR = { kopf: "head", ra: "right_arm", la: "left_arm", rb: "right_leg", lb: "left_leg" };

function rechne(plan) {
  const pivot = plan.pivot ?? 12, takt = plan.takt, dauer = plan.dauer ?? plan.takt ?? plan.lang ?? 15;
  const federn = { ...FEDERN, ...plan.feder };
  const vorlauf = takt ? 4 * takt : 0;
  const schritte = Math.round(dauer * HERTZ), dt = dauer / schritte;
  const ziel = (name, breite, ruhe, t) => (plan[name] ? lies(plan[name], breite, t, takt) : ruhe);
  const rumpfOhneHoehe = plan.rumpf?.map((k) => [k[0], k[1], 0, ...k.slice(3)]);
  const lauf = {};
  const bilder = [];
  const gelenkig = ["taille", "re", "le", "rk", "lk", "rh", "lh", "tief", "hr", "hl"].some((k) => plan[k]);
  const beuge = Boolean(plan.tief || plan.hr || plan.hl);
  const vorige = {};
  let gestreckt = 0;
  const rumpfAm = (t) => (rumpfOhneHoehe ? lies(rumpfOhneHoehe, 6, t, takt) : [0, 0, 0, 0, 0, 0]);
  /** Hüfthöhe: zwischen zwei Boden-Schlüsseln steht die Figur, sonst fliegt sie zwischen den Höhen. */
  const hoehe = (t, stand) => {
    const liste = plan.hoehe ? plan.hoehe.map((k) => [k[0], 0, k[1], 0, 0, 0, 0, k[2]]) : plan.rumpf;
    if (!liste) return stand;
    const hoehen = liste.map((k) => [k[0], k[2] ?? stand, k[7]]);
    const am = takt ? ((t % takt) + takt) % takt : t;
    let n = liste.findIndex((k) => k[0] > am);
    if (n < 0) n = liste.length;
    const a = liste[takt ? (n - 1 + liste.length) % liste.length : Math.max(0, n - 1)], b = liste[takt ? n % liste.length : Math.min(n, liste.length - 1)];
    if (a[2] === null && b[2] === null) return stand;
    return lies(hoehen, 1, t, takt)[0];
  };
  for (let i = -Math.round(vorlauf / dt); i <= schritte; i++) {
    const t = i * dt;
    const bild = {};
    for (const name of ["rumpf", "kopf", "ra", "la"]) {
      const ruhe = name === "rumpf" ? [0, 0, 0, 0, 0, 0] : name === "ra" ? [0, 0, 4] : name === "la" ? [0, 0, -4] : [0, 0, 0];
      let wert = name === "rumpf" ? rumpfAm(t) : ziel(name, 3, ruhe, t);
      if (federn[name]) wert = (lauf[name] ??= new Feder(federn[name], wert)).schritt(wert, dt);
      const dazu = plan.dazu?.[name]?.(t);
      bild[name] = dazu ? wert.map((v, j) => v + (dazu[j] ?? 0)) : [...wert];
    }
    if (gelenkig) {
      bild.bieg = {};
      const gefedert = (name, breite, ruhe) => {
        let wert = ziel(name, breite, ruhe, t);
        if (federn[name]) wert = (lauf[name] ??= new Feder(federn[name], wert)).schritt(wert, dt);
        const dazu = plan.dazu?.[name]?.(t);
        return dazu ? wert.map((v, j) => v + (dazu[j] ?? 0)) : [...wert];
      };
      if (plan.taille) bild.taille = gefedert("taille", 3, [0, 0, 0]).map((v, j) => Math.max(-[100, 45, 60][j], Math.min([100, 45, 60][j], v)));
      for (const [name, gelenk] of [["ra", "re"], ["la", "le"], ["rb", "rk"], ["lb", "lk"]]) {
        if (plan[gelenk]) { const [grad, richtung] = gefedert(gelenk, 2, [0, 0]); bild.bieg[name] = biegung(GELENKE[name], [Math.max(0, Math.min(130, grad)), richtung]); }
      }
    }
    const m = matrix(bild.rumpf.slice(3));
    for (const [bein, fuss, seite] of [["rb", "fr", -1], ["lb", "fl", 1]]) {
      if (plan[bein]) {
        let wert = ziel(bein, 3, [0, 0, 0], t);
        if (federn[bein]) wert = (lauf[bein] ??= new Feder(federn[bein], wert)).schritt(wert, dt);
        const dazu = plan.dazu?.[bein]?.(t);
        bild[bein] = dazu ? wert.map((v, j) => v + (dazu[j] ?? 0)) : [...wert];
        continue;
      }
      const [dx, dz] = ziel(fuss, 2, [0, 0], t);
      const huefte = mal(m, [seite * 1.9, 12 - pivot, 0]);
      let [hx, hz] = [seite * 1.9 + dx - huefte[0] - bild.rumpf[0], dz - huefte[2] - bild.rumpf[2]];
      const weit = Math.hypot(hx, hz), hoechstens = 10.5;
      if (weit > hoechstens) { hx *= hoechstens / weit; hz *= hoechstens / weit; }
      const d = zurueck(m, [hx, Math.sqrt(144 - hx * hx - hz * hz), hz]).map((v) => v / 12);
      bild[bein] = [Math.asin(Math.max(-1, Math.min(1, d[2]))) / RAD, 0, Math.atan2(-d[0], d[1]) / RAD];
    }
    const teile = plan.boden === "alles" ? Object.keys(WUERFEL) : ["rb", "lb"];
    const stand = (gelenkig ? tiefsterGebogen : tiefster)(bild, teile, pivot) - 24 - (beuge ? ziel("tief", 1, [0], t)[0] : 0);
    let hoch = plan.boden === false ? hoehe(t, 0) : hoehe(t, stand);
    if (plan.boden !== false) hoch = Math.max(hoch, stand);
    bild.rumpf[1] = hoch + (plan.dazu?.hoehe?.(t) ?? 0);
    if (beuge) knien(bild, t);
    for (const [arm, hand, hin, seite] of [["ra", "rh", "rhin", -1], ["la", "lh", "lhin", 1]]) {
      if (!plan[hand]) continue;
      let ort = ziel(hand, 3, null, t);
      if (federn[hand]) ort = (lauf[hand] ??= new Feder(federn[hand], ort)).schritt(ort, dt);
      const dazu = plan.dazu?.[hand]?.(t);
      if (dazu) ort = ort.map((v, j) => v + (dazu[j] ?? 0));
      if (plan.ausHand?.[hand] === "welt") {
        // aus dem Raum in die Figur und weiter in die Brust
        const w = zurueck(m, [ort[0] - bild.rumpf[0], ort[1] - pivot + bild.rumpf[1], ort[2] - bild.rumpf[2]]);
        ort = [w[0], w[1] + pivot, w[2]];
        if (bild.taille) { const { r, p } = taille(bild.taille).haupt; ort = dreh(gegen(r), ort.map((v, j) => v - p[j])); }
      }
      const da = greife(GELENKE[arm], ort, ziel(hin, 3, [seite * 0.8, 0.7, 0.6], t));
      if (i >= 0) gestreckt = Math.max(gestreckt, da.daneben);
      bild[arm] = vorige[arm] = nahAn(vorige[arm], da.rot);
      bild.bieg[arm] = biegung(GELENKE[arm], da.grad);
    }
    if (i >= 0) bilder.push({ t, ...bild });
  }
  if (gestreckt > 1.5) console.warn(`  Hand bis zu ${gestreckt.toFixed(1)} Pixel vor dem Ziel: der Arm ist zu kurz`);
  return { bilder, dauer, takt, pivot };

  /** Beine mit Knien: die Sohlen stehen auf ihren Fußpunkten, egal wie tief die Hüfte ist. */
  function knien(bild, t) {
    const ganz = winkel(bild.rumpf.slice(3)), [px, hoch, pz] = bild.rumpf;
    for (const [bein, fuss, hub, hin, seite] of [["rb", "fr", "hr", "krhin", -1], ["lb", "fl", "hl", "klhin", 1]]) {
      if (plan[bein]) continue;
      const [dx, dz] = ziel(fuss, 2, [0, 0], t), [auf] = ziel(hub, 1, [0], t);
      const name = GELENKE[bein], knie = ziel(hin, 3, [seite * 0.18, 0, -1], t);
      let kippt = 0, da;
      for (let n = 0; n < 4; n++) {
        const v = dreh(gegen(ganz), [seite * 1.9 + dx - px, 24 - auf - kippt - pivot + hoch, dz - pz]);
        da = greife(name, [v[0], v[1] + pivot, v[2]], knie);
        // die Sohle steht schräg, wenn der Unterschenkel kippt: so weit anheben, dass keine Ecke im Boden steckt
        const { haupt } = glied(name, da.rot, biegung(name, da.grad));
        const quer = matmal(ganz, haupt.r);
        kippt = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
      }
      bild[bein] = vorige[bein] = nahAn(vorige[bein], da.rot);
      bild.bieg[bein] = biegung(name, da.grad);
    }
  }
}

// ------------------------------------------------------------------ Schlüsselbilder durch die Bewegung legen

const MAX_BILDER = 32;

/** Wenige Schlüsselbilder, die höchstens `grenze` danebenliegen: jedes Stück so lang wie möglich, mit dem besten Weg. */
function lege(zeiten, werte, grenze, weicherAnfang) {
  const stuecke = [];
  let von = 0;
  while (von < zeiten.length - 1) {
    const wege = Object.entries(FORMAT).filter(([kurve]) => von > 0 || !weicherAnfang || kurve === "sine");
    let gut = { bis: von + 1, kurve: wege.length > 1 ? "linear" : "sine" };
    let daneben = 0;
    for (let bis = von + 2; bis < zeiten.length && daneben < 14; bis++) {
      let treffer = null;
      for (const [kurve, weg] of wege) {
        let schlimm = 0;
        for (let i = von + 1; i < bis && schlimm <= grenze; i++) {
          const f = weg((zeiten[i] - zeiten[von]) / (zeiten[bis] - zeiten[von]));
          for (let j = 0; j < werte[i].length; j++) schlimm = Math.max(schlimm, Math.abs(werte[von][j] + (werte[bis][j] - werte[von][j]) * f - werte[i][j]));
        }
        if (schlimm <= grenze) { treffer = kurve; break; }
      }
      if (treffer) { gut = { bis, kurve: treffer }; daneben = 0; } else daneben++;
    }
    stuecke.push({ i: von, kurve: gut.kurve });
    von = gut.bis;
  }
  stuecke.push({ i: von, kurve: "sine" });
  return stuecke;
}

function spur({ bilder, takt }, lesen, grenze, schreiben, weicherAnfang = false) {
  const zeiten = bilder.map((b) => b.t), werte = bilder.map(lesen);
  if (werte.every((w) => w.every((v, j) => Math.abs(v - werte[0][j]) < grenze * 0.3))) return [schreiben({ t: 0 }, werte[0])];
  let stuecke, g = grenze;
  // in der Schleife ist das letzte Bild wieder das erste
  while ((stuecke = lege(zeiten, werte, g, weicherAnfang)).length - (takt ? 1 : 0) > MAX_BILDER) g *= 1.15;
  if (g > grenze * 2.2) console.warn(`  Spur nur auf ${g.toFixed(2)} genau`);
  if (takt) stuecke.pop();
  return stuecke.map(({ i, kurve }) => {
    const bild = schreiben({ t: runden(zeiten[i], 3) }, werte[i]);
    if (kurve !== "sine") bild.curve = kurve;
    return bild;
  });
}

/** Rechnet eine Bewegung und gibt `tracks` und `body` im Format des Katalogs zurück. */
export function figur(plan) {
  const lauf = rechne(plan);
  const takt = plan.takt ? { cycle: plan.takt } : {};
  const tracks = {};
  for (const [name, part] of Object.entries(SPUR)) {
    const genau = plan.genau?.[name] ?? (name === "rb" || name === "lb" ? 0.45 : name === "kopf" ? 0.5 : 0.8);
    const knickt = lauf.bilder.some((b) => b.bieg?.[name] && Math.hypot(...b.bieg[name]) > 0.5);
    const keys = spur(lauf, (b) => (knickt ? [...b[name], ...b.bieg[name]] : b[name]), genau, (bild, wert) => {
      const grad = knickt ? Math.min(130, Math.hypot(wert[3], wert[4])) : 0;
      if (grad < 0.5) return { ...bild, rot: wert.slice(0, 3).map((v) => runden(v, 1)) };
      const { b, innen } = TEILE[part], richtung = runden(Math.atan2(-wert[4] * innen, wert[3] * b) / RAD, 0);
      return { ...bild, rot: wert.slice(0, 3).map((v) => runden(v, 1)), bend: richtung === 0 ? runden(grad, 1) : [runden(grad, 1), richtung] };
    }, plan.weicherAnfang);
    tracks[part] = { ...(name === "kopf" && (plan.kopfBasis ?? "current") !== "none" ? { base: plan.kopfBasis ?? "current" } : {}), ...(name === "ra" && plan.armBasis ? { base: plan.armBasis } : {}), ...(keys.length > 1 ? takt : {}), keys };
  }
  // Pixel und Grad zugleich: ein Pixel zählt wie vier Grad
  const keys = spur(lauf, (b) => [b.rumpf[0] * 4, b.rumpf[1] * 4, b.rumpf[2] * 4, ...b.rumpf.slice(3)], plan.genau?.rumpf ?? 0.55, (bild, w) => {
    const pos = [w[0] / 4, -w[1] / 4, w[2] / 4].map((v) => runden(v, 2)), rot = w.slice(3).map((v) => runden(v, 1));
    return { ...bild, ...(pos.some(Boolean) ? { pos } : {}), ...(rot.some(Boolean) ? { rot } : {}) };
  });
  const still = keys.length === 1 && !keys[0].pos && !keys[0].rot;
  const body = still ? undefined : { ...(lauf.pivot !== 12 ? { pivot: lauf.pivot } : {}), ...(keys.length > 1 ? takt : {}), keys };
  let waist;
  if (plan.taille) {
    const keys = spur(lauf, (b) => b.taille, plan.genau?.taille ?? 0.6, (bild, w) => ({ ...bild, rot: w.map((v) => runden(v, 1)) }), plan.weicherAnfang);
    waist = { ...(keys.length > 1 ? takt : {}), keys };
  }
  return { tracks, ...(waist ? { waist } : {}), ...(body ? { body } : {}) };
}

// ------------------------------------------------------------------ Requisiten

/** Teil aus Würfeln [x, y, z, Breite, Höhe, Tiefe]; `mehr`: at, rot, texture, parts. */
export const teil = (color, boxes, mehr = {}) => ({ ...mehr, color, boxes });
/** Würfel um eine Mitte. */
export const um = (x, y, z, b, h = b, t = b) => [x - b / 2, y - h / 2, z - t / 2, b, h, t].map((v) => runden(v, 3));
/** Achteck (Scheibe oder Säule) aus vier Würfeln, Achse y, z oder x: gibt zwei Teile zurück, das zweite um 45° gedreht. */
export function achteck(color, mitte, radius, dicke, achse = "z", mehr = {}) {
  const w = radius * Math.tan(22.5 * RAD);
  const kreuz = (e) => {
    const d = dicke - e;
    if (achse === "z") return [um(0, 0, 0, 2 * radius, 2 * w, d), um(0, 0, 0, 2 * w, 2 * radius, d - 0.02)];
    if (achse === "y") return [um(0, 0, 0, 2 * radius, d, 2 * w), um(0, 0, 0, 2 * w, d - 0.02, 2 * radius)];
    return [um(0, 0, 0, d, 2 * radius, 2 * w), um(0, 0, 0, d - 0.02, 2 * w, 2 * radius)];
  };
  const dreh = { x: [45, 0, 0], y: [0, 45, 0], z: [0, 0, 45] }[achse];
  return [teil(color, kreuz(0), { at: mitte, ...mehr }), teil(color, kreuz(0.04), { at: mitte, rot: dreh, ...mehr })];
}
/** Pixelbild aus Zeilen. */
export const bild = (palette, rows, mehr = {}) => ({ palette, rows, ...mehr });
