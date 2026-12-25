// Der Launcher auf einem USB-Stick: erstellen vom Rechner aus, entsperren und beenden vom Stick aus.
import type { Id } from './typen';

export interface Stickstand {
  /** `null`: Der Launcher läuft vom Rechner. `ohne`: Der Stick hat noch kein Passwort, Konten gehen erst danach. */
  schloss: 'offen' | 'gesperrt' | 'ohne' | null;
  ordner: string | null;
  /** Warum sich von hier aus kein Stick erstellen lässt */
  hindernis: 'stick' | 'flatpak' | null;
}

export interface Laufwerk {
  /** Zugleich die Kennung für `stick_erstellen` */
  pfad: string;
  name: string;
  dateisystem: string;
  gesamt: number;
  frei: number;
  schreibgeschuetzt: boolean;
  /** FAT32: Dateien ab 4 GB bleiben weg. */
  bis_4_gb: boolean;
  /** Ein Salami-Stick, der schon da ist; er wird aufgefrischt. */
  vorhanden: { ordner: string; version: string | null; passwort: boolean; profile: Id[] } | null;
}

export interface Stickumfang {
  /** Belegter Platz in Bytes, großzügig gerechnet */
  programm: number;
  spieldateien: number;
  /** Je Liste höchstens 20 Namen */
  profile: { id: Id; bytes: number; zu_gross: string[]; ausgelassen: string[] }[];
}

export interface Stickwunsch {
  laufwerk: string;
  profile: Id[];
  konten: Id[];
  /** Neuer Stick: das künftige, mindestens 8 Zeichen. Vorhandener: seins. `null` nur ohne Konten. */
  passwort: string | null;
  /** Minecraft, Java und Mods; sonst lädt der Stick sie beim ersten Start. */
  spieldateien: boolean;
}

export interface Stickfertig {
  ordner: string;
  neu: boolean;
  /** Auf dem Stick lag schon eine neuere Fassung; die bleibt. */
  programm_behalten: boolean;
  profile: string[];
  /** Waren schon auf dem Stick und sind unverändert. */
  vorhanden: string[];
  /** Ihre Java-Argumente gelten nur auf diesem Rechner und fehlen auf dem Stick. */
  ohne_argumente: string[];
  /** Höchstens 20 */
  ausgelassen: string[];
  ausgelassen_gesamt: number;
  konten: number;
  dateien: number;
  bytes: number;
}

export interface Stickbefehle {
  stick_stand(): Stickstand;
  /** `passwort_falsch` ändert nichts. Danach `programm_start` noch einmal. */
  stick_entsperren(a: { passwort: string }): null;
  /** `alt` ist nur `null`, solange der Stick kein Passwort hat. Öffnet alle Daten neu. */
  stick_passwort_setzen(a: { alt: string | null; neu: string }): null;
  /** Passwort vergessen: legt die Konten beiseite, löscht nichts. Mit nativer Rückfrage; `false`: abgelehnt. */
  stick_zuruecksetzen(): boolean;
  /** Nur Wechseldatenträger, nie Festplatten. */
  stick_laufwerke(): Laufwerk[];
  /** Zählt alle Dateien, kann dauern. */
  stick_umfang(a: { vorgang: Id }): Stickumfang;
  /** Fortschritt in den Schritten `kopieren` und `pruefen`. Bis zum Ende davon lässt sich ohne Spuren abbrechen. */
  stick_erstellen(a: { wunsch: Stickwunsch; vorgang: Id }): Stickfertig;
  /** Schreibt alles fertig. Danach geht nur noch `fenster_schliessen`. */
  stick_beenden(): null;
}
