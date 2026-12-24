/** Zerlegt Protokolltext in Zeilen mit Stufe, Zeit und Thread. */

export const STUFEN = ["fehler", "warnung", "info", "debug", "trace"] as const;
export type Stufe = (typeof STUFEN)[number];

export interface Zeile {
  nr: number;
  stufe: Stufe;
  /** leer bei Folgezeilen wie Fehlerspuren */
  zeit: string;
  thread: string;
  text: string;
}

const STUFE: Record<string, Stufe> = { FATAL: "fehler", SEVERE: "fehler", ERROR: "fehler", WARN: "warnung", WARNING: "warnung", INFO: "info", DEBUG: "debug", TRACE: "trace" };
const NAMEN = Object.keys(STUFE).join("|");
// [21:27:05] [Render thread/INFO]: … und [24Dez.2026 21:27:05.123] [main/INFO] [mod/]: …
const KOPF = new RegExp(`^\\[(?:[^\\]]* )?(\\d{2}:\\d{2}:\\d{2})(?:[.,]\\d+)?\\] \\[([^\\]]*)/(${NAMEN})\\](?: \\[[^\\]]*\\])?:? ?`);
// 2013-08-01 21:27:05 [INFO] …
const ALTER_KOPF = new RegExp(`^\\d{4}-\\d{2}-\\d{2} (\\d{2}:\\d{2}:\\d{2}) \\[(${NAMEN})\\] ?`);
const AUSNAHME = /^(?:Exception in thread |Caused by: |[\w$]+(?:\.[\w$]+)+(?:Exception|Error)(?::|$))/;
/** Farbbefehle der Konsole */
const FARBE = /\u001b\[[0-9;]*m/g;

/** Mehr zeigt keine Zeile an; kopiert und durchsucht wird trotzdem alles. */
export const SICHTBAR = 3000;
/** So viele Zeilen bleiben höchstens im Speicher, darüber fallen die ältesten weg. */
export const GRENZE = 200_000;

export class Protokoll {
  zeilen: Zeile[] = [];
  anzahl: Record<Stufe, number> = { fehler: 0, warnung: 0, info: 0, debug: 0, trace: 0 };
  /** Zeichen der längsten Zeile, höchstens `SICHTBAR` */
  laengste = 0;
  weggelassen = 0;
  private nr = 0;
  private stufe: Stufe = "info";

  anhaengen(roh: string) {
    if (!roh) return;
    const teile = roh.replace(FARBE, "").replaceAll("\t", "    ").split("\n");
    if (teile.at(-1) === "") teile.pop();
    for (const teil of teile) this.zeile(teil.endsWith("\r") ? teil.slice(0, -1) : teil);
    if (this.zeilen.length > GRENZE) this.kuerzen(this.zeilen.length - GRENZE * 0.9);
  }

  leeren() {
    this.zeilen = [];
    this.anzahl = { fehler: 0, warnung: 0, info: 0, debug: 0, trace: 0 };
    this.laengste = 0;
  }

  private zeile(roh: string) {
    let zeit = "";
    let thread = "";
    let text = roh;
    const neu = KOPF.exec(roh);
    const alt = neu ? null : ALTER_KOPF.exec(roh);
    if (neu) {
      [zeit, thread] = [neu[1] ?? "", neu[2] ?? ""];
      this.stufe = STUFE[neu[3] ?? ""] ?? "info";
      text = roh.slice(neu[0].length);
    } else if (alt) {
      zeit = alt[1] ?? "";
      this.stufe = STUFE[alt[2] ?? ""] ?? "info";
      text = roh.slice(alt[0].length);
    } else if (this.stufe !== "warnung" && AUSNAHME.test(roh)) this.stufe = "fehler";
    this.zeilen.push({ nr: ++this.nr, stufe: this.stufe, zeit, thread, text });
    this.anzahl[this.stufe]++;
    if (text.length > this.laengste) this.laengste = Math.min(text.length, SICHTBAR);
  }

  private kuerzen(um: number) {
    const weg = this.zeilen.slice(0, um);
    for (const z of weg) this.anzahl[z.stufe]--;
    this.zeilen = this.zeilen.slice(weg.length);
    this.weggelassen += weg.length;
  }
}

/** So steht die Zeile in der Datei, bis auf Datum und Mod-Angabe. */
export function alsText(z: Zeile): string {
  if (!z.zeit) return z.text;
  const stufe = { fehler: "ERROR", warnung: "WARN", info: "INFO", debug: "DEBUG", trace: "TRACE" }[z.stufe];
  return `[${z.zeit}] [${z.thread ? `${z.thread}/` : ""}${stufe}]: ${z.text}`;
}

export const suchmuster = (text: string): RegExp | null => (text ? new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null);
