import { create } from "zustand";
import { befehle, neuerVorgang } from "../bruecke/befehle";
import { hoere } from "../bruecke/ereignisse";
import type { Direktstart, Fehler, Handladungen, Id, Lauf, Schritt, Vorgangshinweis } from "../bruecke/typen";
import { texte } from "../sprache";
import { alsFehler, fehlerMelden, laeufeLaden, useDaten, waehlen } from "./daten";
import { useAnsicht } from "./ansicht";
import { melden } from "./meldungen";
import { gehen } from "./seiten";
import { packOeffnen } from "../seiten/erstellen/einfuhr";

export interface Wunsch {
  profil: Id;
  konto?: Id;
  direkt?: Direktstart;
  ordnerAnlegen?: boolean;
}

/** Was der Spieler beim Starten klären muss; gezeigt wird immer das vorderste. */
export type Frage =
  | { art: "anmelden"; grund: "wunsch" | "noetig" | "abgelaufen"; name?: string; danach?: Wunsch }
  | { art: "kinderkonto"; danach?: Wunsch }
  | { art: "ordner"; pfad: string; wunsch: Wunsch }
  /** `danach` statt Spielstart, zum Beispiel nach dem Aktualisieren von Mods */
  | { art: "handladung"; hand: Handladungen; wunsch: Wunsch; danach?: undefined }
  | { art: "handladung"; hand: Handladungen; danach: () => void }
  | { art: "fehler"; fehler: Fehler; wunsch: Wunsch }
  | { art: "absturz"; lauf: Lauf }
  | { art: "stoppen"; laeufe: Id[] };

export interface Stand {
  schritt: Schritt;
  /** fehlt, solange der Umfang unbekannt ist */
  anteil?: number;
}

interface Ablauf {
  /** Laufende Vorgänge je Profil: Start oder Reparatur */
  vorgaenge: Record<Id, { vorgang: Id; art: "start" | "reparatur"; stand: Stand | null; bricht?: boolean }>;
  fragen: Frage[];
  /** Läufe, die sich gerade schließen */
  schliessen: Id[];
}

export const useAblauf = create<Ablauf>(() => ({ vorgaenge: {}, fragen: [], schliessen: [] }));

export const fragen = (f: Frage) => useAblauf.setState((s) => ({ fragen: [...s.fragen, f] }));
export const beantwortet = () => useAblauf.setState((s) => ({ fragen: s.fragen.slice(1) }));

function beginnen(profil: Id, art: "start" | "reparatur"): Id {
  const vorgang = neuerVorgang();
  useAblauf.setState((s) => ({ vorgaenge: { ...s.vorgaenge, [profil]: { vorgang, art, stand: null } } }));
  return vorgang;
}

function beenden(profil: Id, vorgang: Id) {
  useAblauf.setState((s) => {
    if (s.vorgaenge[profil]?.vorgang !== vorgang) return s;
    const vorgaenge = { ...s.vorgaenge };
    delete vorgaenge[profil];
    return { vorgaenge };
  });
}

export async function abbrechen(profil: Id) {
  const v = useAblauf.getState().vorgaenge[profil];
  if (!v || v.bricht) return;
  useAblauf.setState((s) => ({ vorgaenge: { ...s.vorgaenge, [profil]: { ...v, bricht: true } } }));
  try {
    await befehle.vorgang_abbrechen({ vorgang: v.vorgang });
  } catch (f) {
    fehlerMelden(f);
  }
}

function frageZum(f: Fehler, wunsch: Wunsch): Frage {
  const konten = useDaten.getState().konten ?? [];
  switch (f.code) {
    case "kein_konto":
      return { art: "anmelden", grund: "noetig", danach: wunsch };
    case "neuanmeldung_noetig": {
      const eigenes = useDaten.getState().profile?.find((p) => p.id === wunsch.profil)?.preferred_account_id;
      const id = wunsch.konto ?? eigenes;
      const konto = konten.find((k) => k.id === id) ?? konten.find((k) => k.aktiv);
      return { art: "anmelden", grund: "abgelaufen", name: konto?.name, danach: wunsch };
    }
    case "kinderkonto":
      return { art: "kinderkonto", danach: wunsch };
    case "ordner_fehlt":
      return { art: "ordner", pfad: f.pfad ?? "", wunsch };
    case "handladung":
      if (f.hand) return { art: "handladung", hand: f.hand, wunsch };
  }
  return { art: "fehler", fehler: f, wunsch };
}

