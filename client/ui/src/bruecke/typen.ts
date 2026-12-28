// Datentypen der Brücke, genau so, wie das Programm sie als JSON schickt. Feldnamen nicht umbenennen.
// Zeiten sind Unix-Millisekunden, wenn nichts anderes dabeisteht.

import type { Dienstcode } from './dienste';

export type Id = string;
/** Kennung, unter der das Programm sich etwas merkt (gewählte Datei, Plan, Paket …). Gilt, bis es verfällt. */
export type Marke = string;
export type Json = null | boolean | number | string | Json[] | { [name: string]: Json };
export type Sprache = 'de' | 'en';
/** Hinweis des Kerns in beiden Sprachen */
export interface Text {
  de: string;
  en: string;
}

// ---------------------------------------------------------------- Fehler

/** Codes, auf die die Oberfläche besonders reagiert. Alle übrigen zeigt sie mit `titel` und `text`. */
export type BesondererCode =
  | Dienstcode
  | 'abgebrochen'
  | 'ordner_fehlt'
  | 'bestaetigung_noetig'
  | 'neuanmeldung_noetig'
  | 'kein_konto'
  | 'kinderkonto'
  | 'handladung'
  | 'datenbank_kaputt'
  | 'laeuft_schon'
  | 'spiel_laeuft'
  | 'lader_fehlt'
  | 'liste_veraendert'
  | 'verfallen'
  | 'kein_curseforge';

export interface Fehler {
  code: BesondererCode | (string & {});
  /** Was passiert ist, in der Sprache aus `sprache_setzen` */
  titel: string;
  /** Was der Spieler tun kann; kann leer sein */
  text: string;
  /** Nur auf Wunsch zeigen */
  technisch?: string;
  /** Der Spieler hat selbst abgebrochen: keine Fehlermeldung zeigen. */
  abbruch: boolean;
  /** bei `zu_viele_anfragen`: Sekunden bis zum nächsten Versuch, falls bekannt */
  warten?: number;
  /** bei `ordner_fehlt` */
  pfad?: string;
  /** bei `bestaetigung_noetig`: Der Spieler hat im nativen Fenster abgelehnt. */
  risiken?: Risiko[];
  /** bei `handladung` */
  hand?: Handladungen;
}

export interface Risiko {
  art: 'befehl' | 'java' | 'javaargument' | 'spielargument' | 'ordner';
  wert: string;
}

// ---------------------------------------------------------------- Programm

export interface Programmstart {
  version: string;
  system: 'linux' | 'windows' | 'macos';
  entwicklung: boolean;
  /** Sprache des Systems; was nicht Deutsch ist, wird Englisch. */
  sprache: Sprache;
  /** Arbeitsspeicher des Rechners in MiB */
  arbeitsspeicher: number;
  /** Mit CurseForge-Schlüssel gebaut? */
  curseforge: boolean;
  /** Mit Microsoft-Kennung gebaut? Sonst geht keine Anmeldung. */
  anmeldung_moeglich: boolean;
  uebernahme: Bericht;
  /** So viele Konten kamen gerade aus dem alten Launcher. */
  neue_konten: number;
  /** Der Launcher läuft trotzdem, der Spieler soll es aber erfahren. */
  fehler: Fehler[];
  /** Beiseitegelegte kaputte Dateien */
  kaputte_einstellungen: string | null;
  kaputte_konten: string[];
}

export interface Bericht {
  herkunft: 'nichts' | 'datenbank' | 'profiles_json';
  /** Namen der übernommenen Profile */
  profile: string[];
  inhalte: number;
  gemeinsame: number;
  uebersprungen: { art: 'profil' | 'inhalt' | 'gemeinsam'; name: string; grund: Text }[];
  hinweise: Text[];
  vermisst: { id: Id; name: string; gesucht: string }[];
  vollstaendig: boolean;
}

export interface Fensterzustand {
  maximiert: boolean;
  fokus: boolean;
}

