import { useState, type FormEvent } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { Dialog } from "../bausteine/Dialog";
import { Feld } from "../bausteine/Feld";
import { Knopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import type { Fehler } from "../bruecke/typen";
import { alsFehler, kontenLaden } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";
import { passwortPruefen, stickHolen, useStick } from "./speicher";

interface NeuesProps {
  neu: string;
  wieder: string;
  setNeu: (w: string) => void;
  setWieder: (w: string) => void;
  namen: [string, string];
  /** nach dem ersten Absenden auch leere Felder bemängeln */
  streng: boolean;
  fokus?: boolean;
}

/** Zwei Felder für ein neues Passwort. Fehler erscheinen erst, wenn das jeweilige Feld verlassen wurde. */
export function NeuesPasswort({ neu, wieder, setNeu, setWieder, namen, streng, fokus }: NeuesProps) {
  const t = useT().stick.erstellen;
  const [verlassen, setVerlassen] = useState({ neu: false, wieder: false });
  const f = passwortPruefen(neu, wieder);
  const kurz = f === "kurz" && (streng || (verlassen.neu && neu !== ""));
  const ungleich = f === "ungleich" && (streng || (verlassen.wieder && wieder !== ""));
  return (
    <>
      <Feld name={namen[0]} type="password" autoComplete="new-password" wert={neu} aendern={setNeu} data-fokus={fokus || undefined} fehler={kurz ? t.kurz : undefined} onBlur={() => setVerlassen((v) => ({ ...v, neu: true }))} />
      <Feld name={namen[1]} type="password" autoComplete="new-password" wert={wieder} aendern={setWieder} fehler={ungleich ? t.ungleich : undefined} onBlur={() => setVerlassen((v) => ({ ...v, wieder: true }))} />
    </>
  );
}

export function Passwortdialog({ zu }: { zu: () => void }) {
  const t = useT();
  const p = t.stick.passwort;
  const aendern = useStick((s) => s.stand?.schloss) === "offen";
  const [alt, setAlt] = useState("");
  const [neu, setNeu] = useState("");
  const [wieder, setWieder] = useState("");
  const [streng, setStreng] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const [panne, setPanne] = useState<Fehler | null>(null);
  const falsch = panne?.code === "passwort_falsch";

  const los = async (e: FormEvent) => {
    e.preventDefault();
    setStreng(true);
    if (laedt || passwortPruefen(neu, wieder) || (aendern && !alt)) return;
    setLaedt(true);
    setPanne(null);
    try {
      await befehle.stick_passwort_setzen({ alt: aendern ? alt : null, neu });
      await Promise.all([stickHolen(), kontenLaden()]);
      melden("gut", p.fertig);
      const { danach } = useStick.getState();
      zu();
      danach?.();
    } catch (f) {
      setPanne(alsFehler(f));
      setLaedt(false);
    }
  };
  return (
    <Dialog
      titel={aendern ? p.aendern : p.festlegen}
      zu={() => !laedt && zu()}
      schmal
      fuss={
        <>
          <Knopf onClick={zu} disabled={laedt}>
            {t.allgemein.abbrechen}
          </Knopf>
          <Knopf stufe="haupt" type="submit" form="stick-passwort" laedt={laedt}>
            {p.speichern}
          </Knopf>
        </>
      }
    >
      <form id="stick-passwort" className="formular stickform" onSubmit={(e) => void los(e)}>
        {aendern ? (
          <Feld
            name={p.alt}
            type="password"
            autoComplete="current-password"
            wert={alt}
            aendern={(w) => (setAlt(w), setPanne(null))}
            fehler={falsch ? t.stick.entsperren.falsch : streng && !alt ? t.stick.erstellen.fehlt : undefined}
            data-fokus
          />
        ) : (
          <p>{p.festlegenText}</p>
        )}
        <NeuesPasswort neu={neu} wieder={wieder} setNeu={setNeu} setWieder={setWieder} namen={[p.neu, p.wieder]} streng={streng} fokus={!aendern} />
        <small className="feld-hilfe">{t.stick.erstellen.passwortHilfe}</small>
        {panne && !falsch && <Fehlerkasten fehler={panne} />}
      </form>
    </Dialog>
  );
}
