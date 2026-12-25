/** Das Blatt des Cape-Editors: Bildpunkte, Werkzeuge und die Schritte zum Zurücknehmen. Ohne Oberfläche und ohne Zeichenfläche. */
import { flaecheAn, RASTER, type Flaeche } from "./flaechen";

export type Farbe = readonly [r: number, g: number, b: number, a: number];
export const LEER: Farbe = [0, 0, 0, 0];

export interface Bild {
  breite: number;
  hoehe: number;
  punkte: Uint8ClampedArray<ArrayBuffer>;
}

/** Ein Ausschnitt vor und nach der Änderung oder ein ganzes Bild in anderer Feinheit */
type Schritt = { art: "ausschnitt"; x: number; y: number; vor: Bild; nach: Bild } | { art: "bild"; vor: Bild; nach: Bild };

/** So viel Speicher dürfen die Schritte brauchen, die ältesten fallen zuerst weg. */
const HOECHSTENS = 48 * 1024 * 1024;
const groesse = (s: Schritt) => s.vor.punkte.length + s.nach.punkte.length;

export const neuesBild = (breite: number): Bild => ({ breite, hoehe: breite / 2, punkte: new Uint8ClampedArray(breite * (breite / 2) * 4) });

/** Nächster Bildpunkt; feiner bleibt dabei verlustfrei. */
export function skalieren(b: Bild, breite: number): Bild {
  const neu = neuesBild(breite);
  const mass = b.breite / breite;
  for (let y = 0; y < neu.hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const von = (Math.floor((y + 0.5) * mass) * b.breite + Math.floor((x + 0.5) * mass)) * 4;
      neu.punkte.set(b.punkte.subarray(von, von + 4), (y * breite + x) * 4);
    }
  }
  return neu;
}

function schneiden(b: Bild, x: number, y: number, breite: number, hoehe: number): Bild {
  const punkte = new Uint8ClampedArray(breite * hoehe * 4);
  for (let r = 0; r < hoehe; r++) {
    const von = ((y + r) * b.breite + x) * 4;
    punkte.set(b.punkte.subarray(von, von + breite * 4), r * breite * 4);
  }
  return { breite, hoehe, punkte };
}

export class Blatt {
  bild: Bild;
  /** zählt jede Änderung */
  stand = 0;
  private davor: Bild | null = null;
  private schritte: Schritt[] = [];
  private stelle = 0;
  private gespeichert = 0;
  private hoerer = new Set<() => void>();

  constructor(bild: Bild) {
    this.bild = bild;
  }

  hoeren = (tun: () => void) => {
    this.hoerer.add(tun);
    return () => void this.hoerer.delete(tun);
  };
  private melden() {
    this.stand++;
    this.hoerer.forEach((h) => h());
  }

  /** Bildpunkte je Einheit im 64er-Raster */
  get mass() {
    return this.bild.breite / RASTER.breite;
  }
  get geaendert() {
    return this.stelle !== this.gespeichert;
  }
  get kannZurueck() {
    return this.stelle > 0;
  }
  get kannVor() {
    return this.stelle < this.schritte.length;
  }
  /** Ist auf den sichtbaren Flächen noch gar nichts? */
  get leer() {
    const { breite, punkte } = this.bild;
    for (let i = 3; i < punkte.length; i += 4) if (punkte[i] && this.flaeche(((i - 3) / 4) % breite, Math.floor((i - 3) / 4 / breite))) return false;
    return true;
  }

  flaeche(x: number, y: number): Flaeche | null {
    return flaecheAn(Math.floor(x / this.mass), Math.floor(y / this.mass));
  }

  farbeAn(x: number, y: number): Farbe {
    const i = (y * this.bild.breite + x) * 4;
    const p = this.bild.punkte;
    return [p[i] ?? 0, p[i + 1] ?? 0, p[i + 2] ?? 0, p[i + 3] ?? 0];
  }

  private setzen(x: number, y: number, f: Farbe) {
    if (this.flaeche(x, y)) this.bild.punkte.set(f, (y * this.bild.breite + x) * 4);
  }

  /** Gegenstück auf derselben Fläche; `null`, wo Spiegeln nichts bringt */
  gegenueber(x: number, y: number): number | null {
    const a = this.flaeche(x, y);
    if (!a?.spiegeln) return null;
    const [links, , breite] = a.feld;
    return (2 * links + breite) * this.mass - 1 - x;
  }

  // ---------------------------------------------------------------- Werkzeuge

  /** Alles bis `beenden` ist ein Schritt. */
  beginnen() {
    this.davor ??= { ...this.bild, punkte: this.bild.punkte.slice() };
  }

  beenden() {
    const vor = this.davor;
    this.davor = null;
    if (!vor) return;
    const { breite, hoehe, punkte } = this.bild;
    let [links, rechts, oben, unten] = [breite, -1, hoehe, -1];
    for (let i = 0; i < punkte.length; i++) {
      if (punkte[i] === vor.punkte[i]) continue;
      const n = i >> 2;
      const [x, y] = [n % breite, Math.floor(n / breite)];
      links = Math.min(links, x);
      rechts = Math.max(rechts, x);
      oben = Math.min(oben, y);
      unten = y;
    }
    if (rechts < 0) return;
    const [b, h] = [rechts - links + 1, unten - oben + 1];
    this.merken({ art: "ausschnitt", x: links, y: oben, vor: schneiden(vor, links, oben, b, h), nach: schneiden(this.bild, links, oben, b, h) });
  }