export type Dateizweck = 'modpack' | 'inhalt' | 'welt' | 'weltordner' | 'skin' | 'bild' | 'launcherordner' | 'cape' | 'chat';

/** Vom Spieler im nativen Dialog gewählt oder auf das Fenster gezogen */
export interface Datei {
  datei: Marke;
  name: string;
  ordner: boolean;
  /** Nach dem Inhalt erkannt. Schwebt die Datei noch über dem Fenster, nur nach der Endung; `null`: noch unklar. */
  art: Dateiart | null;
}

/**
 * `skin`: PNG in Skin-Größe, `bild`: jedes andere Bild, auch Capes; `clip`: MP4 oder WebM. Weltordner zählen als `welt`, alle anderen Ordner als `unbekannt`.
 */
export type Dateiart =
  | InhaltArt
  | 'modpack'
  | 'welt'
  | 'skin'
  | 'bild'
  | 'clip'
  | 'unbekannt';

export interface Uebernommen {
  datei: Marke;
  name: string;
  art: Dateiart;
  /** Ordnername der neuen Welt */
  welt: string | null;
  /** `null`: hat geklappt */
  fehler: Fehler | null;
}

/** `spieldaten`: der verlegte Ordner, sonst dasselbe wie `daten` */
export type Launcherordner = 'daten' | 'spieldaten' | 'protokolle' | 'papierkorb';

export interface Hintergrund {
  /** Ändert sich mit dem Bild */
  fassung: string;
}

/**
 * `zwischenspeicher`: Vorschaubilder der Screenshots; `entpacktes`: Bibliotheken, die der nächste Start neu entpackt;
 * `laeufe`: Protokolle früherer Läufe außer den fünf neuesten; `reste`: abgebrochene Downloads und Installationen.
 */
export type Aufraeumart = 'zwischenspeicher' | 'entpacktes' | 'laeufe' | 'reste';

export interface Aufraeumposten {
  art: Aufraeumart;
  dateien: number;
  bytes: number;
}

// ---------------------------------------------------------------- Profile

export type Lader = 'vanilla' | 'fabric' | 'quilt' | 'forge' | 'neoforge';

export interface Speicher {
  /** MiB */
  min: number;
  max: number;
}

export type Spielordner =
  | { type: 'eigener' }
  | { type: 'gemeinsamer'; path: string }
  | { type: 'fremder'; path: string };

export interface PackMod {
  mod_id: string;
  game_version: string;
  loader: Lader;
}

export type Bildquelle =
  | { type: 'url'; url: string }
  | { type: 'relativePath' | 'relativeProfile' | 'absolutePath'; path: string }
  | { type: 'base64'; data: string; mime_type: string | null };

/** Zum Anzeigen immer `bildVomProfil` benutzen, nie die Quelle selbst. */
export interface Bild {
  source: Bildquelle;
}

export type Herkunft =
  | { type: 'modrinth'; project_id: string; version_id: string }
  | { type: 'curse_forge'; project_id: number; file_id: number };

export interface Modpack {
  source: Herkunft;
  file_hash: string | null;
}

export interface ProfilEinstellungen {
  /** `null`: Vorgabe aus den Launcher-Einstellungen */
  memory: Speicher | null;
  java_path: string | null;
  use_custom_java_path: boolean;
  resolution: { width: number; height: number } | null;
  fullscreen: boolean;
  extra_game_args: string[];
  custom_jvm_args: string | null;
  /** Mit Punkt ein Server, sonst eine Welt */
  quick_play_path: string | null;
}

