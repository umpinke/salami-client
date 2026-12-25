// Ereignisse, die das Programm von sich aus schickt.
import { verbindungLesen } from './befehle';
import type { Clipereignisse } from './clips';
import type { Dienstereignisse } from './dienste';
import type { Neuesereignisse } from './neues';
import type * as T from './typen';

export interface Ereignisse extends Dienstereignisse, Neuesereignisse, Clipereignisse {
  /** Fortschritt eines Vorgangs, höchstens etwa zehnmal je Sekunde; der letzte Stand kommt immer an. */
  vorgang: { vorgang: T.Id; ereignis: T.Vorgangsereignis };
  anmeldung: { vorgang: T.Id; schritt: T.Anmeldeschritt };
  /** Liste neu laden */
  profile_geaendert: null;
  inhalte_geaendert: { profil: T.Id };
  konten_geaendert: null;
  laeufe_geaendert: null;
  einstellungen_geaendert: null;
  /** Ein Spiel ist zu Ende; Absturz siehe `lauf.ende`. */
  spielende: { lauf: T.Lauf; profil: T.Id; hinweise: T.Text[] };
  /** Es laufen noch Vorgänge: nachfragen, dann `fenster_schliessen`. Ein zweiter Versuch innerhalb von 10 Sekunden schließt sofort. */
  fenster_geschlossen_verlangt: null;
  fenster_geaendert: T.Fensterzustand;
  /** Etwas wartet in `aussen_abholen`. */
  aussen: null;
  /** Dateien über dem Fenster. `datei` gilt erst bei `abgelegt`. */
  ablage: { art: 'darueber' | 'weg' | 'abgelegt'; dateien: T.Datei[] };
}

/** Liefert eine Funktion, die wieder abmeldet. */
export function hoere<E extends keyof Ereignisse>(
  ereignis: E,
  empfangen: (daten: Ereignisse[E]) => void,
): Promise<() => void> {
  return verbindungLesen().hoere(ereignis, (d) => empfangen(d as Ereignisse[E]));
}
