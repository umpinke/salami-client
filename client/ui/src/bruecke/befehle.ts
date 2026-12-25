// Alle Befehle des Programms. Aufruf: `befehle.profil_kopieren({ profil, name, teile: null, vorgang })`.
// Jeder Aufruf kann mit `Fehler` aus typen.ts scheitern, auch mit nichts anderem.
// `vorgang` ist eine von der Oberfläche vergebene UUID (`neuerVorgang()`); dazu gehört das Ereignis `vorgang`.
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Dienstbefehle } from './dienste';
import type { Neuesbefehle } from './neues';
import type { Clipbefehle } from './clips';
import type { Stickbefehle } from './stick';
import type * as T from './typen';

type Id = T.Id;
type Marke = T.Marke;

export interface Befehle extends Dienstbefehle, Neuesbefehle, Stickbefehle, Clipbefehle {
  // Programm. Alles andere wartet, bis `programm_start` fertig ist.
  /** Scheitert mit `ordner_fehlt` (Datenträger weg) oder `datenbank_kaputt`. */
  programm_start(): T.Programmstart;
  programm_erneut_oeffnen(): T.Programmstart;
  /** Mit nativer Rückfrage. Danach eine Sicherung wiederherstellen. */
  datenbank_zuruecksetzen(): { programm: T.Programmstart; profile: number | null };
  /** Nativer Ordnerdialog; `vorgabe`: zurück zum normalen Ort. `null`: abgebrochen. Öffnet alle Daten neu. */
  spieldaten_verlegen(a: { vorgabe: boolean }): T.Programmstart | null;
  sprache_setzen(a: { sprache: T.Sprache }): null;
  vorgang_abbrechen(a: { vorgang: Id }): null;
  /** Nur `https` */
  link_oeffnen(a: { url: string }): null;
  text_kopieren(a: { text: string }): null;
  /** Nativer Dialog; leer: abgebrochen. Mehrere nur bei `inhalt`. */
  datei_waehlen(a: { zweck: T.Dateizweck }): T.Datei[];
  /**
   * Gewählte oder abgelegte Dateien in ein Profil übernehmen: Mods, Ressourcenpakete, Shader, Datenpakete, Welten.
   * Scheitert eine, gehen die anderen trotzdem; ihr Fehler steht in der Antwort. Modpacks gehen an `modpack_oeffnen`,
   * Skins an `skin_hinzufuegen`, andere Bilder an `profil_bild_setzen` oder `hintergrund_setzen`.
   */
  dateien_uebernehmen(a: { profil: Id; dateien: Marke[]; vorgang: Id }): T.Uebernommen[];
  /** Beim Start und bei jedem Ereignis `aussen` abholen. */
  aussen_abholen(): T.Aussen[];
  launcher_ordner_oeffnen(a: { ordner: T.Launcherordner }): null;
  /** Eigenes Hintergrundbild; `null`: keins. Anzeigen mit `bildVomHintergrund`. */
  hintergrund_lesen(): T.Hintergrund | null;
  /** `datei` aus `datei_waehlen({ zweck: 'bild' })` oder vom Ablegen; `null` entfernt das Bild. */
  hintergrund_setzen(a: { datei: Marke | null }): T.Hintergrund | null;

  // Hilfe und Aufräumen
  /** Protokoll des Launchers selbst, geschwärzt; `marke` und `menge` wie bei `lauf_protokoll` */
  launcher_protokoll(a: { marke: number; menge: number }): T.Protokollteil;
  /** Fehler der Oberfläche ins Protokoll des Launchers schreiben; höchstens 8.000 Zeichen */
  fehler_melden(a: { text: string }): null;
  /** „Log für Hilfe“: gesäuberter Text mit Angaben zum Rechner, Launcher-Protokoll und (falls genannt) dem Lauf. Nativer Speicherdialog; liefert den Dateinamen, `null`: abgebrochen. */
  hilfe_speichern(a: { lauf: string | null }): string | null;
  /** Derselbe Text in die Zwischenablage; liefert seine Länge in Zeichen. */
  hilfe_kopieren(a: { lauf: string | null }): number;
  /** Was sich gefahrlos löschen lässt und wie viel es bringt. Nie Welten, Profile, Mods. */
  aufraeumen_pruefen(): T.Aufraeumposten[];
  /** Scheitert mit `spiel_laeuft`, solange ein Spiel oder ein Vorgang läuft. Liefert, was wirklich frei wurde. */
  aufraeumen(a: { arten: T.Aufraeumart[] }): { dateien: number; bytes: number };