export interface Profil {
  id: Id;
  name: string;
  path: string;
  game_folder: Spielordner;
  game_version: string;
  loader: Lader;
  /** `null`: automatisch die empfohlene */
  loader_version: string | null;
  created: number;
  last_played: number | null;
  playtime_seconds: number;
  group: string | null;
  pinned: boolean;
  description: string | null;
  preferred_account_id: Id | null;
  /** Standardprofile lassen sich nicht löschen und nehmen Speicher und Java-Argumente der Launcher-Einstellungen. */
  is_standard_version: boolean;
  client_pack: boolean;
  disabled_pack_mods: PackMod[];
  banner: Bild | null;
  background: Bild | null;
  modpack_info: Modpack | null;
  settings: ProfilEinstellungen;
}

export interface Kaputt {
  id: string;
  grund: string;
}

export interface Profilliste {
  profile: Profil[];
  /** Nicht lesbare Einträge; sie bleiben in den Daten. */
  kaputt: Kaputt[];
}

export interface NeuesProfil {
  name: string;
  minecraft: string;
  lader: Lader;
  /** Fehlt: automatisch */
  lader_version?: string | null;
  gruppe?: string | null;
  speicher?: Speicher | null;
  /** Spielordner mit den anderen Profilen der Gruppe teilen; verlangt `gruppe`. */
  gemeinsam?: boolean;
  salami_pack: boolean;
}

/**
 * Nur genannte Felder ändern sich; `null` leert ein Feld. `settings` wird ebenso feldweise geändert.
 * Version und Lader ändert `profil_wechseln`, das eigene Java `java_waehlen`, Bilder `profil_bild_setzen`.
 */
export type Profilaenderung = Partial<
  Pick<
    Profil,
    | 'name'
    | 'group'
    | 'pinned'
    | 'description'
    | 'preferred_account_id'
    | 'client_pack'
    | 'disabled_pack_mods'
    | 'loader_version'
  >
> & { settings?: Partial<Omit<ProfilEinstellungen, 'java_path'>> };

export interface Kopie {
  profil: Profil;
  ausgelassen: string[];
}

export interface Ordnereintrag {
  /** Mit `/` getrennt, relativ zum Spielordner */
  pfad: string;
  ordner: boolean;
  /** Bei Ordnern 0 */
  bytes: number;
}

export type Profilordner = 'spiel' | 'mods' | 'resourcepacks' | 'shaderpacks' | 'saves' | 'screenshots' | 'logs' | 'absturzberichte';

export interface Geloeschtes {
  /** Kennung für den Papierkorb */
  name: string;
  geloescht: number;
  profil: Profil;
  mit_ordner: boolean;
}

export interface Sicherung {
  name: string;
  /** ISO 8601 */
  zeit: string;
}

export interface Wiederhergestellt {
  profile: number;
  kaputt: number;
  /** Für `sicherung_zuruecknehmen` */
  zurueck: Marke;
}

/** Was ein Wechsel von Version oder Lader für die Mods heißt */
export interface Wechsel {
  wechsel: Marke;
  minecraft: string;
  lader: Lader;
  lader_version: string | null;
  bleibt: string[];
  neu: Aktualisierung[];
  fehlt: string[];
  fehler: Plattformfehler[];
}

export interface JavaAngaben {
  programm: string;
  haupt: number;
  bauart: 'x64' | 'x86' | 'arm64';
}

export interface Javafund extends JavaAngaben {
  java: Marke;
  /** Vollständig, z. B. „21.0.5“ */
  version: string;
  bit64: boolean;
  /** `launcher`: von uns geladen; `umgebung`: aus JAVA_HOME oder PATH; `system`: an einem üblichen Ort */
  herkunft: 'launcher' | 'umgebung' | 'system';
}

export interface Packmod {
  id: string;
  name: string;
  braucht: string[];
  /** Gibt es sie für diese Minecraft-Version? */
  verfuegbar: boolean;
}

// ---------------------------------------------------------------- Gemeinsame Ordner

export type ZielArt =
  | { type: 'dir_link' }
  | { type: 'file_merge'; format: 'minecraft_options' | 'plain_key_value'; local_keys: string[] }
  | { type: 'file_copy' }
  | { type: 'mods' };

