import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import { hoere } from "../../bruecke/ereignisse";
import type { Fehler, Id, Vorgangsereignis } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";

type Fortschritt = Extract<Vorgangsereignis, { art: "fortschritt" }>;

/** 0 bis 1; `undefined`, solange der Umfang unbekannt ist */
export function anteilVon(e: Fortschritt): number | undefined {
  const anteil = e.bytes_gesamt > 0 ? e.bytes / e.bytes_gesamt : e.dateien_gesamt > 0 ? e.dateien / e.dateien_gesamt : undefined;
  return anteil === undefined ? undefined : Math.min(1, Math.max(0, anteil));
}

/** Der letzte Stand eines Vorgangs, für Dialoge, die ihn selbst führen */
export function useFortschritt(vorgang: Id | null): Fortschritt | null {
  const [stand, setStand] = useState<{ vorgang: Id; ereignis: Fortschritt } | null>(null);
  useEreignis("vorgang", ({ vorgang: v, ereignis: e }) => {
    if (v === vorgang && e.art === "fortschritt") setStand({ vorgang: v, ereignis: e });
  });
  return stand && stand.vorgang === vorgang ? stand.ereignis : null;
}

export interface Arbeit {
  vorgang: Id;
  /** fehlt, solange der Umfang unbekannt ist */
  anteil?: number;
}

/** Was gerade an welchem Eintrag läuft. Liegt außerhalb der Seite: Ein Reiterwechsel verliert nichts. */
export const useArbeiten = create<Record<string, Arbeit>>(() => ({}));
export const useArbeit = (schluessel: string): Arbeit | undefined => useArbeiten((s) => s[schluessel]);

const setzen = (schluessel: string[], arbeit: Arbeit | null) =>
  useArbeiten.setState((s) => {
    const neu = { ...s };
    for (const k of schluessel) {
      if (arbeit) neu[k] = arbeit;
      else delete neu[k];
    }
    return neu;
  }, true);

/** Sperrt die Einträge, solange `tun` läuft, und meldet Fehler. `false`: hat nicht geklappt oder läuft schon. */
export async function arbeiten(schluessel: string[], tun: (vorgang: Id) => Promise<unknown>): Promise<boolean> {
  if (schluessel.some((k) => k in useArbeiten.getState())) return false;
  const vorgang = neuerVorgang();
  setzen(schluessel, { vorgang });
  const abmelden = hoere("vorgang", ({ vorgang: v, ereignis: e }) => {
    if (v !== vorgang || e.art !== "fortschritt") return;
    setzen(schluessel, { vorgang, anteil: anteilVon(e) });
  });
  try {
    await tun(vorgang);
    return true;
  } catch (f) {
    fehlerMelden(f);
    return false;
  } finally {
    void abmelden.then((ab) => ab());
    setzen(schluessel, null);
  }
}

export const arbeitAbbrechen = (a: Arbeit) => void befehle.vorgang_abbrechen({ vorgang: a.vorgang }).catch(fehlerMelden);

export interface Geladen<T> {
  daten?: T;
  fehler?: Fehler;
  /** Neu holen; das Alte bleibt so lange stehen. */
  neu: () => Promise<void>;
  /** Nach einem Fehler noch einmal, mit sichtbarem Laden */
  nochmal: () => void;
  /** Antwort eines Befehls, der gleich den neuen Stand liefert */
  setzen: (daten: T) => void;
}

/** Lädt, sobald sich der Schlüssel ändert. Überholte Antworten zählen nicht. */
export function useLaden<T>(schluessel: string, laden: () => Promise<T>): Geladen<T> {
  const [stand, setStand] = useState<{ fuer: string | null; daten?: T; fehler?: Fehler }>({ fuer: null });
  const nr = useRef(0);
  const lader = useRef(laden);
  useEffect(() => {
    lader.current = laden;
  });
  const neu = useCallback(async () => {
    const meine = ++nr.current;
    let raus: { daten?: T; fehler?: Fehler };
    try {
      raus = { daten: await lader.current() };
    } catch (f) {
      raus = { fehler: alsFehler(f) };
    }
    if (meine === nr.current) setStand({ fuer: schluessel, ...raus });
  }, [schluessel]);
  useEffect(() => {
    const uhr = setTimeout(() => void neu());
    return () => {
      clearTimeout(uhr);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- ein Zähler, kein Element: gerade der neueste Stand zählt
      nr.current++;
    };
  }, [neu]);
  const nochmal = useCallback(() => {
    setStand({ fuer: null });
    void neu();
  }, [neu]);
  const setzen = useCallback(
    (daten: T) => {
      nr.current++;
      setStand({ fuer: schluessel, daten });
    },
    [schluessel],
  );
  const gilt = stand.fuer === schluessel;
  return { daten: gilt ? stand.daten : undefined, fehler: gilt ? stand.fehler : undefined, neu, nochmal, setzen };
}

/** Ein Ereignis des Programms, solange das Bauteil da ist */
export function useEreignis<E extends Parameters<typeof hoere>[0]>(name: E, tun: Parameters<typeof hoere<E>>[1]) {
  const zuletzt = useRef(tun);
  useEffect(() => {
    zuletzt.current = tun;
  });
  useEffect(() => {
    const ab = hoere(name, (d) => zuletzt.current(d));
    return () => void ab.then((abmelden) => abmelden());
  }, [name]);
}
