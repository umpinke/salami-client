// Vertrag für Capes, Shop, Freunde, Anrufe, Teilen, Handy-App, Quests und Online-Zahl.
// Was sich aus den Typen nicht ablesen lässt, steht hier; Begründungen in specs/phase4-vertrag.md.
// Zeiten sind Unix-Millisekunden. Spieler sind UUIDs mit Bindestrichen, klein geschrieben.
import { verbindungLesen } from './befehle';
import type { Arme, Datei, Fehler, Id, Lader, Marke, Paket, Plattform } from './typen';

// ---------------------------------------------------------------- Fehler

/**
 * Codes, die jeder Befehl dieser Datei liefern kann. Dazu kommen aus typen.ts `kein_konto` (abgemeldet),
 * `neuanmeldung_noetig` (Anmeldung abgelaufen), `verfallen` (Marke gilt nicht mehr) und `abgebrochen`.
 * `titel` und `text` sind immer fertig; der Code entscheidet nur, was die Oberfläche anbietet.
 */
export type Dienstcode =
  /** Freunde oder Quests sind ausgeschaltet: Einschalten anbieten. */
  | 'dienst_aus'
  /** Kein Netz, Frist um oder Fehler beim Server: „Erneut versuchen“ anbieten. */
  | 'dienst_weg'
  /** `Fehler.warten` nennt die Sekunden, falls bekannt. */
  | 'zu_viele_anfragen'
  /** Speicher, Liste oder Warteschlange voll; Warten hilft nicht unbedingt, der Text sagt, was hilft. */
  | 'voll'
  | 'nicht_erlaubt'
  | 'gibt_es_nicht'
  /** Schon befreundet, schon abgeholt … Den Stand neu lesen. */
  | 'schon_erledigt'
  | 'zu_gross'
  /** Falsche Art, falsche Maße, ungültiger Name oder Text */
  | 'passt_nicht';

// ---------------------------------------------------------------- Kataloge

/**
 * `frisch`: in diesem Lauf vom Server bestätigt; `gespeichert`: letzter bekannter Stand von der Platte;
 * `mitgeliefert`: Notfallkopie aus dem Programm.
 */
export type Listenstand = 'frisch' | 'gespeichert' | 'mitgeliefert';

/** Schlüssel wie `de_de`; `en_us` ist immer da und der Rückfall. */
export type Namen = { en_us: string } & Partial<Record<string, string>>;
export type Vektor = [x: number, y: number, z: number];
export type Flaeche = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/** Feldnamen, Maße und Vorgabewerte wie in `server/capes/hats.mjs`; geprüft, aber ohne ergänzte Vorgaben. */
export interface Modellteil {
  color: string;
  at?: Vektor;
  rot?: Vektor;
  boxes?: [x: number, y: number, z: number, breite: number, hoehe: number, tiefe: number][];
  /** Namen aus `textures` des Eintrags */
  texture?: string | Partial<Record<Flaeche | 'all', string>>;
  parts?: Modellteil[];
  /** Gürtel und Flügel */
  swing?: Vektor;
  /** Verwandlung eines Emotes */
  follow?: Koerperteil;
}

export interface Textur {
  palette: Record<string, string>;
  rows: string[];
  texel?: number;
  fit?: boolean;
}

interface Katalogeintrag {
  id: string;
  names: Namen;
  /** Gesperrt, bis diese Kennung in `Belohnungen.rewards` steht */
  reward?: string;
  textures?: Record<string, Textur>;
}

export interface Hut extends Katalogeintrag {
  parts: Modellteil[];
  anchor?: 'head' | 'shoulder';
  /** Fehlt: `head` */
  slot?: 'head' | 'face' | 'top';
  /** Weitere Plätze, die er mit ausfüllt */
  covers?: ('head' | 'face' | 'top')[];
  scale?: number;
  glow?: boolean;
  bob?: number;
  sway?: number;
}
export type Buddy = Omit<Hut, 'anchor' | 'slot' | 'covers'>;
export interface Guertel extends Katalogeintrag {
  parts: Modellteil[];
  /** Fehlt: `hip` */
  slot?: 'neck' | 'back' | 'hip' | 'tail';
  scale?: number;
  glow?: boolean;
}
export type Fluegel = Omit<Guertel, 'slot'>;