export interface Gemeinsam {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  sort_order: number;
  targets: { id: string; path: string; enabled: boolean; kind: ZielArt; external_path: string | null }[];
  mods: {
    id: string;
    data: Inhalt;
    version_overrides: Record<string, { type: 'pin'; version_id: string } | { type: 'disabled' }>;
    icon_url: string | null;
  }[];
}

// ---------------------------------------------------------------- Konten

export interface Konto {
  id: Id;
  name: string;
  aktiv: boolean;
  /** Unix-**Sekunden**, 0 ohne Token */
  ablauf: number;
  neuanmeldung_noetig: boolean;
}

export type Anmeldeschritt =
  | { art: 'browser_geoeffnet'; adresse: string }
  /** Die Anmeldung wartet trotzdem; Adresse zum Kopieren anbieten. */
  | { art: 'browser_fehlgeschlagen'; adresse: string }
  | { art: 'fenster_geoeffnet' }
  | { art: 'antwort_erhalten' };

// ---------------------------------------------------------------- Start und Läufe

export type Direktstart = { art: 'welt'; ordner: string } | { art: 'server'; adresse: string };

export interface Lauf {
  id: string;
  /** ID des Profils */
  profil: string;
  minecraft: string;
  lader: { art: 'fabric' | 'quilt' | 'neoforge' | 'forge'; version: string } | null;
  spielordner: string;
  begonnen: number;
  spiel: { pid: number; start: string } | null;
  begleiter: { pid: number; start: string } | null;
  ende: Laufende | null;
}

export interface Laufende {
  dauer_sekunden: number;
  code: number | null;
  signal: number | null;
  grund: { art: 'normal' } | { art: 'beendet' } | { art: 'absturz'; bericht: string | null };
}

/** Wo sich eine Mod schalten lässt */
export type Modort = { ort: 'inhalt'; id: Id } | { ort: 'eigene'; kennung: string } | { ort: 'paket'; id: string };

export interface Absturzdeutung {
  /** `speicher_spiel`: der eingestellte reichte nicht; `speicher_rechner`: der Rechner hatte nicht genug frei */
  art: 'speicher_spiel' | 'speicher_rechner' | 'java_alt' | 'java_argument' | 'fehlt' | 'fassung' | 'grafik' | 'platte_voll' | null;
  mods: ({ name: string } & Modort)[];
  /** Bei `fehlt` und `fassung`: wer was verlangt */
  verlangt: { mod_name: string; braucht: string }[];
  /** Text der Logzeile, bei der man am besten anfängt */
  stelle: string | null;
}

export interface Ersetzt {
  /** ID im Salami-Paket */
  paket: string;
  eintrag: Modort;
}

export type Laufansicht = Lauf & {
  laeuft: boolean;
  /** Bytes */
  speicher: number | null;
};

export interface Gestartet {
  lauf: Lauf;
  hinweise: Text[];
}

export interface Protokollstueck {
  text: string;
  /** Hier geht es beim nächsten Aufruf weiter. */
  marke: number;
}

export interface Protokollteil extends Protokollstueck {
  /** Hier fängt `text` an. Kleiner als die letzte `marke`: Die Datei hat neu begonnen, Bisheriges ist überholt. */
  beginn: number;
  /** Bis zum jetzigen Ende gelesen; ein laufendes Spiel schreibt danach weiter. */
  fertig: boolean;
  /** Gepackte Datei größer als 64 MiB: Dahinter kommt noch etwas, das wir nicht zeigen. */
  abgeschnitten: boolean;
}

export interface Protokolldatei {
  /** Kennung für `protokoll_lesen` und die anderen */
  datei: string;
  /** Zum Anzeigen: Dateiname; bei Läufen deren Kennung */
  name: string;
  /** `aktuell`: latest.log; `absturz`: Bericht von Minecraft oder Java; `lauf`: vom Launcher mitgeschriebene Ausgabe */
  art: 'aktuell' | 'aelter' | 'absturz' | 'lauf';
  /** Auf dem Datenträger, also gepackt */
  bytes: number;
  gepackt: boolean;
  geaendert: number;
}

