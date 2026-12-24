/** Rechenteil des Rundblicks. Alle Winkel in Grad. */
export interface Blick {
  /** waagerecht: 0 = Mitte von „vorn“, 90 = „rechts“ */
  quer: number;
  /** senkrecht: positiv = nach oben */
  hoch: number;
}

/** Wohin man beim Öffnen schaut. */
export const STARTBLICK: Blick = { quer: 0, hoch: 0 };
/** So viel Welt ist waagerecht zu sehen. */
export const BILDAUSSCHNITT = 92;
/** Weiter nach oben und unten geht es nicht. */
export const HOCH_GRENZE = 60;
/** Ausschlag, mit dem der Blick der Maus folgt. */
export const FOLGEN: Blick = { quer: 7, hoch: 4 };
/** Trägheit in Sekunden: nach dieser Zeit fehlt noch gut ein Drittel des Wegs. */
export const TRAEGHEIT = { folgen: 0.35, rollen: 0.22 };
/** Schneller rollt es nach dem Loslassen nicht aus (Grad je Sekunde). */
const TEMPO_GRENZE = 260;
const FERTIG = 0.01;

const klemme = (wert: number, grenze: number) => Math.min(grenze, Math.max(-grenze, wert));
const bogen = (grad: number) => (grad * Math.PI) / 180;

/** Waagerecht im Kreis (-180 bis 180), senkrecht bis zur Grenze */
export const begrenzen = (b: Blick): Blick => ({
  quer: ((((b.quer + 180) % 360) + 360) % 360) - 180,
  hoch: klemme(b.hoch, HOCH_GRENZE),
});

export const plus = (a: Blick, b: Blick): Blick => ({ quer: a.quer + b.quer, hoch: a.hoch + b.hoch });
export const minus = (a: Blick, b: Blick): Blick => ({ quer: a.quer - b.quer, hoch: a.hoch - b.hoch });
export const mal = (a: Blick, f: number): Blick => ({ quer: a.quer * f, hoch: a.hoch * f });
export const steht = (b: Blick) => Math.abs(b.quer) < FERTIG && Math.abs(b.hoch) < FERTIG;

/** Nähert sich dem Ziel, unabhängig von der Bildrate; am Ende genau das Ziel. */
export function daempfen(ist: Blick, ziel: Blick, sekunden: number, traegheit: number): Blick {
  const rest = mal(minus(ist, ziel), Math.exp(-sekunden / traegheit));
  return steht(rest) ? ziel : plus(ziel, rest);
}

/** Mausweg in Drehung: der gegriffene Punkt bleibt etwa unter dem Zeiger. */
export function ziehen(dx: number, dy: number, breite: number, hoch: number): Blick {
  const jePunkt = (Math.tan(bogen(BILDAUSSCHNITT / 2)) * 2 * 180) / Math.PI / Math.max(1, breite);
  return { quer: (-dx * jePunkt) / Math.cos(bogen(klemme(hoch, HOCH_GRENZE))), hoch: dy * jePunkt };
}

/** Weg, der nach dem Loslassen noch ausrollt (Tempo in Grad je Sekunde) */
export const ausrollen = (tempo: Blick): Blick =>
  mal({ quer: klemme(tempo.quer, TEMPO_GRENZE), hoch: klemme(tempo.hoch, TEMPO_GRENZE) }, TRAEGHEIT.rollen);

/** Lage der Maus über der Fläche als Ausschlag; außerhalb bleibt er am Rand stehen. */
export const folgeziel = (x: number, y: number, breite: number, hoehe: number): Blick => ({
  quer: klemme((x / Math.max(1, breite)) * 2 - 1, 1) * FOLGEN.quer,
  hoch: klemme(1 - (y / Math.max(1, hoehe)) * 2, 1) * FOLGEN.hoch,
});

type Achse = [number, number, number];

/** Achsen des Bildes in der Welt (x rechts, y oben, z vorn), rechts und oben schon auf den Ausschnitt gestreckt */
export function achsen(b: Blick, breite: number, hoehe: number): { rechts: Achse; oben: Achse; vorn: Achse } {
  const [q, h] = [bogen(b.quer), bogen(b.hoch)];
  const weit = Math.tan(bogen(BILDAUSSCHNITT / 2));
  const hoch = (weit * hoehe) / Math.max(1, breite);
  return {
    rechts: [Math.cos(q) * weit, 0, -Math.sin(q) * weit],
    oben: [-Math.sin(q) * Math.sin(h) * hoch, Math.cos(h) * hoch, -Math.cos(q) * Math.sin(h) * hoch],
    vorn: [Math.sin(q) * Math.cos(h), Math.sin(h), Math.cos(q) * Math.cos(h)],
  };
}