export type Koerperteil = 'head' | 'body' | 'right_arm' | 'left_arm' | 'right_leg' | 'left_leg';
export type Kurve = 'sine' | 'linear' | 'in' | 'out' | 'back' | 'bounce' | 'hold';
/** Ellbogen oder Knie in Grad, 0 bis 130. Richtung 0: wie der Körper es kann, 90: zur Körpermitte, −90: nach außen */
export type Beugung = number | [grad: number, richtung: number];
export interface Bewegungsspur {
  base?: 'none' | 'current' | 'head';
  cycle?: number;
  ease?: 'sine' | 'linear';
  /** `bend` fehlt: gestreckt. Der Kopf hat keins. */
  keys: { t: number; rot: Vektor; bend?: Beugung; curve?: Kurve }[];
}
/** Welche Seite von Ellbogen, Knie oder Taille. Fehlt: Unterarm, Unterschenkel, Brust */
export type Haelfte = 'upper' | 'lower';
export type Spuren = Partial<Record<Exclude<Koerperteil, 'body'>, Bewegungsspur>>;

/** Format wie in `server/capes/emotes.mjs`. Geräusche spielt nur das Spiel, sie fehlen hier. */
export interface Emote extends Katalogeintrag {
  /** Sekunden; fehlt bei `loop` */
  duration?: number;
  loop?: boolean;
  /** Zeitpunkt für das Standbild */
  icon?: number;
  tracks: Spuren;
  body?: { pivot?: number; cycle?: number; keys: { t: number; pos?: Vektor; rot?: Vektor; curve?: Kurve }[] };
  /** Dreht Brust, Kopf und Arme gegen die Hüfte */
  waist?: { cycle?: number; keys: { t: number; rot: Vektor; curve?: Kurve }[] };
  particles?: { kind: string; from?: number; to?: number; on?: Koerperteil; half?: Haelfte; at?: Vektor; rate?: number; spread?: number }[];
  props?: { on: Koerperteil; half?: Haelfte; from?: number; to?: number; at?: Vektor; rot?: Vektor; scale?: number; parts: Modellteil[] }[];
  throw?: {
    t: number;
    speed?: number;
    up?: number;
    gravity?: number;
    scale?: number;
    spin?: number;
    impact?: string;
    parts: Modellteil[];
  };
  costume?: { scale?: number; hop?: number; hop_cycle?: number; parts: Modellteil[]; tracks?: Spuren };
}

export type Teilart = 'hat' | 'belt' | 'wings' | 'buddy' | 'emote';

export interface Bundleteil {
  type: Teilart | 'cape';
  id: string;
  minutes: number;
  points: number;
  quest: string;
  reward: string;
  names: Namen;
  /** Nur bei Capes: Bild für `bildVomGaleriecape`. Fehlt ohne Verbindung. */
  cape?: string;
}

export interface Bundle {
  id: string;
  names: Namen;
  /** Ein Satz für den Shop */
  texts: Namen;
  colors: [hintergrund: string, akzent: string];
  /** Spielzeit zählt ab hier … */
  beginn: number;
  /** … bis zu diesem Augenblick. `null`: ohne Ende */
  ende: number | null;
  abholbar_bis: number | null;
  /** Nach Minuten aufsteigend. Fortschritt und Abholen über die Quest mit der ID `quest`. */
  items: Bundleteil[];
}

/** Gibt es für Salami-Punkte */
export interface Shopteil {
  type: Teilart | 'cape';
  id: string;
  price: number;
  reward: string;
  names: Namen;
  /** Wie bei `Bundleteil` */
  cape?: string;
}

export interface Katalog {
  stand: Listenstand;
  /** Buddys, die alte Spiele als Schulter-Hut kennen, stehen nur unter `buddies`. */
  hats: Hut[];
  buddies: Buddy[];
  belts: Guertel[];
  wings: Fluegel[];
  emotes: Emote[];
  bundles: Bundle[];
  shop: Shopteil[];
}

export interface Belohnungen {
  /** `unbekannt`: abgemeldet oder noch nie erfahren; Gesperrtes dann als gesperrt zeigen, nicht als „nicht verdient“. */
  stand: 'frisch' | 'gespeichert' | 'unbekannt';
  rewards: string[];
  /** Mitgelieferte Capes, die eine Belohnung brauchen: Name → Belohnung */
  capes: Record<string, string>;
}