  // Fenster. Verschieben und Doppelklick: Attribut `data-tauri-drag-region` an der Titelleiste.
  fenster_zustand(): T.Fensterzustand;
  fenster_minimieren(): null;
  fenster_ziehen(): null;
  fenster_maximieren(): null;
  /** Schließt sofort, auch wenn noch Vorgänge laufen. Spiele laufen weiter. */
  /** Ohne `sofort` fragt das Programm erst nach, wenn noch etwas läuft. */
  fenster_schliessen(a: { sofort: boolean }): null;
  /** 0,7 bis 1,5 */
  fenster_zoom(a: { faktor: number }): null;

  // Profile
  profile_liste(): T.Profilliste;
  /** Eingeschaltete Mods je Profil-ID, ohne Salami-Pack und selbst hineingelegte Dateien */
  profile_modzahlen(): Record<Id, number>;
  profil_lesen(a: { profil: Id }): T.Profil;
  profil_anlegen(a: { angaben: T.NeuesProfil }): T.Profil;
  profil_aendern(a: { profil: Id; aenderung: T.Profilaenderung }): T.Profil;
  /** `datei` aus `datei_waehlen({ zweck: 'bild' })`; `null` entfernt das Bild. */
  profil_bild_setzen(a: { profil: Id; stelle: 'banner' | 'background'; datei: Marke | null }): T.Profil;
  profil_loeschen(a: { profil: Id }): T.Geloeschtes;
  /** `teile`: Pfade aus `profil_dateien`; `null`: alles */
  profil_kopieren(a: { profil: Id; name: string; teile: string[] | null; vorgang: Id }): T.Kopie;
  /** Bei `handladung` muss der Spieler noch Dateien holen. */
  profil_reparieren(a: { profil: Id; vorgang: Id }): null;
  /** `ordner`: Pfad aus dieser Liste, `null`: der Spielordner */
  profil_dateien(a: { profil: Id; ordner: string | null }): T.Ordnereintrag[];
  /** Bytes auf dem Datenträger; kann dauern */
  profil_groesse(a: { profil: Id }): number;
  profil_ordner_oeffnen(a: { profil: Id; ordner: T.Profilordner }): null;
  /** `laderVersion: null`: automatisch */
  profil_wechsel_pruefen(a: {
    profil: Id;
    minecraft: string;
    lader: T.Lader;
    laderVersion: string | null;
    vorgang: Id;
  }): T.Wechsel;
  profil_wechseln(a: { wechsel: Marke; vorgang: Id }): T.Handladungen | null;
  /** Nativer Speicherdialog; `null`: abgebrochen. `name` steht im Pack (höchstens 100 Zeichen), leer: Name des Profils. */
  profil_exportieren(a: {
    profil: Id;
    format: 'salamipack' | 'mrpack';
    name: string;
    version: string;
    auswahl: string[];
    vorgang: Id;
  }): T.Exportiert | null;
  /** Nativer Dialog, Prüfung und Rückfrage; `null`: abgebrochen */
  java_waehlen(a: { profil: Id }): T.JavaAngaben | null;
  /** Prüft das im Profil eingetragene Java. */
  java_testen(a: { profil: Id }): T.JavaAngaben;
  /** Sucht alle Java-Fassungen auf dem Rechner, neueste zuerst. Kann einige Sekunden dauern, höchstens etwa 20. */
  java_liste(): T.Javafund[];
  /** `java` aus `java_liste`; mit nativer Rückfrage wie `java_waehlen`. Zurück zu „automatisch“: `profil_aendern` mit `use_custom_java_path: false`. */
  java_uebernehmen(a: { profil: Id; java: Marke }): T.JavaAngaben;
  salami_pack(a: { minecraft: string }): T.Packmod[];

  // Papierkorb und Sicherungen
  papierkorb_liste(): T.Geloeschtes[];
  papierkorb_wiederherstellen(a: { name: string }): T.Profil;
  papierkorb_loeschen(a: { name: string }): null;
  sicherungen_liste(): T.Sicherung[];
  sicherung_erstellen(): null;
  sicherung_wiederherstellen(a: { name: string }): T.Wiederhergestellt;
  /** Nimmt das Wiederherstellen zurück, ohne zu fragen. */
  sicherung_zuruecknehmen(a: { zurueck: Marke }): null;

