import { ExternalLink, Smartphone } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fehlerkasten, linkOeffnen } from "../anmeldung/Anmeldestand";
import { Kontohinweis } from "../anmeldung/Kontohinweis";
import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { useSekunden } from "../bausteine/takt";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import type { Kopplung } from "../bruecke/dienste";
import type { Fehler } from "../bruecke/typen";
import { gespraechsdauer } from "../anruf/dauer";
import { useEreignis } from "../seiten/profil/arbeit";
import { appLaden } from "../seiten/quests/speicher";
import { alsFehler } from "../speicher/daten";
import { useT } from "../sprache";
import { qrcode, qrpfad } from "./qr";

const WEBSEITE = "https://salami-client.umpinke.de";

function Qr({ adresse, name }: { adresse: string; name: string }) {
  const bild = useMemo(() => {
    const code = qrcode(adresse);
    return code && qrpfad(code);
  }, [adresse]);
  if (!bild) return null;
  return (
    <svg className="qr" viewBox={`0 0 ${bild.breite} ${bild.breite}`} role="img" aria-label={name} shapeRendering="crispEdges">
      <path d={bild.pfad} />
    </svg>
  );
}

/** Zeigt den Code, bis ein Handy ihn benutzt hat. */
export default function Koppeln({ zu }: { zu: () => void }) {
  const t = useT();
  const h = t.gemein.handy;
  const [kopplung, setKopplung] = useState<Kopplung | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [geraet, setGeraet] = useState<string | null>(null);
  const jetzt = useSekunden(kopplung !== null && !geraet);
  const lauf = useRef(0);

  const holen = useCallback(async () => {
    const meiner = ++lauf.current;
    setKopplung(null);
    setFehler(null);
    try {
      const k = await befehle.app_koppeln();
      if (meiner === lauf.current) setKopplung(k);
    } catch (f) {
      const e = alsFehler(f);
      if (meiner === lauf.current && !e.abbruch) setFehler(e);
    }
  }, []);
  useEffect(() => {
    const uhr = setTimeout(() => void holen());
    const zaehler = lauf;
    return () => {
      clearTimeout(uhr);
      zaehler.current++;
      void befehle.app_koppeln_beenden().catch(() => {});
    };
  }, [holen]);
  useEreignis("app_gekoppelt", ({ name }) => {
    setGeraet(name);
    void appLaden();
  });

  const rest = kopplung ? kopplung.ablauf - jetzt : 0;
  const lage = fehler?.code === "kein_konto" ? "abgemeldet" : fehler?.code === "neuanmeldung_noetig" ? "abgelaufen" : null;
  const inhalt = () => {
    if (geraet) return <Zustand titel={h.klappt(geraet)} text={h.klapptText} />;
    if (lage) return <Kontohinweis lage={lage} text={h.abgemeldet} />;
    if (fehler) return <Fehlerkasten fehler={fehler} />;
    if (!kopplung) return <Zustand laedt titel={h.laedt} />;
    if (rest <= 0) return <Zustand titel={h.abgelaufen} />;
    return (
      <>
        <div className="koppelcode">
          <Qr adresse={kopplung.adresse} name={h.qr} />
          <div>
            <ol>
              <li>{h.schritt1}</li>
              <li>{h.schritt2}</li>
            </ol>
            <b aria-label={`${h.code}: ${kopplung.code.split("").join(" ")}`}>{kopplung.code.replace(/(\d{3})(?=\d)/, "$1 ")}</b>
            <small>{h.gilt(gespraechsdauer(rest))}</small>
          </div>
        </div>
        <p className="koppelwarnung">{h.geheim}</p>
        <p>{h.wasHoch}</p>
        <div className="koppelapp">
          <Smartphone aria-hidden />
          <span>
            <b>{h.app}</b>
            {h.appText}
          </span>
          <Knopf symbol={<ExternalLink aria-hidden />} onClick={() => linkOeffnen(WEBSEITE)}>
            {h.zurWebsite}
          </Knopf>
        </div>
      </>
    );
  };
  const knopf = geraet ? (
    <Knopf stufe="haupt" data-fokus onClick={zu}>
      {h.fertig}
    </Knopf>
  ) : lage ? null : fehler ? (
    <Knopf stufe="haupt" onClick={() => void holen()}>
      {t.allgemein.nochmal}
    </Knopf>
  ) : kopplung && rest <= 0 ? (
    <Knopf stufe="haupt" onClick={() => void holen()}>
      {h.neuerCode}
    </Knopf>
  ) : null;
  return (
    <Dialog titel={h.titel} zu={zu} fuss={knopf}>
      <div className="koppeln">
        {!geraet && !lage && <p>{h.text}</p>}
        {inhalt()}
      </div>
    </Dialog>
  );
}