// ---------------------------------------------------------------- Angelegtes

export type Buddyplatz = 'hand' | 'shoulder' | 'head' | 'follow';

/** Inhalt von `cosmetics.json`. `null`: Die Datei sagt nichts dazu; das Spiel trägt vielleicht etwas. Nie als „nichts angelegt“ zeigen. */
export interface Angelegtes {
  hats: string[] | null;
  belts: string[] | null;
  /** Leerer Text: keine Flügel */
  wings: string | null;
  buddies: { id: string; place: Buddyplatz }[] | null;
  /** Platz, den der nächste Buddy ohne Angabe bekommt */
  place: Buddyplatz;
}

export type Tragbar = Exclude<Teilart, 'emote'>;

export type Anlegeschritt =
  /** Was am selben Platz sitzt, wird dabei abgelegt. Ein schon getragener Buddy zieht auf `platz` um. */
  | { art: 'anlegen'; teil: Tragbar; id: string; platz?: Buddyplatz }
  | { art: 'ablegen'; teil: Tragbar; id: string }
  | { art: 'alles_ablegen'; teil: Tragbar };

// ---------------------------------------------------------------- Capes

/**
 * `unbekannt`: Der Server war nicht erreichbar, und es gibt keinen gespeicherten Stand. `grund` ist Text der Prüfer
 * (meist deutsch) und kann auch bei `abgelehnt` fehlen.
 */
export interface Pruefstand {
  stand: 'nicht_eingereicht' | 'wird_geprueft' | 'angenommen' | 'abgelehnt' | 'unbekannt';
  grund: string | null;
}

/** Bild: `bildVomEigenenCape` */
export interface EigenesCape {
  id: string;
  name: string;
  created: number;
  breite: number;
  hoehe: number;
  /** Bild-ID beim Server; gleich der ID in der Galerie, wenn es dasselbe Bild ist. `null`: Bilddatei fehlt oder ist kaputt. */
  bild: string | null;
  bewegung: Bewegung | null;
  pruefung: Pruefstand;
}

/** Einzelbilder untereinander, siehe `bildVomCapestreifen` */
export interface Bewegung {
  bilder: number;
  /** Dauer eines Bilds */
  ms: number;
  fassung: string;
}

export interface Capesammlung {
  /** `builtin:neon`, `builtin:prism` oder die ID eines eigenen; `null`: keins */
  selected: string | null;
  capes: EigenesCape[];
}

export type Capequelle =
  /** Aus `datei_waehlen({ zweck: 'cape' })` oder vom Ablegen */
  | { art: 'datei'; datei: Marke }
  /** Aus dem Editor: PNG als Base64 ohne `data:`, höchstens 4 MiB entpackt */
  | { art: 'gemalt'; png: string };

/** Bild: `bildVomGaleriecape` */
export interface Galeriecape {
  bild: string;
  /** Nur offizielle haben Namen und lassen sich nicht melden. */
  offiziell: boolean;
  names: Namen | null;
  seit: number;
  traeger: number;
  bewegung: Bewegung | null;
  /** ID, falls es schon unter den eigenen ist */
  eigenes: string | null;
}

export interface Galerie {
  stand: Exclude<Listenstand, 'mitgeliefert'>;
  /** Offizielle zuerst, danach neueste zuerst; höchstens 500 */
  capes: Galeriecape[];
  /** Bewegung je Bild-ID, auch für Capes, die noch nicht in der Galerie stehen (gesperrt in einem Bundle) */
  bewegungen: Record<string, Bewegung>;
}

/** Eingereichtes Cape, über das noch niemand entschieden hat. Bild: `bildZumPruefen` */
export interface Wartend {
  bild: string;
  /** Minecraft-Name; `null`: unbekannt */
  von: string | null;
  seit: number;
}

export type Meldegrund = 'logo' | 'hate' | 'sexual' | 'person' | 'other';

// ---------------------------------------------------------------- Freunde

export interface Spieler {
  uuid: Id;
  name: string;
}

export interface Freund extends Spieler {
  /** `null`: offline */
  status: 'game' | 'launcher' | 'app' | null;
  anrufbar: boolean;
  seit: number;
}

export interface Anfrage extends Spieler {
  zeit: number;
}