  // Gemeinsame Ordner
  gemeinsame_liste(): T.Gemeinsam[];
  gemeinsame_speichern(a: { gemeinsam: T.Gemeinsam }): null;
  gemeinsame_entfernen(a: { gemeinsam: string }): null;
  gemeinsame_zuordnungen(a: { profil: Id }): string[];
  gemeinsame_zuordnen(a: { profil: Id; gemeinsam: string }): null;
  /** `behalten`: Das Profil bekommt eine eigene Kopie. */
  gemeinsame_loesen(a: { profil: Id; gemeinsam: string; behalten: boolean; vorgang: Id }): null;

  // Konten
  konten_liste(): T.Konto[];
  /** Schritte kommen als Ereignis `anmeldung`. */
  konto_anmelden(a: { vorgang: Id }): T.Konto;
  konto_aktiv_setzen(a: { konto: Id }): null;
  konto_entfernen(a: { konto: Id }): null;

  // Start und Läufe
  /** `ordnerAnlegen`: nach `ordner_fehlt` bewusst mit leerem Ordner anfangen. `konto: null`: wie im Profil, sonst das aktive. */
  spiel_starten(a: {
    profil: Id;
    konto: Id | null;
    direkt: T.Direktstart | null;
    ordnerAnlegen: boolean;
    vorgang: Id;
  }): T.Gestartet;
  /** Laufende und die letzten beendeten, neueste zuerst */
  laeufe_liste(): T.Laufansicht[];
  lauf_beenden(a: { lauf: string }): null;
  laeufe_beenden(): null;
  /**
   * Ab `marke` (Beginn: 0) höchstens `menge` Bytes (bis 4 MiB), nur ganze Zeilen. Negative `marke`: so viele Bytes vor dem Ende
   * anfangen. Zum Mitlaufen alle paar hundert Millisekunden mit der letzten `marke` rufen; ohne Neues ist das billig.
   */
  lauf_protokoll(a: { lauf: string; marke: number; menge: number }): T.Protokollteil;
  /** Text des Absturzberichts; `null`: keiner da */
  lauf_absturzbericht(a: { lauf: string }): string | null;
  /** Vermutet den Grund; nie als sicher zeigen. Kann bei vielen Mods einen Moment dauern. */
  lauf_absturz_deuten(a: { lauf: string }): T.Absturzdeutung;
  /** Lädt das geschwärzte Protokoll zu mclo.gs und liefert den Link. */
  lauf_protokoll_hochladen(a: { lauf: string }): string;
  lauf_ordner_oeffnen(a: { lauf: string }): null;

  // Protokolldateien eines Profils
  /** `latest.log`, ältere, Absturzberichte und frühere Läufe, neueste zuerst */
  protokolle_liste(a: { profil: Id }): T.Protokolldatei[];
  /** `datei`: Kennung aus der Liste. Gepacktes kommt entpackt; `marke` und `menge` wie bei `lauf_protokoll`. */
  protokoll_lesen(a: { profil: Id; datei: string; marke: number; menge: number }): T.Protokollteil;
  /** Lädt die geschwärzte Datei (höchstens die letzten 24.000 Zeilen) zu mclo.gs und liefert den öffentlichen Link. */
  protokoll_hochladen(a: { profil: Id; datei: string }): string;
  /** Öffnet den Ordner, in dem die Datei liegt. */
  protokoll_ordner_oeffnen(a: { profil: Id; datei: string }): null;

  // Einstellungen und Versionen
  einstellungen_lesen(): T.Einstellungen;
  einstellungen_aendern(a: { aenderung: T.Einstellungsaenderung }): T.Einstellungen;
  minecraft_versionen(): T.Versionsliste;
  /** Scheitert mit `lader_fehlt`, wenn es den Lader für diese Version nicht gibt. */
  lader_versionen(a: { lader: T.Lader; minecraft: string }): T.Laderversion[];

