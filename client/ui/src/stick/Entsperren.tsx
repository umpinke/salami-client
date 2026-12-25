import { useEffect, useRef, useState, type FormEvent } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { Feld } from "../bausteine/Feld";
import { Knopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import type { Fehler } from "../bruecke/typen";
import { Fensterknoepfe } from "../rahmen/Fensterknoepfe";
import { Rundblick } from "../rundblick/Rundblick";
import { alsFehler, oeffnen } from "../speicher/daten";
import { useT } from "../sprache";
import { nachholen } from "./nachholen";
import { stickHolen } from "./speicher";

/** Steht statt aller Seiten, solange die Konten auf dem Stick verschlossen sind. */
export function Entsperren() {
  const t = useT();
  const e = t.stick.entsperren;
  const [passwort, setPasswort] = useState("");
  const [arbeitet, setArbeitet] = useState<"knopf" | "ohne" | null>(null);
  const [vergessen, setVergessen] = useState(false);
  const [panne, setPanne] = useState<Fehler | null>(null);
  const blatt = useRef<HTMLElement>(null);
  const falsch = panne?.code === "passwort_falsch";
  const feld = () => blatt.current?.querySelector("input");
  useEffect(() => feld()?.focus(), []);
  useEffect(() => {
    if (falsch) feld()?.select();
  }, [falsch, panne]);

  const tun = async (was: "knopf" | "ohne", auftrag: () => Promise<boolean>) => {
    if (arbeitet) return;
    setArbeitet(was);
    setPanne(null);
    try {
      if (await auftrag()) {
        await stickHolen();
        await oeffnen();
        nachholen();
      }
    } catch (f) {
      setPanne(alsFehler(f));
    }
    setArbeitet(null);
  };
  const entsperren = (ev: FormEvent) => {
    ev.preventDefault();
    if (passwort) void tun("knopf", async () => (await befehle.stick_entsperren({ passwort }), true));
  };
  return (
    <div className="willkommen">
      <header className="leiste" data-tauri-drag-region>
        <img className="leiste-logo" src="/logo.png" alt="" />
        <b className="leiste-name">Salami Client</b>
        <div className="leiste-ende">
          <Fensterknoepfe />
        </div>
      </header>
      <section className="willkommen-buehne auf-band">
        <Rundblick />
        <h1>
          {e.zeile1}
          <br />
          {e.zeile2}
        </h1>
      </section>
      <main className="willkommen-blatt" ref={blatt}>
        <h2>{e.titel}</h2>
        <p>{e.text}</p>
        <form className="stickschloss" onSubmit={entsperren}>
          <Feld
            name={e.passwort}
            type="password"
            autoComplete="current-password"
            wert={passwort}
            aendern={(w) => (setPasswort(w), setPanne(null))}
            readOnly={arbeitet !== null}
            fehler={falsch ? e.falsch : undefined}
          />
          <Knopf stufe="haupt" gross type="submit" laedt={arbeitet === "knopf"} disabled={!passwort || arbeitet !== null}>
            {e.knopf}
          </Knopf>
        </form>
        {panne && !falsch && <Fehlerkasten fehler={panne} />}
        <button type="button" className="textknopf" aria-expanded={vergessen} onClick={() => setVergessen(!vergessen)}>
          {e.vergessen}
        </button>
        {vergessen && (
          <>
            <small>{e.vergessenText}</small>
            <Knopf laedt={arbeitet === "ohne"} disabled={arbeitet !== null} onClick={() => void tun("ohne", () => befehle.stick_zuruecksetzen())}>
              {e.ohne}
            </Knopf>
          </>
        )}
      </main>
    </div>
  );
}