// ---------------------------------------------------------------- Vorgänge

export type Schritt =
  | 'version'
  | 'java'
  | 'fabric'
  | 'modlader'
  | 'bibliotheken'
  | 'assets'
  | 'mods'
  | 'entpacken'
  | 'befehl'
  | 'start'
  /** Nur bei Welten und beim Umzug aus anderen Launchern */
  | 'kopieren'
  | 'zuordnen'
  /** Nur beim USB-Stick */
  | 'pruefen';

export type Vorgangshinweis =
  | { art: 'offline'; dienst: string }
  | { art: 'java_ersetzt'; grund: string }
  | { art: 'konto_offline' }
  | { art: 'weltstart_nicht_moeglich' }
  | { art: 'mod_vom_spieler'; datei: string };

export type Vorgangsereignis =
  | { art: 'schritt'; schritt: Schritt }
  | {
      art: 'fortschritt';
      schritt: Schritt;
      dateien: number;
      /** 0: unbekannt, dann zählen die Bytes */
      dateien_gesamt: number;
      bytes: number;
      bytes_gesamt: number;
    }
  | { art: 'hinweis'; hinweis: Vorgangshinweis };

// ---------------------------------------------------------------- Einstellungen und Versionen

export interface Einstellungen {
  version: number;
  is_experimental: boolean;
  auto_check_updates: boolean;
  check_beta_channel: boolean;
  /** 1 bis 10 */
  concurrent_downloads: number;
  concurrent_io_limit: number;
  enable_discord_presence: boolean;
  profile_grouping_criterion: string;
  open_logs_after_starting: boolean;
  hide_on_process_start: boolean;
  last_played_profile: Id | null;
  hooks: { pre_launch: string | null; wrapper: string | null; post_exit: string | null };
  global_memory_settings: Speicher;
  global_custom_jvm_args: string | null;
  custom_game_directory: string | null;
  use_browser_based_login: boolean;
  log_level: 'error' | 'warn' | 'info' | 'debug' | 'trace';
  /** Fehlt: Die Mod entscheidet. */
  salami_theme?: boolean;
  salami_look: string | null;
  salami_app_sync: boolean;
  salami_app_clips: boolean;
  prefer_high_performance_gpu: boolean;
}

/** Nur genannte Felder ändern sich. Den Spieldaten-Ordner ändert `spieldaten_verlegen`. */
export type Einstellungsaenderung = Partial<
  Omit<Einstellungen, 'version' | 'is_experimental' | 'last_played_profile' | 'custom_game_directory' | 'hooks'>
> & { hooks?: Partial<Einstellungen['hooks']> };

