/** Clips: Stand der Aufnahme, Liste und Einstellungen. Liegt außerhalb der Seite, die Leiste zeigt die Aufnahme immer. */
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Clip, Clipaenderung, Clipeinstellungen, Clipliste, Clipstand } from "../../bruecke/clips";
import { hoere } from "../../bruecke/ereignisse";
import type { Fehler } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { texte } from "../../sprache";
import type { Clipsortierung } from "./modell";

interface Clips {
  stand: Clipstand | null;
  einstellungen: Clipeinstellungen | null;
  liste: Clipliste | null;
  fehler: Fehler | null;
  /** Ansicht der Seite; bleibt beim Wechsel zu anderen Seiten stehen. */
  sortierung: Clipsortierung;
  nurFavoriten: boolean;
  suche: string;
  /** Der offene Clip */
  offen: { clip: string; schneiden: boolean } | null;
}

export const useClips = create<Clips>(() => ({ stand: null, einstellungen: null, liste: null, fehler: null, sortierung: "neu", nurFavoriten: false, suche: "", offen: null }));
export const useClipsDa = () => useClips((s) => !!s.stand?.verfuegbar);

let lauf = 0;
export async function clipsLaden() {
  const meiner = ++lauf;
  try {
    const liste = await befehle.clips_liste();
    if (meiner === lauf) useClips.setState({ liste, fehler: null });
  } catch (f) {
    if (meiner === lauf) useClips.setState({ fehler: alsFehler(f) });
  }
}

const einstellungenLaden = async () => {
  try {
    useClips.setState({ einstellungen: await befehle.clips_einstellungen() });
  } catch (f) {
    fehlerMelden(f);
  }
};

export async function clipsHolen() {
  const stand = await befehle.clips_stand().catch(() => null);
  useClips.setState({ stand });
  if (stand?.verfuegbar) await einstellungenLaden();
}

let wechsel = 0;
/** `null`: im Dialog abgebrochen */
async function uebernehmen(neu: Promise<Clipeinstellungen | null>): Promise<Fehler | null> {
  const meiner = ++wechsel;
  try {
    const einstellungen = await neu;
    if (einstellungen && meiner === wechsel) useClips.setState({ einstellungen });
    return null;
  } catch (f) {
    return alsFehler(f);
  }
}
export const clipEinstellen = (aenderung: Clipaenderung) => uebernehmen(befehle.clips_einstellungen_aendern({ aenderung }));
export const clipOrdnerWaehlen = () => uebernehmen(befehle.clips_ordner_waehlen());
export const clipOrdnerZurueck = () => uebernehmen(befehle.clips_ordner_zuruecksetzen());

export const aufnahme = (was: "speichern" | "pause" | "weiter" | "neu") => void befehle.clips_aufnahme({ was }).catch(fehlerMelden);

/** Das Neue gleich zeigen; die Liste kommt danach ohnehin frisch. */
export function clipErsetzen(alt: string, neu: Clip | null) {
  useClips.setState((s) => ({
    liste: s.liste && { ...s.liste, clips: s.liste.clips.flatMap((c) => (c.id !== alt ? [c] : neu ? [neu] : [])) },
    offen: s.offen?.clip !== alt ? s.offen : neu && { ...s.offen, clip: neu.id },
  }));
}

export async function favorit(c: Clip) {
  try {
    clipErsetzen(c.id, await befehle.clip_favorit({ clip: c.id, an: !c.favorit }));
  } catch (f) {
    fehlerMelden(f);
  }
}

const zeigen = (name: string) => () => {
  const c = useClips.getState().liste?.clips.find((x) => x.name === name);
  gehen("clips");
  if (c) useClips.setState({ offen: { clip: c.id, schneiden: false } });
};

export function clipsVerbinden() {
  void hoere("clips_stand", (stand) => useClips.setState({ stand }));
  void hoere("clips_geaendert", () => void clipsLaden());
  void hoere("einstellungen_geaendert", () => useClips.getState().stand?.verfuegbar && void einstellungenLaden());
  void hoere("clip_gespeichert", (name) => melden("gut", texte().clips.gespeichert(name), undefined, { text: texte().clips.zeigen, tun: zeigen(name) }));
  void hoere("clip_nicht_gespeichert", (grund) => melden("fehler", texte().clips.nichtGespeichert, texte().clips.grund[grund]));
  void hoere("clips_verdraengt", (n) => melden("hinweis", texte().clips.verdraengt(n)));
}