export interface Freundestand {
  /**
   * `verbindet`: erster Versuch dieses Laufs oder Spielers; `getrennt`: das Programm versucht es von selbst weiter.
   * `abgemeldet` und `abgelaufen` gehen vor `aus`.
   */
  verbindung: 'abgemeldet' | 'abgelaufen' | 'aus' | 'verbindet' | 'verbunden' | 'getrennt';
  /** Nur bei `getrennt`: warum */
  fehler: Fehler | null;
  /** Nur bei `getrennt`: wann der nächste Versuch kommt */
  naechster_versuch: number | null;
  /** Einstellung „Anrufe annehmen“; gilt auch, während Freunde aus sind. */
  anrufe: boolean;
  /** `null`: noch nie geladen. Bei `getrennt` der letzte Stand, alle ohne Status. */
  liste: {
    ich: Spieler;
    /** Online zuerst, dann nach Namen */
    freunde: Freund[];
    /** Neueste zuerst */
    eingehend: Anfrage[];
    ausgehend: Anfrage[];
    /** Spieler → Zahl; fehlt bei 0 */
    ungelesen: Record<Id, number>;
  } | null;
  /** Klingelt gerade; nach einem Neuladen der Oberfläche sonst verloren. */
  klingelt: { anruf: string; von: Spieler } | null;
}

export interface Nachricht {
  /** Eindeutig und aufsteigend sortierbar */
  id: string;
  von: Id;
  an: Id;
  /** Bei Anhängen „[Bild] Name“ oder „[Clip] Name“, dann nicht zeigen */
  text: string;
  zeit: number;
  anhang: Anhang | null;
}

export interface Anhang {
  id: string;
  art: 'bild' | 'clip';
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'video/mp4' | 'video/webm';
  bytes: number;
  name: string;
  /** Vom Server gelöscht; `chat_anhang_laden` geht nur noch, wenn er `da` ist. */
  abgelaufen: boolean;
  /** Liegt im Zwischenspeicher: `bildVomAnhang` und `clipVomAnhang` gehen sofort. */
  da: boolean;
}

export type Anhangquelle =
  /** Aus `datei_waehlen({ zweck: 'chat' })` oder vom Ablegen */
  | { art: 'datei'; datei: Marke }
  | { art: 'screenshot'; profil: Id; name: string };

/** Server-Gründe aus CALLS.md, die der Angerufene über die Live-Verbindung erfährt */
export type Klingelende = 'answered' | 'declined' | 'canceled' | 'timeout' | 'removed';

// ---------------------------------------------------------------- Profile teilen

export type Freigabe =
  | { art: 'alle' }
  | { art: 'freunde' }
  /** Minecraft-Namen, 1 bis 50 */
  | { art: 'leute'; namen: string[] };

export interface Teilumfang {
  name: string;
  minecraft: string;
  lader: Lader;
  lader_version: string | null;
  mods: { titel: string; plattform: Plattform }[];
  ausgelassen: { name: string; grund: 'eigene_datei' | 'keine_plattform' | 'keine_mod' | 'ausgeschaltet' }[];
}

export interface Teilcode {
  /** `ABCD-EFGH` */
  code: string;
  /** `settings`: Einstellungsprofil aus dem Spiel; hier nur zeigen, ändern und löschen */
  kind: 'profile' | 'settings';
  name: string;
  freigabe: 'alle' | 'freunde' | 'leute';
  leute: Spieler[];
  erstellt: number;
  ablauf: number;
  nutzungen: number;
}

export interface GeteiltesProfil {
  von: Spieler;
  /** Weiter wie bei einem Modpack: `modpack_anlegen` oder `modpack_verwerfen` */
  paket: Paket;
}

// ---------------------------------------------------------------- Handy-App

export interface Appstand {
  /** `aus`: weder gekoppelt noch Quests an; es geht nichts zum Server. */
  lage: 'abgemeldet' | 'abgelaufen' | 'aus' | 'nur_quests' | 'gekoppelt';
  abgleich: {
    laeuft: boolean;
    /** Beendete Spielsitzungen, die der Server noch nicht hat */
    sitzungen_offen: number;
    /** Dateien dieses Durchgangs; 0 von 0: nichts zu tun */
    dateien: number;
    dateien_gesamt: number;
    zuletzt: number | null;
    /** Warum er steht. `voll`: bis zum nächsten Programmstart; alles andere versucht das Programm von selbst wieder. */
    halt: 'voll' | 'dienst_weg' | 'zu_viele_anfragen' | 'spiel_startet' | null;
  };
  /** „Alles löschen“ hat der Server noch nicht bestätigt; das Programm versucht es weiter. */
  loeschen_offen: boolean;
}

