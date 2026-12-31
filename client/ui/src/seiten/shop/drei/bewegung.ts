/** Emotes zur Zeit `t`: rechnet wie das Spiel (`emotes/Emote.java`), ohne three. */
import type { Bewegungsspur, Emote, Kurve, Vektor } from "../../../bruecke/dienste";
import { beugevektor, type Beugevektor, type Glied } from "./gelenk";

const UEBERSCHWUNG = 1.70158;

function federn(x: number): number {
  const [n, d] = [7.5625, 2.75];
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
  return n * (x - 2.625 / d) ** 2 + 0.984375;
}

/** Anteil des Wegs beim Anteil `x` (0 bis 1) der Zeit */
export function weg(kurve: Kurve, x: number): number {
  switch (kurve) {
    case "linear":
      return x;
    case "in":
      return x ** 3;
    case "out":
      return 1 - (1 - x) ** 3;
    case "back":
      return 1 + (UEBERSCHWUNG + 1) * (x - 1) ** 3 + UEBERSCHWUNG * (x - 1) ** 2;
    case "bounce":
      return federn(x);
    case "hold":
      return x < 1 ? 0 : 1;
    default:
      return 0.5 - 0.5 * Math.cos(Math.PI * x);
  }
}

interface Bild<W> {
  t: number;
  wert: W;
  kurve: Kurve;
}

/** Mit `takt` laufen die Schlüsselbilder im Kreis, sonst einmal bis zum letzten. */
function lesen<W extends number[]>(bilder: Bild<W>[], takt: number | undefined, t: number): W {
  const n = bilder.length;
  const an = (i: number) => bilder[((i % n) + n) % n] as Bild<W>;
  if (n === 1) return an(0).wert;
  let zeit = t;
  if (takt) zeit = t % takt;
  else if (t <= an(0).t) return an(0).wert;
  else if (t >= an(n - 1).t) return an(n - 1).wert;
  let naechstes = 0;
  while (naechstes < n && an(naechstes).t <= zeit) naechstes++;
  const [von, nach] = [an(naechstes - 1), an(naechstes)];
  const vonT = naechstes === 0 ? von.t - (takt ?? 0) : von.t;
  const nachT = naechstes === n ? nach.t + (takt ?? 0) : nach.t;
  const f = weg(von.kurve, nachT > vonT ? Math.min(1, Math.max(0, (zeit - vonT) / (nachT - vonT))) : 1);
  return von.wert.map((v, i) => v + ((nach.wert[i] ?? 0) - v) * f) as W;
}

/** Drehung in Grad */
export const spurwert = (s: Bewegungsspur, t: number): Vektor =>
  lesen(
    s.keys.map((k) => ({ t: k.t, wert: k.rot, kurve: k.curve ?? s.ease ?? "sine" })),
    s.cycle,
    t,
  );

/** Beugung von Ellbogen oder Knie; `null`: die Spur kennt keine */
export const beugewert = (teil: Glied, s: Bewegungsspur, t: number): Beugevektor | null =>
  s.keys.some((k) => k.bend)
    ? lesen(
        s.keys.map((k) => ({ t: k.t, wert: beugevektor(teil, k.bend), kurve: k.curve ?? s.ease ?? "sine" })),
        s.cycle,
        t,
      )
    : null;

export function koerperwert(b: NonNullable<Emote["body"]>, t: number): { pos: Vektor; rot: Vektor } {
  const spur = (was: "pos" | "rot") =>
    lesen<Vektor>(
      b.keys.map((k) => ({ t: k.t, wert: k[was] ?? [0, 0, 0], kurve: k.curve ?? "sine" })),
      b.cycle,
      t,
    );
  return { pos: spur("pos"), rot: spur("rot") };
}

const BLENDE = 0.2;
const PAUSE = 0.7;

/** Dauerschleife der Vorschau: Zeit im Emote und wie stark es gerade gilt */
export function uhr(e: Emote, sekunden: number): { t: number; kraft: number } {
  const dauer = e.duration;
  if (e.loop || !dauer) return { t: sekunden, kraft: Math.min(1, sekunden / BLENDE) };
  const t = sekunden % (dauer + BLENDE + PAUSE);
  return { t, kraft: Math.min(1, t / BLENDE, t <= dauer ? 1 : Math.max(0, 1 - (t - dauer) / BLENDE)) };
}

/** Zeitpunkt fürs Standbild */
export const standzeit = (e: Emote): number => e.icon ?? (e.duration ? e.duration * 0.4 : 0.4);
