import { useCallback, useEffect, useRef, useState } from "react";
import { befehle, neuerVorgang } from "../bruecke/befehle";
import { hoere } from "../bruecke/ereignisse";
import type { Anmeldeschritt, Fehler, Konto } from "../bruecke/typen";
import { alsFehler, kontenLaden } from "../speicher/daten";
import { stickDialog } from "../stick/speicher";

export type Anmeldestand =
  | { art: "ruht" }
  | { art: "laeuft"; schritt: Anmeldeschritt | null }
  | { art: "fehler"; fehler: Fehler };

/** Eine Anmeldung zur Zeit. Verschwindet das Bauteil, wird sie abgebrochen. */
export function useAnmeldung(fertig: (k: Konto) => void) {
  const [stand, setStand] = useState<Anmeldestand>({ art: "ruht" });
  const vorgang = useRef<string | null>(null);
  const danach = useRef(fertig);
  const nochmal = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    danach.current = fertig;
  });

  const abbrechen = useCallback(() => {
    if (vorgang.current) void befehle.vorgang_abbrechen({ vorgang: vorgang.current }).catch(() => {});
    vorgang.current = null;
    setStand({ art: "ruht" });
  }, []);

  const anmelden = useCallback(async () => {
    if (vorgang.current) return;
    const meiner = neuerVorgang();
    vorgang.current = meiner;
    setStand({ art: "laeuft", schritt: null });
    try {
      const konto = await befehle.konto_anmelden({ vorgang: meiner });
      await kontenLaden();
      if (vorgang.current !== meiner) return;
      vorgang.current = null;
      setStand({ art: "ruht" });
      danach.current(konto);
    } catch (e) {
      if (vorgang.current !== meiner) return;
      vorgang.current = null;
      const fehler = alsFehler(e);
      // Erst das Passwort für den Stick, dann geht es von selbst weiter.
      if (fehler.code === "stick_passwort_fehlt") stickDialog("passwort", () => void nochmal.current?.());
      setStand(fehler.abbruch || fehler.code === "stick_passwort_fehlt" ? { art: "ruht" } : { art: "fehler", fehler });
    }
  }, []);

  useEffect(() => {
    nochmal.current = anmelden;
  }, [anmelden]);

  useEffect(() => {
    let da = true;
    const ab = hoere("anmeldung", (e) => {
      if (da && e.vorgang === vorgang.current) setStand({ art: "laeuft", schritt: e.schritt });
    });
    return () => {
      da = false;
      void ab.then((abmelden) => abmelden());
      if (vorgang.current) void befehle.vorgang_abbrechen({ vorgang: vorgang.current }).catch(() => {});
      vorgang.current = null;
    };
  }, []);

  return { stand, anmelden, abbrechen };
}