export interface Geraet {
  id: string;
  name: string;
  gekoppelt: number;
  zuletzt: number;
}

export interface Kopplung {
  /** Sechs Ziffern */
  code: string;
  /** Inhalt des QR-Codes */
  adresse: string;
  ablauf: number;
}

// ---------------------------------------------------------------- Quests

export type Queststand =
  | { lage: 'abgemeldet' | 'abgelaufen' | 'aus' }
  | {
      lage: 'an';
      /** Wann der Server das gesagt hat */
      geholt: number;
      /** Das letzte Nachfragen ging schief; `quests` ist der Stand davor. */
      fehler: Fehler | null;
      quests: Quests;
    };

export interface Quests {
  punkte: number;
  /** Was davon noch nicht im Punkte-Shop ausgegeben ist */
  guthaben: number;
  /** Belohnungen aus dem Punkte-Shop */
  gekauft: string[];
  stufe: number;
  /** Punkte, ab denen diese und die nächste Stufe beginnen (gesamt, nicht der Abstand) */
  stufe_ab: number;
  naechste_ab: number;
  /** Kennung wie `stammgast`; der Text steht in der Oberfläche. Unbekannte ausblenden. */
  titel: string;
  abholbar: number;
  liste: Quest[];
}

/**
 * Texte, Einheit und ob ein Handy nötig ist, hängen an der ID und stehen in der Oberfläche. Ausnahmen: `bundle` bringt
 * `names` mit, und `sonder` und `bundle` zählen immer Minuten. Quests mit unbekannter ID nicht zeigen.
 */
export interface Quest {
  id: string;
  art: 'taeglich' | 'woechentlich' | 'erfolg' | 'sonder' | 'bundle';
  ziel: number;
  fortschritt: number;
  geschafft: boolean;
  abgeholt: boolean;
  belohnung: {
    punkte: number;
    sticker: string | null;
    titel: string | null;
    teile: { type: Teilart | 'cape'; id: string }[];
  };
  /** Täglich und wöchentlich: wann sie neu anfangen */
  wechsel: number | null;
  /** Sonder und Bundle. `null` bei `ende`: ohne Ende */
  beginn: number | null;
  ende: number | null;
  abholbar_bis: number | null;
  bundle: { id: string; names: Namen; colors: [string, string] } | null;
  names: Namen | null;
}

// ---------------------------------------------------------------- Befehle

export interface Dienstbefehle {
  // Shop
  /**
   * Antwortet sofort mit dem besten vorhandenen Stand und scheitert nie am Netz. Ist er älter als zehn Minuten oder
   * `neu`, fragt das Programm im Hintergrund nach; hat sich etwas geändert (auch nur `stand`), kommt `katalog_geaendert`.
   */
  katalog_lesen(a: { neu: boolean }): Katalog;
  /** Wie `katalog_lesen`, für das aktive Konto; Ereignis `belohnungen_geaendert`. */
  belohnungen_lesen(a: { neu: boolean }): Belohnungen;
  angelegtes_lesen(): Angelegtes;
  /**
   * Alle Schritte oder keiner, in dieser Reihenfolge. Scheitert mit `kein_konto`, `nicht_erlaubt` (Belohnung fehlt oder
   * unbekannt), `voll` (vierter Buddy) oder `gibt_es_nicht`. Ein laufendes Spiel übernimmt es nach etwa einer Sekunde.
   */
  angelegtes_aendern(a: { schritte: Anlegeschritt[] }): Angelegtes;
  /** Wo das Mini Me sitzt; `null`: aus. Braucht weder Konto noch Netz. Nach `spielende` neu lesen: Im Spiel lässt es sich auch ändern. */
  mini_me_lesen(): Buddyplatz | null;
  /** Gilt ab dem nächsten Spielstart. */
  mini_me_setzen(a: { platz: Buddyplatz | null }): null;

