/** Was sich die Vorschauen der Salami-Dienste teilen. Zusammengesetzt werden sie in `index.ts`. */
import type { Befehl, Befehle } from "../befehle";
import type { Ereignisse } from "../ereignisse";
import type { Fehler, Id, Konto, Laufansicht, Profil } from "../typen";

/** Nachbau genau dieser Befehle; fehlt einer, meldet es der Typprüfer. */
export type Nachbau<B extends Befehl> = { [K in B]: (a: Parameters<Befehle[K]>[0]) => ReturnType<Befehle[K]> | Promise<ReturnType<Befehle[K]>> };

export interface Umfeld {
  /** Aktives Konto; `null`: abgemeldet */
  konto: () => Konto | null;
  profile: () => Profil[];
  laeufe: () => Laufansicht[];
  sende: <E extends keyof Ereignisse>(name: E, daten: Ereignisse[E]) => void;
  abbrueche: Set<Id>;
}

export const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
export const fehler = (code: string, titel: string, text = "", rest: Partial<Fehler> = {}): Fehler => ({ code, titel, text, abbruch: false, ...rest });

export function angemeldet(u: Umfeld): Konto {
  const k = u.konto();
  if (!k) throw fehler("kein_konto", "Du bist nicht angemeldet.", "Melde dich an, dann geht es weiter.");
  if (k.neuanmeldung_noetig) throw fehler("neuanmeldung_noetig", "Deine Anmeldung ist abgelaufen.", "Melde dich noch einmal an.");
  return k;
}

/** Zählt eine Übertragung hoch; `abbrueche` hält sie an. */
export async function uebertragen(u: Umfeld, vorgang: Id, gesamt: number) {
  for (let i = 0; i <= 10; i++) {
    if (u.abbrueche.has(vorgang)) throw fehler("abgebrochen", "Abgebrochen.", "", { abbruch: true });
    u.sende("uebertragung", { vorgang, bytes: (gesamt * i) / 10, bytes_gesamt: gesamt });
    await warten(80);
  }
}