  // Inhalte eines Profils
  inhalte_liste(a: { profil: Id }): T.Profilinhalte;
  inhalte_schalten(a: { profil: Id; inhalte: Id[]; an: boolean }): null;
  /** `inhalte` aus der Liste, `kennungen` eigener Dateien. Liefert die Marke für `inhalte_zurueckholen`. */
  inhalte_loeschen(a: { profil: Id; inhalte: Id[]; kennungen: string[] }): Marke;
  inhalte_zurueckholen(a: { zurueck: Marke }): null;
  /** Aktualisieren erlauben oder pausieren */
  inhalte_aktualisieren_erlauben(a: { profil: Id; inhalte: Id[]; erlaubt: boolean }): null;
  inhalte_aktualisierungen(a: { profil: Id; vorgang: Id }): T.Aktualisierungen;
  /** `inhalte: null`: alle */
  inhalte_aktualisieren(a: { profil: Id; inhalte: Id[] | null; vorgang: Id }): T.Aktualisiert;
  inhalte_planen(a: { profil: Id; wuensche: T.Wunsch[]; vorgang: Id }): T.Plan;
  inhalte_installieren(a: { plan: Marke; vorgang: Id }): T.Handladungen | null;
  /** Dateien aus `datei_waehlen({ zweck: 'inhalt' })` oder vom Ablegen */
  eigene_hinzufuegen(a: { profil: Id; dateien: Marke[] }): null;
  eigene_schalten(a: { profil: Id; kennungen: string[]; an: boolean }): null;
  /** Namen der eingeschalteten Mods, denen ohne diese etwas fehlt */
  mods_gebraucht(a: { profil: Id; inhalte: Id[]; kennungen: string[]; paket: string[] }): string[];
  /** Mods des Salami-Pakets, an deren Stelle eine des Spielers läuft */
  paket_ersetzt(a: { profil: Id }): T.Ersetzt[];
  /** Sucht im Download-Ordner; liefert, was noch fehlt. Alle paar Sekunden aufrufen, danach den Vorgang wiederholen. */
  handladung_pruefen(a: { hand: Marke }): T.Handladung[];
  /** Anderen Ordner nativ wählen und dort suchen */
  handladung_ordner_waehlen(a: { hand: Marke }): T.Handladung[];

  // Suche auf den Plattformen
  plattform_suche(a: { plattform: T.Plattform; suche: T.Suche }): T.Trefferliste;
  plattform_projekt(a: { plattform: T.Plattform; projekt: string }): T.Projekt;
  /** Kurzangaben zu mehreren Projekten; Unbekannte fehlen. */
  plattform_projekte(a: { plattform: T.Plattform; projekte: string[] }): T.Kurzinfo[];
  plattform_versionen(a: {
    plattform: T.Plattform;
    projekt: string;
    minecraft: string | null;
    lader: T.Lader[];
  }): T.Version[];
  /** Fremder Text, vor dem Anzeigen bereinigen */
  plattform_aenderungen(a: { plattform: T.Plattform; version: string }): string;
  plattform_kategorien(a: { plattform: T.Plattform; bereich: T.Bereich }): T.Kategorie[];

  // Modpacks
  modpack_oeffnen(a: { datei: Marke; vorgang: Id }): T.Paket;
  modpack_laden(a: { plattform: T.Plattform; version: string; vorgang: Id }): T.Paket;
  /** `ohne`: abgewählte Einträge aus `vorschau.optional`; `name: null`: Name des Packs */
  modpack_anlegen(a: { paket: Marke; name: string | null; ohne: Id[]; vorgang: Id }): T.Angelegt;
  modpack_umstellen(a: { profil: Id; paket: Marke; ohne: Id[]; vorgang: Id }): T.Umgestellt;
  modpack_verwerfen(a: { paket: Marke }): null;

  // Umzug aus anderen Launchern
  /** `ordner: null`: an den üblichen Orten; sonst aus `datei_waehlen({ zweck: 'launcherordner' })` */
  umzug_suchen(a: { ordner: Marke | null; vorgang: Id }): T.Instanz[];
  umzug_vorschau(a: { instanz: Marke; vorgang: Id }): T.Umzugsvorschau;
  umzug_importieren(a: { instanz: Marke; auswahl: T.Umzugsauswahl; vorgang: Id }): T.Umzug;

  // Welten und Server
  welten_liste(a: { profil: Id }): T.Welt[];
  welt_kopieren(a: { profil: Id; welt: string; nach: Id; name: string; vorgang: Id }): T.NeueWelt;
  /** Zweck `welt` (ZIP) oder `weltordner` */
  welt_importieren(a: { profil: Id; datei: Marke; vorgang: Id }): T.NeueWelt;
  /** Als ZIP, Ziel im nativen Dialog; `null`: abgebrochen. `welt_importieren` liest es wieder ein. */
  welt_sichern(a: { profil: Id; welt: string; vorgang: Id }): { name: string; ausgelassen: string[] } | null;
  /** Beschädigte Welt mit `rettbar`: letzten heilen Stand nehmen, die kaputte Datei bleibt daneben liegen */
  welt_retten(a: { profil: Id; welt: string }): null;
  /** Liefert den Namen im Papierkorb für `welt_zurueckholen`. */
  welt_loeschen(a: { profil: Id; welt: string }): string;
  /** Liefert den Ordner der Welt; war der alte Name vergeben, hat er eine Zahl dahinter. */
  welt_zurueckholen(a: { profil: Id; welt: string; abgelegt: string }): string;
  welt_ordner_oeffnen(a: { profil: Id; welt: string }): null;
  server_liste(a: { profil: Id }): T.Serverliste;
  /** `stelle: null` hängt an, sonst wird dieser Eintrag geändert. Bei `liste_veraendert` neu laden. */
  server_speichern(a: { profil: Id; stand: string; stelle: number | null; angaben: T.Serverangaben }): T.Serverliste;
  server_loeschen(a: { profil: Id; stand: string; stelle: number }): T.Serverliste;
  /** Nennt jede bisherige Stelle genau einmal. */
  server_sortieren(a: { profil: Id; stand: string; reihenfolge: number[] }): T.Serverliste;
  server_status(a: { adresse: string }): T.Serverstatus;

