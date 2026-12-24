import type { Fehler, Protokollteil } from "../../bruecke/typen";
import { alsFehler } from "../../speicher/daten";
import { Protokoll, type Stufe, type Zeile } from "./zeilen";

/** Woher die Zeilen kommen: ein Lauf, eine Datei oder ein fertiger Text */
export interface Zeilenquelle {
  /** Ändert er sich, fängt die Ansicht von vorn an. */
  schluessel: string;
  /** Wie `lauf_protokoll` */
  lesen: (marke: number, menge: number) => Promise<Protokollteil>;
  /** Es kommen noch Zeilen dazu. */
  laeuft: boolean;
  /** Öffnet den Ordner; fehlt er, fehlt der Knopf. */
  ordner?: () => void;
  /** Lädt öffentlich hoch und liefert den Link; gefragt wird vorher hier. */
  hochladen?: () => Promise<string>;
}

export interface Lesestand {
  /** Dieselbe Liste wächst weiter; für Vergleiche zählt der Stand selbst. */
  zeilen: readonly Zeile[];
  anzahl: Readonly<Record<Stufe, number>>;
  laengste: number;
  weggelassen: number;
  geleert: boolean;
  /** Der Anfang einer sehr großen Datei fehlt oder ihr Ende. */
  teilweise: boolean;
  /** Bis zum Ende gelesen */
  da: boolean;
  fehler: Fehler | null;
}

const MENGE = 512 * 1024;
const TAKT = 700;
/** Bei sehr großen Dateien zählt nur das Ende. */
const ANFANG = -24 * 1024 * 1024;
const atmen = () => new Promise<void>((weiter) => setTimeout(weiter));

/** Liest eine Quelle bis zum Ende und bleibt dran, solange sie läuft. */
export class Leser {
  private protokoll = new Protokoll();
  private marke = ANFANG;
  private teilweise = false;
  private geleert = false;
  private runde = 0;
  private uhr = 0;
  private quelle: Zeilenquelle | null = null;
  private melden = new Set<() => void>();
  private stand: Lesestand = this.bild(false, null);

  hoeren = (f: () => void) => {
    this.melden.add(f);
    return () => void this.melden.delete(f);
  };
  lesen = () => this.stand;

  /** Dieselbe Quelle geht weiter, eine andere beginnt neu. */
  setzen(quelle: Zeilenquelle) {
    if (quelle.schluessel !== this.quelle?.schluessel) {
      this.neu();
      this.marke = ANFANG;
      this.zeigen(false, null);
    }
    this.quelle = quelle;
    void this.holen(++this.runde);
  }

  halt() {
    this.runde++;
    clearTimeout(this.uhr);
  }

  /** Blendet aus, was da ist; Neues kommt weiter dazu. */
  leeren() {
    this.protokoll.leeren();
    this.geleert = true;
    this.zeigen(this.stand.da, null);
  }

  vonVorn() {
    const { quelle } = this;
    if (!quelle) return;
    this.halt();
    this.quelle = null;
    this.setzen(quelle);
  }

  private neu() {
    this.protokoll = new Protokoll();
    this.geleert = false;
    this.teilweise = false;
  }

  private async holen(runde: number) {
    clearTimeout(this.uhr);
    const { quelle } = this;
    if (!quelle) return;
    try {
      for (;;) {
        const s = await quelle.lesen(this.marke, MENGE);
        if (runde !== this.runde) return;
        const neuBegonnen = this.marke >= 0 && s.beginn < this.marke;
        if (neuBegonnen) this.neu();
        if (this.marke < 0) this.teilweise = s.beginn > 0;
        this.teilweise ||= s.abgeschnitten;
        this.marke = s.marke;
        this.protokoll.anhaengen(s.text);
        if (s.text || neuBegonnen || !this.stand.da || this.stand.fehler) this.zeigen(s.fertig || this.stand.da, null);
        if (s.fertig) break;
        await atmen();
        if (runde !== this.runde) return;
      }
    } catch (f) {
      if (runde !== this.runde) return;
      this.zeigen(true, alsFehler(f));
    }
    if (quelle.laeuft) this.uhr = window.setTimeout(() => void this.holen(runde), TAKT);
  }

  private bild(da: boolean, fehler: Fehler | null): Lesestand {
    const { zeilen, anzahl, laengste, weggelassen } = this.protokoll;
    return { zeilen, anzahl: { ...anzahl }, laengste, weggelassen, geleert: this.geleert, teilweise: this.teilweise, da, fehler };
  }

  private zeigen(da: boolean, fehler: Fehler | null) {
    this.stand = this.bild(da, fehler);
    this.melden.forEach((f) => f());
  }
}