  // Eigene Capes und Galerie
  /** Antwortet sofort; den Prüfstand fragt das Programm höchstens einmal je Minute nach, dann `salamicapes_geaendert`. */
  salamicapes_liste(): Capesammlung;
  /**
   * Reicht nicht ein. `ersetzt`: ID des eigenen Capes, das überarbeitet wurde; Name und Auswahl gehen auf das neue über,
   * die ID ist neu. Scheitert mit `passt_nicht` oder `zu_gross`. `name: null`: Dateiname oder „Mein Cape“.
   */
  salamicape_hinzufuegen(a: { quelle: Capequelle; name: string | null; ersetzt: string | null }): EigenesCape;
  salamicape_umbenennen(a: { cape: string; name: string }): null;
  /** War es gewählt, ist danach keins gewählt. */
  salamicape_loeschen(a: { cape: string }): null;
  /** Werte wie `Capesammlung.selected`. Geht auch ungeprüft; andere sehen es erst nach der Prüfung. */
  salamicape_waehlen(a: { cape: string | null }): null;
  /** Vorher die Cape-Regeln zeigen. `nicht_erlaubt`: gehört anderen Spielern; `voll`: Warteschlange voll. */
  salamicape_einreichen(a: { cape: string }): Pruefstand;
  /** Nativer Speicherdialog; liefert den Dateinamen, `null`: abgebrochen */
  salamicape_vorlage_speichern(): string | null;
  /** Geht ohne Konto. Antwortet mit dem gespeicherten Stand, wenn der Server fehlt; ohne einen: `dienst_weg`. */
  galerie_lesen(a: { neu: boolean }): Galerie;
  /** Legt es zu den eigenen; schon vorhandene kommen unverändert zurück. */
  galerie_uebernehmen(a: { bild: string; waehlen: boolean }): EigenesCape;
  /** `notiz` höchstens 200 Zeichen */
  galerie_melden(a: { bild: string; grund: Meldegrund; notiz: string | null }): 'gemeldet' | 'schon_gemeldet';
  /** Älteste zuerst. `null`: Dieses Konto darf keine Capes prüfen. */
  pruefliste_lesen(): Wartend[] | null;
  /** Danach sehen es alle. `schon_erledigt`: Jemand anders war schneller. */
  cape_annehmen(a: { bild: string }): null;
  /** `grund` liest, wer es eingereicht hat; höchstens 200 Zeichen */
  cape_ablehnen(a: { bild: string; grund: string }): null;

  // Freunde. Außer `freunde_stand` und den Schaltern scheitert alles mit `dienst_aus`, solange sie aus sind.
  /** Nur der Stand im Programm, keine Anfrage */
  freunde_stand(): Freundestand;
  /** Aus: Verbindung zu, keine Anfrage mehr; Freunde und Nachrichten bleiben auf dem Server. Verlangt beim Einschalten ein Konto. */
  freunde_schalten(a: { an: boolean }): Freundestand;
  freunde_anrufe_schalten(a: { an: boolean }): Freundestand;
  /** Sofort neu versuchen statt bis `naechster_versuch` zu warten */
  freunde_verbinden(): null;
  /** `befreundet`: Der andere hatte schon gefragt. `gibt_es_nicht`: nutzt den Salami Client nicht. */
  freund_anfragen(a: { name: string }): 'angefragt' | 'befreundet';
  freund_annehmen(a: { spieler: Id }): null;
  /** Auch zum Zurückziehen der eigenen Anfrage */
  freund_ablehnen(a: { spieler: Id }): null;
  /** Löscht das Gespräch für beide. */
  freund_entfernen(a: { spieler: Id }): null;
  /** Skin von Mojang, zwischengespeichert; auch für den Kopf in der Liste. `skin` ist eine `data:`-Adresse, `null`: Standard-Skin. */
  freund_skin(a: { spieler: Id }): { skin: string | null; arme: Arme };

