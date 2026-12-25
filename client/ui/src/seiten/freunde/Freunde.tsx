import { ChevronDown, Eye, MessageCircle, Phone, Power, UserCheck } from "lucide-react";
import { useState } from "react";
import { Kontohinweis } from "../../anmeldung/Kontohinweis";
import { imAnruf, useAnruf } from "../../anruf/speicher";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Klappe, useKlappe } from "../../bausteine/Klappe";
import { Knopf } from "../../bausteine/Knopf";
import { Schalterzeile } from "../../bausteine/Schalter";
import { useSekunden } from "../../bausteine/takt";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Freundestand } from "../../bruecke/dienste";
import { fehlerMelden } from "../../speicher/daten";
import { useT } from "../../sprache";
import { Einschalten } from "../Einschalten";
import { Gespraech } from "./Gespraech";
import { Liste } from "./Liste";
import { anrufeSchalten, freundVon, schalten, useFreunde } from "./speicher";

/** „Verbunden, Anrufe an“ im Band; dahinter Anrufe und Ausschalten */
function Verbindung({ stand }: { stand: Freundestand }) {
  const t = useT().gemein.freunde;
  const klappe = useKlappe();
  const [aus, setAus] = useState(false);
  const telefoniert = useAnruf((s) => imAnruf(s.anruf));
  const text = stand.verbindung === "verbunden" ? t.verbunden : stand.verbindung === "getrennt" ? t.getrennt : t.verbindetKurz;
  return (
    <>
      <button type="button" className="verbindung" {...klappe.knopf}>
        <span className="statuspunkt" data-status={stand.verbindung === "verbunden" ? "game" : stand.verbindung === "getrennt" ? "weg" : "launcher"} aria-hidden />
        <span>{text}</span>
        <span>{stand.anrufe ? t.anrufeAn : t.anrufeAus}</span>
        <ChevronDown aria-hidden />
      </button>
      {klappe.an && (
        <Klappe name={t.verbindung} an={klappe.an} zu={klappe.zu}>
          <Schalterzeile name={t.anrufeAnnehmen} erklaerung={t.anrufeAnnehmenText} an={stand.anrufe} aendern={(an) => void anrufeSchalten(an)} />
          <hr />
          <button
            type="button"
            className="menuepunkt"
            onClick={() => {
              klappe.zu();
              setAus(true);
            }}
          >
            <Power aria-hidden />
            <span>{t.ausschalten}</span>
          </button>
        </Klappe>
      )}
      {aus && (
        <Rueckfrage
          titel={t.ausTitel}
          ja={t.ausschalten}
          zu={() => setAus(false)}
          bestaetigen={() => {
            setAus(false);
            void schalten(false).then((f) => f && fehlerMelden(f));
          }}
        >
          <p>{t.ausText}</p>
          {telefoniert && <p>{t.ausAnruf}</p>}
        </Rueckfrage>
      )}
    </>
  );
}

function Getrennt({ stand }: { stand: Freundestand }) {
  const t = useT().gemein.freunde;
  const jetzt = useSekunden(stand.naechster_versuch !== null);
  const [laedt, setLaedt] = useState(false);
  const sekunden = stand.naechster_versuch ? Math.ceil((stand.naechster_versuch - jetzt) / 1000) : 0;
  return (
    <div className="getrennt" role="status">
      <div>
        <b>{stand.fehler?.titel ?? t.getrennt}</b>
        <span>{t.getrenntText}</span>
        {/* Der Zähler soll Vorleser nicht jede Sekunde wecken. */}
        {sekunden > 0 && <span aria-hidden>{t.naechster(sekunden)}</span>}
      </div>
      <Knopf
        laedt={laedt}
        onClick={() => {
          setLaedt(true);
          void befehle
            .freunde_verbinden()
            .catch(fehlerMelden)
            .finally(() => setLaedt(false));
        }}
      >
        {t.jetztVerbinden}
      </Knopf>
    </div>
  );
}

export default function Freunde() {
  const t = useT().gemein;
  const f = t.freunde;
  const stand = useFreunde((s) => s.stand);
  const offen = useFreunde((s) => s.offen);
  const lage = stand?.verbindung;
  const freund = freundVon(stand, offen);

  const inhalt = () => {
    if (!stand || !lage) return <Zustand laedt titel={f.verbindet} />;
    if (lage === "abgemeldet" || lage === "abgelaufen") return <Kontohinweis lage={lage} text={t.konto.abgemeldetFreunde} />;
    if (lage === "aus") {
      return (
        <Einschalten
          titel={f.einTitel}
          text={f.einText}
          punkte={[
            { symbol: MessageCircle, titel: f.einNachrichten, text: f.einNachrichtenText, wichtig: true },
            { symbol: Eye, titel: f.einOnline, text: f.einOnlineText },
            { symbol: Phone, titel: f.einAnrufe, text: f.einAnrufeText },
            { symbol: UserCheck, titel: f.einAnnehmen, text: f.einAnnehmenText },
          ]}
          knopf={f.einschalten}
          danach={f.einSpaeter}
          schalten={() => schalten(true)}
        />
      );
    }
    if (!stand.liste) {
      if (lage !== "getrennt") return <Zustand laedt titel={f.verbindet} />;
      return (
        <div className="freunde-allein">
          <Getrennt stand={stand} />
        </div>
      );
    }
    return (
      <div className="freunde">
        <Liste stand={stand} liste={stand.liste} />
        <div className="freunde-rechts">
          {lage === "getrennt" && <Getrennt stand={stand} />}
          {freund ? <Gespraech key={freund.uuid} freund={freund} ich={stand.liste.ich.uuid} verbunden={lage === "verbunden"} /> : stand.liste.freunde.length > 0 ? <Zustand titel={f.waehlen} text={f.waehlenText} /> : <Zustand titel={f.leer} text={f.leerText} />}
        </div>
      </div>
    );
  };
  return (
    <div className="gemeinseite">
      <header className="flachband auf-band">
        <h1>{f.titel}</h1>
        {stand && (lage === "verbunden" || lage === "verbindet" || lage === "getrennt") && <Verbindung stand={stand} />}
      </header>
      {inhalt()}
    </div>
  );
}
