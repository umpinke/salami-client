import { CircleAlert, Copy } from "lucide-react";
import { Balken } from "../bausteine/Zustand";
import { Knopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import type { Anmeldeschritt, Fehler } from "../bruecke/typen";
import { fehlerMelden } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";

export const FAMILIE = "https://account.microsoft.com/family";
export const linkOeffnen = (url: string) => void befehle.link_oeffnen({ url }).catch(fehlerMelden);

/** Wo die Anmeldung gerade steht, mit dem Link zum Selberöffnen */
export function Anmeldeschritte({ schritt }: { schritt: Anmeldeschritt | null }) {
  const t = useT();
  const a = t.anmeldung;
  const [titel, text] = {
    beginn: [a.schrittOeffnet, ""],
    browser_geoeffnet: [a.schrittWartet, a.schrittWartetText],
    browser_fehlgeschlagen: [a.browserFehlt, a.browserFehltText],
    fenster_geoeffnet: [a.schrittFenster, a.schrittWartetText],
    antwort_erhalten: [a.schrittPrueft, ""],
  }[schritt?.art ?? "beginn"] as [string, string];
  const adresse = schritt && "adresse" in schritt ? schritt.adresse : null;
  const kopieren = async () => {
    try {
      await befehle.text_kopieren({ text: adresse ?? "" });
      melden("gut", t.allgemein.kopiert);
    } catch (f) {
      fehlerMelden(f);
    }
  };
  return (
    <div className="anmeldestand" role="status">
      <b>{titel}</b>
      {text && <p>{text}</p>}
      <Balken name={titel} />
      {adresse && (
        <Knopf stufe="still" symbol={<Copy aria-hidden />} onClick={() => void kopieren()}>
          {a.linkKopieren}
        </Knopf>
      )}
    </div>
  );
}

export function Fehlerkasten({ fehler }: { fehler: Fehler }) {
  const t = useT();
  return (
    <div className="fehlerkasten" role="alert">
      <CircleAlert aria-hidden />
      <div>
        <b>{fehler.titel}</b>
        {fehler.text && <p>{fehler.text}</p>}
        {fehler.technisch && (
          <details className="technisch">
            <summary>{t.allgemein.technisch}</summary>
            <pre>{fehler.technisch}</pre>
          </details>
        )}
      </div>
    </div>
  );
}

export function Kinderhilfe() {
  const a = useT().anmeldung;
  return (
    <>
      <p>{a.kindText}</p>
      <ol className="schritte">
        {a.kindSchritte.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </>
  );
}