  // Chat
  /** Die letzten 100, älteste zuerst. Gilt beim Server als gelesen, also nur für das offene Gespräch rufen. */
  chat_lesen(a: { spieler: Id }): Nachricht[];
  /** Wenn eine Nachricht im offenen, sichtbaren Gespräch ankommt */
  chat_gelesen(a: { spieler: Id }): null;
  /** 1 bis 256 Zeichen. Dieselbe Nachricht kommt auch als `chat_nachricht`: nach `id` zusammenführen. */
  chat_senden(a: { spieler: Id; text: string }): Nachricht;
  /** Kopiertes Bild fürs Gespräch, als PNG abgelegt; `null`: Es liegt kein Bild in der Zwischenablage. */
  zwischenablage_bild(): Datei | null;
  /** Fortschritt als `uebertragung`. Bilder bis 10 MB, Clips bis 50 MB, sonst `zu_gross` oder `passt_nicht`. */
  chat_anhang_senden(a: { spieler: Id; anhang: Anhangquelle; vorgang: Id }): Nachricht;
  /** Holt ihn in den Zwischenspeicher; Fortschritt als `uebertragung`. `gibt_es_nicht`: beim Server gelöscht */
  chat_anhang_laden(a: { anhang: string; vorgang: Id }): null;
  /** Lädt ihn bei Bedarf. Nativer Speicherdialog; liefert den Dateinamen, `null`: abgebrochen */
  chat_anhang_speichern(a: { anhang: string; vorgang: Id }): string | null;

  // Anrufe. Ablauf und Ton laufen in der Oberfläche (CALLS.md), nicht im Programm.
  /** Einmal benutzbar, 30 Sekunden gültig: für jede WebSocket-Verbindung ein neues. `adresse` beginnt mit `wss:`. */
  anruf_ticket(): { adresse: string; ticket: string };
  anruf_ablehnen(a: { anruf: string }): null;
  /**
   * Erlaubt dem Fenster das Mikrofon. Erst nach `connected` rufen, vor `getUserMedia`; mit `null` nach jedem Ende. Das
   * Programm nimmt das Recht auch selbst zurück: beim Neuladen, Kontowechsel, Ausschalten und nach gut zwei Stunden.
   */
  anruf_mikrofon(a: { anruf: string | null }): null;

  // Profile teilen. Geht auch, wenn Freunde aus sind; verlangt ein Konto (außer `teilen_vorschau`).
  /** Nur örtlich, keine Anfrage */
  teilen_vorschau(a: { profil: Id }): Teilumfang;
  /** `gibt_es_nicht`: ein genannter Spieler nutzt den Salami Client nicht; `voll`: 20 Codes */
  teilen_erstellen(a: { profil: Id; name: string; freigabe: Freigabe }): Teilcode;
  teilen_liste(): { codes: Teilcode[]; hoechstens: number };
  teilen_aendern(a: { code: string; freigabe: Freigabe }): Teilcode;
  teilen_loeschen(a: { code: string }): null;
  /**
   * Schreibweise egal. `gibt_es_nicht`: unbekannt oder abgelaufen (der Server unterscheidet das nicht), `nicht_erlaubt`:
   * nicht für dich freigegeben, `passt_nicht`: Code für ein Einstellungsprofil, gehört ins Spiel.
   */
  teilen_einloesen(a: { code: string; vorgang: Id }): GeteiltesProfil;

  // Handy-App. Was abgeglichen wird: `salami_app_sync` und `salami_app_clips` in den Einstellungen.
  /** Nur der Stand im Programm, keine Anfrage */
  app_stand(): Appstand;
  /** Ein neuer Code macht den alten ungültig. Bis zum Ablauf fragt das Programm nach und meldet `app_gekoppelt`. */
  app_koppeln(): Kopplung;
  /** Dialog zu: nicht weiter nachfragen. Der Code bleibt bis zum Ablauf gültig. */
  app_koppeln_beenden(): null;
  app_geraete(): Geraet[];
  /** Nach dem letzten Gerät hört das Hochladen auf; Hochgeladenes bleibt. */
  app_geraet_trennen(a: { geraet: string }): null;
  /** Vorher nachfragen. Löscht alles des aktiven Kontos beim Server, trennt alle Geräte und schaltet Quests aus. */
  app_alles_loeschen(): null;

  // Quests
  /** Ein höchstens zehn Minuten alter Stand kommt ohne Anfrage, außer mit `neu`. Scheitert nur, wenn es noch keinen gibt. */
  quests_lesen(a: { neu: boolean }): Queststand;
  /** Gilt für das aktive Konto. Aus lässt Punkte und Abgeholtes beim Server. */
  quests_schalten(a: { an: boolean }): null;
  /** Meldet erst offene Spielzeit. `nicht_erlaubt`: noch nicht geschafft; `schon_erledigt`; `gibt_es_nicht`: vorbei */
  quest_abholen(a: { quest: string }): Queststand;
  /**
   * `preis`: der gezeigte; kostet es inzwischen etwas anderes, wird nichts gekauft. `nicht_erlaubt`: zu wenig Punkte oder
   * anderer Preis; `schon_erledigt`: gehört einem schon; `gibt_es_nicht`
   */
  shopteil_kaufen(a: { teil: Teilart | 'cape'; id: string; preis: number }): Queststand;

