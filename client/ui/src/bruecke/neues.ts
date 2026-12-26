// Vertrag für Selbst-Update, Kanäle, Mod-Nachladen und Discord.
// An- und ausgeschaltet wird über die Einstellungen: `auto_check_updates`, `check_beta_channel`, `enable_discord_presence`.
import type { Fehler } from './typen';

export type Kanal = 'normal' | 'beta' | 'owner';

/** Womit der Spieler beschäftigt ist, wie es nur die Oberfläche weiß */
export type Beschaeftigt = 'anruf' | 'cape' | 'schnitt' | 'stick';

export type Updatestand =
  /** Dieser Bau aktualisiert sich nie selbst: Knopf und Einstellungen dazu ausblenden. */
  | { art: 'nicht_moeglich'; grund: 'entwicklung' | 'stick' | 'flatpak' | 'paket' }
  /** Noch nie geprüft, etwa weil automatische Updates aus sind */
  | { art: 'ungeprueft' }
  | { art: 'prueft' }
  | { art: 'aktuell'; geprueft: number }
  | {
      art: 'bereit';
      version: string;
      kanal: Kanal;
      /** Fremder Text (Markdown), vor dem Anzeigen bereinigen; kann leer sein */
      neuigkeiten: string;
      /** Schon heruntergeladen: Es fehlt nur noch Installieren und Neustart. */
      geladen: boolean;
      /** Solange gesetzt, scheitert `update_installieren` mit `spiel_laeuft` oder `laeuft_schon`. */
      haelt_auf: 'spiel' | 'vorgang' | Beschaeftigt | null;
    }
  /** `bytes_gesamt: null`: Größe unbekannt */
  | { art: 'laedt'; version: string; bytes: number; bytes_gesamt: number | null }
  /** Danach startet das Programm von selbst neu. */
  | { art: 'installiert'; version: string }
  /** Prüfen, Laden, Signatur oder Installieren ging schief. `version: null`: schon das Prüfen */
  | { art: 'fehler'; version: string | null; fehler: Fehler }
  /** Nur im Update-Fenster: Der Launcher startet jetzt ohne Update. */
  | { art: 'zeit_abgelaufen' };

export interface Neuigkeiten {
  version: string;
  /** Fremder Text (Markdown), vor dem Anzeigen bereinigen */
  text: string;
}

export interface Kanalstand {
  /** Woher das nächste Update käme */
  kanal: Kanal;
  /** `null`: nicht bekannt (abgemeldet oder Server nie erreicht). Den Beta-Schalter nur bei `true` zeigen. */
  beta_erlaubt: boolean | null;
  owner_erlaubt: boolean | null;
  /** Eine Testfassung läuft, die neuer ist als der gewählte Kanal: Es kommt nichts, bis der sie überholt. */
  wartet: boolean;
}

export interface Modstand {
  /** Welche Salami-Mod der nächste Start nimmt */
  quelle: 'mitgeliefert' | 'nachgeladen';
  version: string;
  kanal: Exclude<Kanal, 'owner'>;
  /** Letzte erfolgreiche Prüfung; `null`: noch nie */
  geprueft: number | null;
  /** Es gibt eine neuere Mod, sie verlangt aber mindestens diese Launcher-Version. */
  braucht_launcher: string | null;
  /** Das letzte Nachfragen ging schief; der genannte Stand gilt trotzdem. */
  fehler: Fehler | null;
}

export interface Neuesbefehle {
  /** Nur der Stand im Programm. Von selbst prüft es beim Start und alle vier Stunden, wenn `auto_check_updates` an ist. */
  update_stand(): Updatestand;
  /** Prüft sofort, auch wenn automatische Updates aus sind. Ein Fehler steht im Stand, der Befehl scheitert daran nicht. */
  update_suchen(): Updatestand;
  /**
   * Lädt (falls nötig), installiert und startet neu; Fortschritt als Ereignis `update`. Kommt beim Laden ein Spiel oder
   * Vorgang dazwischen, endet es wieder bei `bereit` mit `geladen`, und der Spieler entscheidet neu.
   */
  update_installieren(): null;
  /**
   * Hält Einbau und Neustart auf; `null`: wieder frei. Spätestens jede Minute wiederholen, sonst verfällt die Meldung
   * nach 150 Sekunden (hängende Oberfläche). Neuladen der Oberfläche hebt sie auf.
   */
  beschaeftigt_melden(a: { grund: Beschaeftigt | null }): null;
  /** Neuigkeiten der laufenden Version; `null`: keine bekannt. Ob sie schon gezeigt wurden, merkt sich die Oberfläche. */
  update_neuigkeiten(): Neuigkeiten | null;
  /** Freigaben sind höchstens vier Stunden alt; Ereignis `kanal_geaendert`. */
  kanal_stand(): Kanalstand;
  modstand_lesen(): Modstand;
  /** Fragt sofort nach. Ein Fehler steht im Stand. */
  modstand_suchen(): Modstand;
  /** `nicht_gefunden`: Discord läuft nicht; das Programm versucht es still weiter. */
  discord_stand(): 'aus' | 'nicht_gefunden' | 'verbunden';
}

export interface Neuesereignisse {
  /** Jeder neue Stand, beim Laden höchstens zehnmal je Sekunde */
  update: Updatestand;
  /** Kontowechsel, Beta-Schalter oder neue Freigabe */
  kanal_geaendert: null;
  modstand_geaendert: null;
  /** Discord ging auf oder zu, oder die Anzeige wurde umgeschaltet: `discord_stand` neu lesen */
  discord_geaendert: null;
}