export async function starten(wunsch: Wunsch) {
  const { profil } = wunsch;
  const { laeufe, konten } = useDaten.getState();
  if (useAblauf.getState().vorgaenge[profil]) return;
  if (laeufe.some((l) => l.laeuft && l.profil === profil)) {
    melden("hinweis", texte().start.laeuftNoch);
    return;
  }
  if (konten?.length === 0) {
    fragen({ art: "anmelden", grund: "noetig", danach: wunsch });
    return;
  }
  const vorgang = beginnen(profil, "start");
  try {
    const g = await befehle.spiel_starten({
      profil,
      konto: wunsch.konto ?? null,
      direkt: wunsch.direkt ?? null,
      ordnerAnlegen: wunsch.ordnerAnlegen ?? false,
      vorgang,
    });
    await laeufeLaden();
    for (const h of g.hinweise) melden("hinweis", h[useAnsicht.getState().sprache]);
    if (useDaten.getState().einstellungen?.open_logs_after_starting) gehen({ seite: "logs", lauf: g.lauf.id });
  } catch (e) {
    const f = alsFehler(e);
    if (!f.abbruch) fragen(frageZum(f, wunsch));
  } finally {
    beenden(profil, vorgang);
  }
}

export async function reparieren(profil: Id, name: string) {
  if (useAblauf.getState().vorgaenge[profil]) return;
  const vorgang = beginnen(profil, "reparatur");
  const t = texte().profile;
  try {
    await befehle.profil_reparieren({ profil, vorgang });
    melden("gut", t.repariert(name));
  } catch (e) {
    fehlerMelden(e);
  } finally {
    beenden(profil, vorgang);
  }
}

/** Fragt erst: Im Spiel ist vielleicht noch nicht gespeichert. */
export const stoppen = (laeufe: Id[]) => fragen({ art: "stoppen", laeufe });

export async function wirklichStoppen(laeufe: Id[]) {
  useAblauf.setState((s) => ({ schliessen: [...s.schliessen, ...laeufe] }));
  await Promise.all(laeufe.map((lauf) => befehle.lauf_beenden({ lauf }).catch(fehlerMelden)));
  await laeufeLaden();
  useAblauf.setState((s) => ({ schliessen: s.schliessen.filter((l) => !laeufe.includes(l)) }));
}

function hinweisen(h: Vorgangshinweis) {
  const t = texte().start;
  const text = {
    offline: t.offline,
    java_ersetzt: t.javaErsetzt,
    konto_offline: t.kontoOffline,
    weltstart_nicht_moeglich: t.weltstart,
    mod_vom_spieler: h.art === "mod_vom_spieler" ? t.modVomSpieler(h.datei) : "",
  }[h.art];
  melden("hinweis", text);
}

async function vonAussen() {
  try {
    for (const a of await befehle.aussen_abholen()) {
      // Gefragt hat schon das Programm selbst, und zwar nativ.
      if (a.art === "start") {
        waehlen(a.profil);
        gehen("spielen");
        void starten({ profil: a.profil, direkt: a.direkt ?? undefined });
      }
      else if (a.art === "fehler") fehlerMelden(a.fehler);
      else if (a.art === "profil") gehen({ seite: "profil", profil: a.profil });
      else if (a.art === "projekt") gehen({ seite: "mods", projekt: { quelle: a.plattform, id: a.projekt } });
      else void packOeffnen(a.datei, a.name);
    }
  } catch (f) {
    fehlerMelden(f);
  }
}

export function ablaufVerbinden() {
  void hoere("vorgang", ({ vorgang, ereignis: e }) => {
    const eintrag = Object.entries(useAblauf.getState().vorgaenge).find(([, v]) => v.vorgang === vorgang);
    if (!eintrag) return;
    if (e.art === "hinweis") return hinweisen(e.hinweis);
    const [profil, v] = eintrag;
    let anteil: number | undefined;
    if (e.art === "fortschritt") {
      if (e.bytes_gesamt > 0) anteil = e.bytes / e.bytes_gesamt;
      else if (e.dateien_gesamt > 0) anteil = e.dateien / e.dateien_gesamt;
      if (anteil !== undefined) anteil = Math.min(1, Math.max(0, anteil));
    }
    const stand = { schritt: e.schritt, anteil };
    useAblauf.setState((s) => ({ vorgaenge: { ...s.vorgaenge, [profil]: { ...v, stand } } }));
  });
  void hoere("spielende", ({ lauf, hinweise }) => {
    for (const h of hinweise) melden("hinweis", h[useAnsicht.getState().sprache]);
    if (lauf.ende?.grund.art === "absturz") fragen({ art: "absturz", lauf });
  });
  void hoere("aussen", () => void vonAussen());
}

export { vonAussen as aussenAbholen };