  /** `null`: nicht erreichbar, dann ausblenden. Danach kommt sie als Ereignis. */
  online_zahl(): number | null;
}

// ---------------------------------------------------------------- Ereignisse

/** Nach einem Kontowechsel kommen alle `…_geaendert` einmal. Antworten von davor verwirft das Programm mit `abgebrochen`. */
export interface Dienstereignisse {
  katalog_geaendert: null;
  belohnungen_geaendert: null;
  /** Vom Spiel oder von `angelegtes_aendern` */
  angelegtes_geaendert: null;
  salamicapes_geaendert: null;
  /** `freunde_stand` neu lesen: Verbindung, Liste, Anfragen, Ungelesenes oder Klingeln */
  freunde_geaendert: null;
  /** `spieler`: der andere im Gespräch, auch bei eigenen Nachrichten (Spiel, Handy) */
  chat_nachricht: { spieler: Id; name: string; nachricht: Nachricht };
  /** Verbindung war weg, es kann etwas fehlen: offenes Gespräch neu lesen */
  chat_veraltet: null;
  /** Hoch- oder Herunterladen eines Anhangs, höchstens zehnmal je Sekunde. Abbrechen mit `vorgang_abbrechen`. */
  uebertragung: { vorgang: Id; bytes: number; bytes_gesamt: number };
  /** Nur mit „Anrufe annehmen“. `vorbei` kommt auch an das Gerät, das selbst angenommen hat (`answered`). */
  anruf: { art: 'klingelt'; anruf: string; von: Spieler } | { art: 'vorbei'; anruf: string; grund: Klingelende };
  /** Höchstens einmal je Sekunde */
  app_geaendert: null;
  app_gekoppelt: Geraet;
  /** Auch, wenn das Programm alle zehn Minuten selbst nachgefragt hat; nur solange Quests an sind */
  quests_geaendert: null;
  /** Etwa alle 30 Sekunden, nur bei Änderung */
  online_zahl: number | null;
}

// ---------------------------------------------------------------- Bilder

// Alle über `salami-bild`; fehlt etwas, scheitert das Bild ohne Grund. Zum Zeichnen auf eine Leinwand oder als
// 3D-Textur braucht das Bild `crossOrigin = 'anonymous'`.

export const bildVomEigenenCape = (cape: string): string => verbindungLesen().bild(`cape/${cape}`);

/** Lädt das Programm bei Bedarf und drosselt dabei; nur für sichtbare Karten verwenden. */
export const bildVomGaleriecape = (bild: string): string => verbindungLesen().bild(`galerie/${bild}`);

/** Bild eines wartenden Capes, nur für Prüfer */
export const bildZumPruefen = (bild: string): string => verbindungLesen().bild(`pruefen/${bild}`);

/** Jedes Einzelbild zeigt die linken oberen 22 × 17 von 64 × 32 Einheiten. Bis 8 MiB, also nur für die Vorschau an der Figur. */
export const bildVomCapestreifen = (bild: string, bewegung: Bewegung): string =>
  `${verbindungLesen().bild(`capestreifen/${bild}`)}?${bewegung.fassung}`;

/** Nur, wenn der Anhang `da` ist. `kante`: verkleinert, 64 bis 1024; `null`: Original */
export const bildVomAnhang = (anhang: string, kante: number | null): string =>
  verbindungLesen().bild(kante === null ? `anhang/${anhang}` : `anhang/${kante}/${anhang}`);

/** Bild oder Film hinter einer Marke aus `datei_waehlen`, vom Ablegen oder aus der Zwischenablage; andere Dateien gibt es nicht. */
export const bildVonDatei = (datei: Marke): string => verbindungLesen().bild(`datei/${datei}`);

/** Nur, wenn der Anhang `da` ist. Spielt der Rechner das Format nicht ab, bleibt `chat_anhang_speichern`. */
export const clipVomAnhang = (anhang: string): string => verbindungLesen().bild(`anhang/${anhang}`);
