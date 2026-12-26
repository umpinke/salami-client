import { Boxes, Gauge, Layers, Shirt } from "lucide-react";
import { Knopf } from "../bausteine/Knopf";
import { Schalterzeile } from "../bausteine/Schalter";
import { aendern } from "../seiten/einstellungen/teile";
import { useDaten } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";
import { Fensterknoepfe } from "../rahmen/Fensterknoepfe";
import { Rundblick } from "../rundblick/Rundblick";
import { Anmeldeschritte, FAMILIE, Fehlerkasten, Kinderhilfe, linkOeffnen } from "./Anmeldestand";
import { useAnmeldung } from "./useAnmeldung";

const Microsoft = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden>
    <path d="M0 0h9.4v9.4H0zM10.6 0H20v9.4h-9.4zM0 10.6h9.4V20H0zM10.6 10.6H20V20h-9.4z" />
  </svg>
);

export function Willkommen({ ohneKonto }: { ohneKonto: () => void }) {
  const t = useT();
  const w = t.willkommen;
  const d = t.gemein.einstellungen;
  const werte = useDaten((s) => s.einstellungen);
  const moeglich = useDaten((s) => s.programm?.anmeldung_moeglich ?? true);
  const { stand, anmelden, abbrechen } = useAnmeldung((k) => melden("gut", t.anmeldung.fertig(k.name)));
  const kind = stand.art === "fehler" && stand.fehler.code === "kinderkonto";
  const punkte = [
    [Boxes, w.punktMods],
    [Shirt, w.punktCapes],
    [Gauge, w.punktFps],
    [Layers, w.punktVersionen],
  ] as const;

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
          {w.zeile1}
          <br />
          {w.zeile2}
        </h1>
        <ul>
          {punkte.map(([Symbol, text]) => (
            <li key={text}>
              <Symbol aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      </section>
      <main className="willkommen-blatt">
        <h2>{kind ? t.anmeldung.kindTitel : w.titel}</h2>
        {kind ? <Kinderhilfe /> : <p>{w.text}</p>}
        {stand.art === "fehler" && !kind && <Fehlerkasten fehler={stand.fehler} />}
        {stand.art === "laeuft" ? (
          <>
            <Anmeldeschritte schritt={stand.schritt} />
            <Knopf gross onClick={abbrechen}>
              {t.allgemein.abbrechen}
            </Knopf>
          </>
        ) : (
          <>
            {kind && (
              <Knopf gross onClick={() => linkOeffnen(FAMILIE)}>
                {t.anmeldung.familie}
              </Knopf>
            )}
            <Knopf stufe="haupt" gross symbol={<Microsoft />} disabled={!moeglich} onClick={() => void anmelden()} className="willkommen-anmelden">
              {stand.art === "fehler" ? t.allgemein.nochmal : w.anmelden}
            </Knopf>
            <Knopf gross onClick={ohneKonto}>
              {w.ohne}
            </Knopf>
            <small>{moeglich ? w.ohneText : w.nichtMoeglich}</small>
            {werte && !kind && (
              <div className="willkommen-discord">
                <Schalterzeile name={d.discord} erklaerung={d.discordText} an={werte.enable_discord_presence} aendern={(an) => void aendern({ enable_discord_presence: an })} />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
