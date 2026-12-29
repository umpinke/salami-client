/** Clips: die letzten Sekunden des Spiels. Nur Windows und macOS; sonst ist `verfuegbar` falsch und nichts davon zu zeigen. */
import { bildadresse } from './befehle';
import type { Id, Marke } from './typen';

export type Clipgrund = 'kein_kodierer' | 'kein_recht' | 'zu_alt' | 'platte_voll' | 'ordner' | 'leer' | 'pausiert' | 'abgestuerzt' | 'sonstiges';
export type Cliphinweis = 'taste_belegt' | 'kein_spielton' | 'kein_mikrofon';

export type Aufnahmestand =
  | { art: 'aus' }
  /** Eingeschaltet, aber es läuft kein Spiel oder sein Fenster fehlt noch */
  | { art: 'wartet' }
  /** `sekunden`: so viel ist schon im Speicher */
  | { art: 'laeuft'; sekunden: number }
  | { art: 'pausiert' }
  | { art: 'fehler'; grund: Clipgrund };

export interface Clipstand {
  verfuegbar: boolean;
  stand: Aufnahmestand;
  speichert: boolean;
  hinweise: Cliphinweis[];
}

export interface Clip {
  id: Id;
  name: string;
  groesse: number;
  /** Millisekunden seit 1970 */
  zeit: number;
  /** `null`: nicht zu lesen */
  sekunden: number | null;
  breite: number | null;
  hoehe: number | null;
  bilder: number | null;
  spiel: string | null;
  favorit: boolean;
  /** Vom Launcher aufgenommen. Nur solche löscht die Speichergrenze. */
  eigen: boolean;
  titelbild: boolean;
  /** Filmstreifen: `count` Bilder nebeneinander, jedes `width` × `height` */
  streifen: { count: number; width: number; height: number } | null;
}

export interface Clipliste {
  clips: Clip[];
  belegt: number;
  /** `null`: ohne Grenze */
  hoechstens: number | null;
}

export interface Clipeinzelheiten {
  sekunden: number;
  /** Sekunden, an denen ein Schnitt beginnen kann. Leer: nicht zu schneiden */
  schnittstellen: number[];
  /** `name`: `mix` (Spiel und Mikrofon), `game` (nur Spiel) oder wie die Spur in der Datei heißt; `pegel` 0 bis 1 */
  ton: { name: string; pegel: number[] }[];
  /** Sekunden je Pegelwert */
  pegelschritt: number;
}

export type Clipqualitaet = 'low' | 'standard' | 'high' | 'custom';
export type Clipkodierer = 'auto' | 'nvenc' | 'amf' | 'quick_sync' | 'video_toolbox' | 'software';

export interface Clipeinstellungen {
  enabled: boolean;
  quality: Clipqualitaet;
  width: number;
  height: number;
  fps: number;
  bitrate_kbps: number;
  encoder: Clipkodierer;
  capture_audio: boolean;
  /** 0 bis 2; 1 ist unverändert */
  game_volume: number;
  capture_microphone: boolean;
  /** `null`: das Mikrofon des Systems */
  microphone_device_id: string | null;
  microphone_volume: number;
  /** `null`: der eigene Ordner des Launchers. Ändern nur mit `clips_ordner_waehlen`. */
  output_dir: string | null;
  /** 0: ohne Grenze */
  max_storage_gb: number;
  /** 5 bis 300 */
  pre_roll_seconds: number;
  /** 0 bis 30 */
  post_roll_seconds: number;
  /** Wie `Ctrl+Shift+F8`; `null`: keine */
  hotkey_save: string | null;
  hotkey_toggle: string | null;
}

export type Clipaenderung = Partial<Omit<Clipeinstellungen, 'output_dir'>>;

export interface Clipbefehle {
  clips_stand(): Clipstand;
  /** Neueste zuerst */
  clips_liste(): Clipliste;
  /** `neu` versucht es nach einem Fehler noch einmal. Ohne laufendes Spiel: `keine_aufnahme`. */
  clips_aufnahme(a: { was: 'speichern' | 'pause' | 'weiter' | 'neu' }): null;
  clips_ordner_oeffnen(): null;
  /** Nur macOS: Systemeinstellungen, Bildschirmaufnahme */
  clips_rechte_oeffnen(): null;
  clips_mikrofone(): { id: string; name: string }[];
  clips_einstellungen(): Clipeinstellungen;
  clips_einstellungen_aendern(a: { aenderung: Clipaenderung }): Clipeinstellungen;
  /** `null`: abgebrochen. Vorhandene Clips bleiben, wo sie sind. */
  clips_ordner_waehlen(): Clipeinstellungen | null;
  clips_ordner_zuruecksetzen(): Clipeinstellungen;
  /** Liest den ganzen Ton, kann einen Moment dauern. */
  clip_einzelheiten(a: { clip: Id }): Clipeinzelheiten;
  /** Kann eine neue `id` liefern. */
  clip_umbenennen(a: { clip: Id; name: string }): Clip;
  clip_favorit(a: { clip: Id; an: boolean }): Clip;
  /** Vorschaubild für einen Clip ohne eines, JPEG in Base64. Ein vorhandenes bleibt. */
  clip_titelbild(a: { clip: Id; bild: string }): Clip;
  /** In den Papierkorb des Launchers */
  clip_loeschen(a: { clip: Id }): Marke;
  /** Holt einen eben gelöschten Clip samt Angaben an seine alte Stelle zurück; die Marke gilt bis zum Beenden. */
  clip_wiederherstellen(a: { marke: Marke }): Clip;
  /** Legt einen neuen Clip an, das Original bleibt. Der Anfang rückt auf die nächste Schnittstelle davor. `ton`: Nummern der Spuren, die bleiben. */
  clip_schneiden(a: { clip: Id; ab: number; bis: number; ton: number[]; vorgang: Id }): Clip;
  /** Marke für `chat_anhang_senden` mit `art: 'datei'` */
  clip_anhaengen(a: { clip: Id }): { datei: Id; name: string; groesse: number };
}

export interface Clipereignisse {
  clips_stand: Clipstand;
  /** Liste neu laden */
  clips_geaendert: null;
  /** Name des neuen Clips */
  clip_gespeichert: string;
  clip_nicht_gespeichert: Clipgrund;
  /** So viele alte Clips hat die Speichergrenze gelöscht. */
  clips_verdraengt: number;
}

export const filmVomClip = (clip: Id): string => bildadresse(`clip/${clip}`);
export const bildVomClip = (clip: Id): string => bildadresse(`clipbild/${clip}`);
export const streifenVomClip = (clip: Id): string => bildadresse(`clipstreifen/${clip}`);

