import { create } from "zustand";
import { befehle, istFehler } from "../bruecke/befehle";
import { hoere } from "../bruecke/ereignisse";
import type { Einstellungen, Einstellungsaenderung, Fehler, Id, Konto, Laufansicht, Marke, Profil, Programmstart } from "../bruecke/typen";
import { texte } from "../sprache";
import { setzen, useAnsicht } from "./ansicht";
import { melden } from "./meldungen";

interface Daten {
  programm: Programmstart | null;
  /** zählt hoch, wenn das Programm seine Daten neu geöffnet hat */
  oeffnung: number;
  /** Das Programm konnte seine Daten nicht öffnen. */
  startfehler: Fehler | null;
  /** `null`: noch nicht geladen */
  profile: Profil[] | null;
  profilfehler: Fehler | null;
  kaputt: number;
  modzahlen: Record<Id, number>;
  konten: Konto[] | null;
  laeufe: Laufansicht[];
  einstellungen: Einstellungen | null;
  /** Fassung des eigenen Hintergrundbilds */
  hintergrund: string | null;
}

export const useDaten = create<Daten>(() => ({
  programm: null,
  oeffnung: 0,
  startfehler: null,
  profile: null,
  profilfehler: null,
  kaputt: 0,
  modzahlen: {},
  konten: null,
  laeufe: [],
  einstellungen: null,
  hintergrund: null,
}));

/** Alles Geworfene in der vereinbarten Form */
export function alsFehler(f: unknown): Fehler {
  if (istFehler(f)) return f;
  return { code: "unbekannt", titel: texte().allgemein.unbekannterFehler, text: "", technisch: String(f), abbruch: false };
}

export function fehlerMelden(f: unknown) {
  const e = alsFehler(f);
  if (!e.abbruch && !GANZE_SEITE.includes(e.code)) melden("fehler", e.titel, e.text);
}

/** Überholte Antworten zählen nicht: Nur der jeweils letzte Aufruf darf schreiben. */
function nurNeueste(laden: () => Promise<Partial<Daten>>) {
  let lauf = 0;
  return async () => {
    const meiner = ++lauf;
    const neu = await laden();
    if (meiner === lauf) useDaten.setState(neu);
  };
}

/** Zeigt schon die ganze Seite, eine Meldung dazu wäre doppelt. */
const GANZE_SEITE: string[] = ["stick_gesperrt", "stick_weg", "stick_schreibgeschuetzt"];

/** Festplatte mit den Spieldaten oder der ganze Stick */
const DATENTRAEGER_WEG: string[] = ["ordner_fehlt", "stick_weg"];

export const profileLaden = nurNeueste(async () => {
  try {
    const l = await befehle.profile_liste();
    const wieder = DATENTRAEGER_WEG.includes(useDaten.getState().startfehler?.code ?? "") ? { startfehler: null } : {};
    return { profile: l.profile, kaputt: l.kaputt.length, profilfehler: null, ...wieder };
  } catch (f) {
    const e = alsFehler(f);
    // Die Festplatte mit den Spieldaten wurde abgezogen: Das betrifft alle Seiten.
    return DATENTRAEGER_WEG.includes(e.code) ? { startfehler: e } : { profilfehler: e };
  }
});

const modzahlenLaden = nurNeueste(async () => {
  try {
    return { modzahlen: await befehle.profile_modzahlen() };
  } catch {
    // Die Zahl ist nur Beiwerk.
    return {};
  }
});

export const kontenLaden = nurNeueste(async () => {
  try {
    return { konten: await befehle.konten_liste() };
  } catch (f) {
    fehlerMelden(f);
    return { konten: useDaten.getState().konten ?? [] };
  }
});

export const laeufeLaden = nurNeueste(async () => {
  try {
    return { laeufe: await befehle.laeufe_liste() };
  } catch {
    return {};
  }
});

const einstellungenLaden = nurNeueste(async () => {
  try {
    return { einstellungen: await befehle.einstellungen_lesen() };
  } catch (f) {
    fehlerMelden(f);
    return {};
  }
});

/** Ohne Antwort bleibt das Band; das Bild ist nur Schmuck. */
const hintergrundLaden = async () => useDaten.setState({ hintergrund: (await befehle.hintergrund_lesen().catch(() => null))?.fassung ?? null });

/** `null` entfernt das Bild. */
export async function hintergrundSetzen(datei: Marke | null) {
  try {
    useDaten.setState({ hintergrund: (await befehle.hintergrund_setzen({ datei }))?.fassung ?? null });
  } catch (f) {
    fehlerMelden(f);
  }
}

export async function einstellen(aenderung: Einstellungsaenderung) {
  try {
    useDaten.setState({ einstellungen: await befehle.einstellungen_aendern({ aenderung }) });
  } catch (f) {
    fehlerMelden(f);
  }
}

/** Öffnet das Programm (oder nach einem Startfehler noch einmal) und lädt alles für die ersten Seiten. */
export async function oeffnen(auftrag: () => Promise<Programmstart | null> = () => befehle.programm_start()) {
  let programm: Programmstart | null;
  try {
    programm = await auftrag();
  } catch (f) {
    const e = alsFehler(f);
    if (!e.abbruch) useDaten.setState({ startfehler: e });
    return;
  }
  if (!programm) return;
  useDaten.setState((s) => ({ programm, startfehler: null, oeffnung: s.oeffnung + 1 }));
  await Promise.all([profileLaden(), kontenLaden(), laeufeLaden(), einstellungenLaden(), modzahlenLaden(), hintergrundLaden()]);

  const t = texte().programm;
  for (const f of programm.fehler) melden("fehler", f.titel, f.text);
  if (programm.kaputte_einstellungen) melden("hinweis", t.einstellungenKaputt);
  if (programm.kaputte_konten.length) melden("hinweis", t.kontenKaputt);
  if (programm.uebernahme.vermisst.length) {
    melden("hinweis", t.vermisst(programm.uebernahme.vermisst.length), programm.uebernahme.vermisst.map((v) => v.name).join(", "));
  }
}

export function datenVerbinden() {
  void hoere("profile_geaendert", () => {
    void profileLaden();
    void modzahlenLaden();
  });
  void hoere("inhalte_geaendert", () => void modzahlenLaden());
  void hoere("konten_geaendert", () => void kontenLaden());
  void hoere("laeufe_geaendert", () => void laeufeLaden());
  void hoere("einstellungen_geaendert", () => void einstellungenLaden());
}

/** Nach letzter Nutzung, nie gespielte nach Erstelldatum dahinter */
export const zuletztZuerst = (a: Profil, b: Profil) => (b.last_played ?? 0) - (a.last_played ?? 0) || b.created - a.created;

/** Das gewählte Profil; gibt es das nicht mehr, das zuletzt gespielte. */
export function gewaehltes(profile: Profil[] | null, id: Id | null): Profil | null {
  if (!profile?.length) return null;
  return profile.find((p) => p.id === id) ?? profile.reduce((a, b) => (zuletztZuerst(a, b) <= 0 ? a : b));
}

export function useGewaehltes(): Profil | null {
  const profile = useDaten((s) => s.profile);
  const id = useAnsicht((s) => s.gewaehlt);
  return gewaehltes(profile, id);
}

export const waehlen = (id: Id) => setzen({ gewaehlt: id });
export const useLauf = (profil: Id | undefined) => useDaten((s) => s.laeufe.find((l) => l.laeuft && l.profil === profil));