  // Screenshots. Bilder: `bildVomScreenshot`.
  screenshots_liste(a: { profil: Id }): T.Screenshot[];
  screenshots_loeschen(a: { profil: Id; namen: string[] }): null;
  screenshot_kopieren(a: { profil: Id; name: string }): null;

  // Skins und Mojang-Capes. `konto: null`: das aktive
  skins_liste(): T.Skinsammlung;
  skin_hinzufuegen(a: { quelle: T.Skinquelle; name: string | null; arme: T.Arme | null }): T.Skin;
  skin_aendern(a: { skin: string; name: string; arme: T.Arme }): null;
  skin_loeschen(a: { skin: string }): null;
  skin_tragen(a: { skin: string }): T.Aussehen;
  cape_waehlen(a: { cape: string | null }): T.Aussehen;
  aussehen(a: { konto: Id | null }): T.Aussehen;
}

export type Befehl = keyof Befehle;
export type Eingabe<B extends Befehl> = Parameters<Befehle[B]>;
export type Ausgabe<B extends Befehl> = ReturnType<Befehle[B]>;
/** Je Befehl eine Funktion; auch die Form eines nachgebauten Backends. */
export type Aufrufe = { [B in Befehl]: (...a: Eingabe<B>) => Promise<Ausgabe<B>> };

/** Die einzige Stelle, die Tauri kennt. Im Browser ersetzt `verbindungSetzen` sie durch einen Nachbau. */
export interface Verbindung {
  rufe(befehl: Befehl, argumente?: object): Promise<unknown>;
  hoere(ereignis: string, empfangen: (daten: unknown) => void): Promise<() => void>;
  bild(pfad: string): string;
}

const tauri: Verbindung = {
  rufe: (befehl, argumente) => invoke(befehl, { ...argumente }),
  hoere: (ereignis, empfangen) => listen(ereignis, (e) => empfangen(e.payload)),
  bild: (pfad) => convertFileSrc(pfad, 'salami-bild'),
};

let verbindung = tauri;

/** Vor dem ersten Aufruf benutzen. */
export function verbindungSetzen(neu: Verbindung): void {
  verbindung = neu;
}

export function verbindungLesen(): Verbindung {
  return verbindung;
}

export const befehle = new Proxy({} as Aufrufe, {
  get: (_, name) => (argumente?: object) => verbindung.rufe(name as Befehl, argumente),
});

export const neuerVorgang = (): T.Id => crypto.randomUUID();

/** Bricht eine Ausnahme aus einem Befehl auf die vereinbarte Form herunter. */
export function istFehler(f: unknown): f is T.Fehler {
  return typeof f === 'object' && f !== null && 'code' in f && 'titel' in f;
}

/** Adresse eines Bildes oder Films aus dem Programm */
export const bildadresse = (pfad: string): string => verbindung.bild(pfad);

export const bildVomScreenshot = (profil: T.Id, name: string): string =>
  verbindung.bild(`screenshot/${profil}/${name}`);

/** Verkleinert, höchstens `kante` breit und hoch (64 bis 1024) */
export const bildVomScreenshotKlein = (profil: T.Id, name: string, kante: number): string =>
  verbindung.bild(`vorschau/${kante}/${profil}/${name}`);

/** Nur aufrufen, wenn das Profil dieses Bild hat. `fassung` (beliebig) erzwingt nach einem Wechsel neues Laden. */
export const bildVomProfil = (profil: T.Id, stelle: 'banner' | 'background', fassung = 0): string =>
  `${verbindung.bild(`profil/${profil}/${stelle}`)}?${fassung}`;

/** `fassung` aus `hintergrund_lesen` */
export const bildVomHintergrund = (fassung: string): string => verbindung.bild(`hintergrund/${fassung}`);