  private merken(s: Schritt) {
    // Was zurückgenommen war, ist nach etwas Neuem weg; den gespeicherten Stand gibt es dann vielleicht nicht mehr.
    if (this.gespeichert > this.stelle) this.gespeichert = -1;
    this.schritte = [...this.schritte.slice(0, this.stelle), s];
    let summe = this.schritte.reduce((n, x) => n + groesse(x), 0);
    while (summe > HOECHSTENS && this.schritte.length > 1) {
      summe -= groesse(this.schritte.shift() as Schritt);
      this.gespeichert--;
    }
    this.stelle = this.schritte.length;
    this.melden();
  }

  /** Quadrat mit `dicke` Punkten Kantenlänge um die Stelle */
  tupfen(x: number, y: number, f: Farbe, dicke = 1, spiegeln = false) {
    this.abdruck(x, y, f, dicke, spiegeln);
    this.melden();
  }

  private abdruck(x: number, y: number, f: Farbe, dicke: number, spiegeln: boolean) {
    const ab = Math.floor((dicke - 1) / 2);
    for (let py = y - ab; py < y - ab + dicke; py++) {
      for (let px = x - ab; px < x - ab + dicke; px++) {
        if (px < 0 || py < 0 || px >= this.bild.breite || py >= this.bild.hoehe) continue;
        this.setzen(px, py, f);
        const drueben = spiegeln ? this.gegenueber(px, py) : null;
        if (drueben !== null) this.setzen(drueben, py, f);
      }
    }
  }

  /** Lückenlos, auch wenn die Maus schneller ist als die Meldungen */
  linie(vonX: number, vonY: number, x: number, y: number, f: Farbe, dicke = 1, spiegeln = false) {
    const lang = Math.max(Math.abs(x - vonX), Math.abs(y - vonY), 1);
    for (let i = 1; i <= lang; i++) this.abdruck(Math.round(vonX + ((x - vonX) * i) / lang), Math.round(vonY + ((y - vonY) * i) / lang), f, dicke, spiegeln);
    this.melden();
  }

  /** Zusammenhängende Punkte gleicher Farbe, höchstens bis zum Rand der Fläche */
  fuellen(x: number, y: number, f: Farbe, spiegeln = false) {
    const hier = this.flaeche(x, y);
    if (!hier) return;
    const drueben = spiegeln ? this.gegenueber(x, y) : null;
    this.fluten(x, y, hier, f);
    if (drueben !== null) this.fluten(drueben, y, hier, f);
    this.melden();
  }

  private fluten(x: number, y: number, hier: Flaeche, f: Farbe) {
    const { breite, hoehe } = this.bild;
    const alt = this.farbeAn(x, y).join();
    if (alt === f.join()) return;
    const offen = [y * breite + x];
    for (let n = offen.pop(); n !== undefined; n = offen.pop()) {
      const [px, py] = [n % breite, Math.floor(n / breite)];
      if (this.flaeche(px, py) !== hier || this.farbeAn(px, py).join() !== alt) continue;
      this.setzen(px, py, f);
      if (px > 0) offen.push(n - 1);
      if (px < breite - 1) offen.push(n + 1);
      if (py > 0) offen.push(n - breite);
      if (py < hoehe - 1) offen.push(n + breite);
    }
  }

  leeren() {
    this.beginnen();
    this.bild.punkte.fill(0);
    this.beenden();
  }

  feinheit(breite: number) {
    if (breite === this.bild.breite) return;
    const vor = this.bild;
    this.bild = skalieren(vor, breite);
    this.merken({ art: "bild", vor, nach: { ...this.bild, punkte: this.bild.punkte.slice() } });
  }

  // ---------------------------------------------------------------- Zurück und vor

  private anwenden(s: Schritt, ziel: Bild) {
    if (s.art === "bild") this.bild = { ...ziel, punkte: ziel.punkte.slice() };
    else for (let r = 0; r < ziel.hoehe; r++) this.bild.punkte.set(ziel.punkte.subarray(r * ziel.breite * 4, (r + 1) * ziel.breite * 4), ((s.y + r) * this.bild.breite + s.x) * 4);
    this.melden();
  }

  zurueck() {
    this.beenden();
    const s = this.schritte[this.stelle - 1];
    if (!s) return;
    this.stelle--;
    this.anwenden(s, s.vor);
  }

  vor() {
    this.beenden();
    const s = this.schritte[this.stelle];
    if (!s) return;
    this.stelle++;
    this.anwenden(s, s.nach);
  }
}

export const alsHex = ([r, g, b]: Farbe) => `#${[r, g, b].map((w) => w.toString(16).padStart(2, "0")).join("")}`;
export const ausHex = (h: string): Farbe => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