export interface Versionsliste {
  latest: { release: string; snapshot: string };
  /** Neueste zuerst; `releaseTime` ISO 8601 */
  versions: { id: string; type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'; releaseTime: string }[];
}

export interface Laderversion {
  version: string;
  stabil: boolean;
}

// ---------------------------------------------------------------- Inhalte

export type InhaltArt = 'mod' | 'ressourcenpaket' | 'shader' | 'datenpaket';
export type Bereich = InhaltArt | 'modpack';
export type Plattform = 'modrinth' | 'curse_forge';

export type Quelle =
  | { type: 'local'; file_name: string }
  | { type: 'url'; url: string; file_name: string }
  | { type: 'maven'; coordinates: string; repository_url: string | null }
  | { type: 'embedded'; name: string }
  | {
      type: 'modrinth';
      project_id: string;
      version_id: string;
      file_name: string;
      download_url: string | null;
      file_hash_sha1: string | null;
      file_hash_sha512?: string;
    }
  | {
      type: 'curse_forge';
      project_id: number;
      file_id: number;
      file_name: string;
      download_url: string | null;
      file_hash_sha1: string | null;
      file_fingerprint: number | null;
    };

export interface Inhalt {
  id: Id;
  kind: InhaltArt;
  source: Quelle;
  file_name_override: string | null;
  display_name: string | null;
  version: string | null;
  game_versions: string[];
  associated_loader: Lader | null;
  enabled: boolean;
  updates_enabled: boolean;
  /** Gesetzt: stammt aus dem Modpack. */
  modpack_origin: string | null;
  force_include_versions: string[];
}

/** Datei, die der Spieler selbst in den Ordner gelegt hat */
export interface EigeneDatei {
  /** Kennung für `eigene_schalten` und `inhalte_loeschen` */
  kennung: string;
  pfad: string;
  name: string;
  art: InhaltArt;
  an: boolean;
  groesse: number;
  angaben: { lader: Lader; id: string; name: string; version: string; beschreibung: string }[];
}

export interface Profilinhalte {
  inhalte: Inhalt[];
  eigene: EigeneDatei[];
  kaputt: Kaputt[];
}

export interface Suche {
  text?: string;
  bereich?: Bereich;
  minecraft?: string[];
  lader?: Lader[];
  kategorien?: string[];
  seite?: 'client' | 'server' | null;
  sortierung?: 'relevanz' | 'downloads' | 'beliebt' | 'neu' | 'aktualisiert';
  ab?: number;
  anzahl: number;
}

export interface Trefferliste {
  treffer: Kurzinfo[];
  gesamt: number;
}

export interface Kurzinfo {
  plattform: Plattform;
  projekt: string;
  titel: string;
  beschreibung: string;
  autor: string | null;
  bild: string | null;
  downloads: number;
  geaendert: string | null;
  minecraft: string[];
  lader: Lader[];
  kategorien: string[];
  bereich: Bereich | null;
  webseite: string | null;
}

export type Bedarf = 'noetig' | 'moeglich' | 'nie';

export interface Projekt {
  info: Kurzinfo;
  /** Fremder Text: vor dem Anzeigen bereinigen. Modrinth schickt Markdown, CurseForge HTML. */
  text: string;
  text_ist_html: boolean;
  /** Wo ein Projekt gebraucht wird; `null`: Die Plattform sagt nichts dazu (CurseForge nie). */
  seiten: { client: Bedarf; server: Bedarf } | null;
  lizenz: string | null;
  galerie: { url: string; titel: string | null }[];
  links: { art: 'quelltext' | 'fehler' | 'wiki' | 'discord'; url: string }[];
  mitwirkende: { name: string; rolle: string | null; bild: string | null }[];
}

export interface Kategorie {
  id: string;
  name: string;
  gruppe: string | null;
}

export interface Version {
  plattform: Plattform;
  projekt: string;
  id: string;
  name: string;
  nummer: string;
  reife: 'alpha' | 'beta' | 'fertig';
  minecraft: string[];
  lader: Lader[];
  datenpaket: boolean;
  veroeffentlicht: string;
  datei: {
    name: string;
    /** `null`: Der Autor sperrt Downloads außerhalb der Webseite. */
    url: string | null;
    groesse: number | null;
    sha1: string | null;
    sha512: string | null;
    fingerabdruck: number | null;
  };
  abhaengigkeiten: {
    bezug: 'noetig' | 'optional' | 'unvertraeglich';
    projekt: string | null;
    version: string | null;
    datei: string | null;
  }[];
}

export interface Wunsch {
  plattform: Plattform;
  projekt: string;
  /** Fehlt: die beste passende */
  version?: string | null;
  art: InhaltArt;
}

export interface Plan {
  plan: Marke;
  posten: {
    version: Version;
    titel: string;
    art: InhaltArt;
    /** Titel dessen, der es braucht; `null`: selbst gewünscht */
    fuer: string | null;
    ersetzt: Id | null;
    unpassend: boolean;
  }[];
  optional: Kurzinfo[];
  konflikte: { titel: string; mit: string }[];
  fehlt: { titel: string; fuer: string }[];
  einschalten: Id[];
}

export interface Aktualisierung {
  inhalt: Id;
  art: InhaltArt;
  version: Version;
}

export interface Plattformfehler {
  plattform: Plattform;
  fehler: Fehler;
}

export interface Aktualisierungen {
  neu: Aktualisierung[];
  fehler: Plattformfehler[];
}

export interface Aktualisiert {
  neu: string[];
  hand: Handladungen | null;
  fehler: Plattformfehler[];
}

/** Dateien, die der Spieler selbst im Browser laden muss; siehe `handladung_pruefen`. */
export interface Handladungen {
  hand: Marke;
  dateien: Handladung[];
}

export interface Handladung {
  inhalt: Id;
  titel: string;
  link: string | null;
  dateiname: string;
  groesse: number | null;
  sha1: string;
  ziel: string;
}

// ---------------------------------------------------------------- Modpacks und Umzug

export interface Paketvorschau {
  /** `geteilt`: aus `teilen_einloesen` */
  format: 'mrpack' | 'curse_forge' | 'salamipack' | 'geteilt';
  name: string;
  version: string;
  beschreibung: string;
  minecraft: string;
  lader: Lader;
  lader_version: string | null;
  inhalte: Inhalt[];
  /** Davon abwählbar */
  optional: Id[];
  dateien: string[];
  groesse_download: number;
  groesse_entpackt: number;
  programme: string[];
  unbekannte_mods: string[];
  /** Bekannte Mods, die Skripte ohne Schranken oder Befehle des Systems ausführen */
  skript_mods: string[];
  fremde_quellen: string[];
  ignoriert: string[];
  fehlt: string[];
  /** Jede einzelne Datei kennt eine Plattform. Nur dann darf das so dastehen. */
  alles_bekannt: boolean;
}

export interface Paket {
  paket: Marke;
  vorschau: Paketvorschau;
  /** Beim Anlegen fragt das Programm mit einem nativen Fenster nach. */
  braucht_zustimmung: boolean;
  herkunft: Herkunft | null;
}

export interface Angelegt {
  profil: Profil;
  hand: Handladungen | null;
}

export interface Umgestellt {
  hand: Handladungen | null;
  /** Hier liegen vom Spieler geänderte Dateien, die das Pack ersetzt hat. */
  sicherung: string | null;
}

export interface Exportiert {
  /** Dateiname des fertigen Packs */
  name: string;
  /** Was nicht hineinkonnte */
  ausgelassen: string[];
}

export type Umzugsbereich = 'mods' | 'config' | 'einstellungen' | 'welten' | 'pakete' | 'screenshots';

export interface Instanz {
  /** Kennung für Vorschau und Import */
  instanz: Marke;
  launcher: 'prism' | 'multi_mc' | 'modrinth' | 'curse_forge' | 'at_launcher';
  name: string;
  ordner: string;
  spielordner: string;
  minecraft: string | null;
  lader: { art: 'bekannt'; lader: Lader; version: string | null } | { art: 'unbekannt'; name: string };
  speicher: Speicher | null;
  kaputt: boolean;
  besonderheiten: string[];
}

export interface UmzugAusgelassen {
  pfad: string;
  grund: 'verknuepfung' | 'sonderdatei' | 'nicht_lesbar' | 'doppelt';
}

export interface Umzugsvorschau {
  bereiche: { bereich: Umzugsbereich; dateien: number; bytes: number }[];
  /** Fertige Sätze in der gewählten Sprache; `art` zum Unterscheiden */
  warnungen: { art: Umzugswarnung; text: string }[];
  ausgelassen: UmzugAusgelassen[];
}

export type Umzugswarnung =
  /** Der Import verweigert sich, bis das Spiel beendet ist. */
  | 'laeuft'
  | 'metadaten_kaputt'
  /** Version bzw. Lader muss der Spieler wählen. */
  | 'version_unbekannt'
  | 'lader_unbekannt'
  | 'lader_version_fehlt'
  | 'mods_ohne_lader'
  | 'schon_importiert'
  | 'besonderheiten'
  | 'nicht_dabei'
  | 'wenig_platz';

export interface Umzugsauswahl {
  bereiche: Umzugsbereich[];
  name?: string | null;
  minecraft?: string | null;
  lader?: Lader | null;
}

export interface Umzug {
  profil: Profil;
  zugeordnet: number;
  lokal: number;
  unerreichbar: Plattform[];
  ausgelassen: UmzugAusgelassen[];
}

// ---------------------------------------------------------------- Welten, Server, Screenshots, Skins

export interface Welt {
  /** Kennung */
  ordner: string;
  /** Kann §-Codes enthalten */
  name: string;
  modus: 'ueberleben' | 'kreativ' | 'abenteuer' | 'zuschauer' | null;
  hardcore: boolean;
  version: string | null;
  zuletzt_gespielt: number | null;
  /** `data:`-Adresse */
  bild: string | null;
  offen: boolean;
  beschaedigt: boolean;
  /** Beschädigt, aber mit heiler Kopie von `level.dat`, siehe `welt_retten` */
  rettbar: boolean;
}

export interface NeueWelt {
  ordner: string;
  ausgelassen: string[];
}

export interface Server {
  /** Kann §-Codes enthalten */
  name: string;
  adresse: string;
  /** Ressourcenpakete des Servers; `null`: nachfragen */
  pakete: boolean | null;
  bild: string | null;
  versteckt: boolean;
}

export interface Serverliste {
  /** Bei jeder Änderung mitgeben */
  stand: string;
  server: Server[];
}

export interface Serverangaben {
  name: string;
  adresse: string;
  pakete?: boolean | null;
}

export interface Textstueck {
  text: string;
  farbe: string | null;
  fett: boolean;
  kursiv: boolean;
  unterstrichen: boolean;
  durchgestrichen: boolean;
  verschleiert: boolean;
}

export interface Serverstatus {
  version: string | null;
  protokoll: number | null;
  spieler: number | null;
  plaetze: number | null;
  beispiele: string[];
  beschreibung: Textstueck[];
  bild: string | null;
  ping_ms: number;
}

export interface Screenshot {
  name: string;
  pfad: string;
  bytes: number;
  geaendert: number;
  masse: [breite: number, hoehe: number] | null;
}

export type Arme = 'classic' | 'slim';

export interface Skin {
  id: string;
  name: string;
  arme: Arme;
  /** `data:`-Adresse */
  bild: string | null;
}

export interface Skinsammlung {
  skins: Skin[];
  gesichert: string | null;
}

export type Skinquelle =
  | { art: 'datei'; datei: Marke }
  | { art: 'adresse'; adresse: string }
  /** Name oder UUID */
  | { art: 'spieler'; spieler: string };

export interface Cape {
  id: string;
  name: string;
  aktiv: boolean;
  bild: string | null;
}

export interface Aussehen {
  /** `null`: Standard-Skin */
  skin: string | null;
  arme: Arme;
  capes: Cape[];
  veraltet: boolean;
}

// ---------------------------------------------------------------- Von außen

/** Verknüpfung, Doppelklick oder zweiter Programmaufruf. Startwünsche hat der Spieler schon nativ bestätigt. */
export type Aussen =
  | { art: 'start'; profil: Id; direkt: Direktstart | null }
  /** Weiter mit `modpack_oeffnen`. */
  | { art: 'paket'; datei: Marke; name: string }
  /** `salami://profil/<id>`: nur zeigen; das Profil gibt es. */
  | { art: 'profil'; profil: Id }
  /** `salami://mod/<modrinth|curseforge>/<id>`: Projektseite zeigen */
  | { art: 'projekt'; plattform: Plattform; projekt: string }
  | { art: 'fehler'; fehler: Fehler };
