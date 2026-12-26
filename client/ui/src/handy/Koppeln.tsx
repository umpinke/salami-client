import { ExternalLink, Smartphone } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fehlerkasten, linkOeffnen } from "../anmeldung/Anmeldestand";
import { Kontohinweis } from "../anmeldung/Kontohinweis";
import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { Schalterzeile } from "../bausteine/Schalter";
import { useSekunden } from "../bausteine/takt";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import type { Kopplung } from "../bruecke/dienste";
import type { Fehler } from "../bruecke/typen";
import { gespraechsdauer } from "../anruf/dauer";
import { aendern } from "../seiten/einstellungen/teile";
import { useEreignis, useLaden } from "../seiten/profil/arbeit";
import { appLaden } from "../seiten/quests/speicher";
import { alsFehler, useDaten } from "../speicher/daten";
import { useKonto } from "../speicher/konto";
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
function Code({ zu, clips }: { zu: () => void; clips: boolean }) {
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
    if (geraet) return <Zustand titel={h.klappt(geraet)} text={clips ? h.klapptTextClips : h.klapptText} />;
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
        {inhalt()}
      </div>
    </Dialog>
  );
}

/** Vor dem Code steht vollständig da, was das Handy sieht. Ohne „Weiter“ gibt es keinen. */
export default function Koppeln({ zu }: { zu: () => void }) {
  const t = useT();
  const h = t.gemein.handy;
  const konto = useKonto();
  const mehrere = useDaten((s) => (s.konten?.length ?? 0) > 1);
  const werte = useDaten((s) => s.einstellungen);
  const stand = useLaden(`koppeln/${konto?.id}`, () => befehle.app_stand());
  const [bilder, setBilder] = useState<boolean>();
  const [clips, setClips] = useState<boolean>();
  const [laedt, setLaedt] = useState(false);
  const [fertig, setFertig] = useState(false);
  if (fertig) return <Code zu={zu} clips={!!clips} />;

  // Wer schon gekoppelt hat, behält seinen Stand; sonst gehen Clips erst mit einem eigenen Ja hoch.
  const schon = stand.daten?.lage === "gekoppelt";
  const bilderAn = bilder ?? (schon ? !!werte?.salami_app_sync : true);
  const clipsAn = bilderAn && (clips ?? (schon && !!werte?.salami_app_clips));
  const weiter = async () => {
    setLaedt(true);
    const gut = await aendern({ salami_app_sync: bilderAn, salami_app_clips: clipsAn });
    setLaedt(false);
    if (!gut) return;
    setClips(clipsAn);
    setFertig(true);
  };
  const lage = !konto || stand.daten?.lage === "abgemeldet" ? "abgemeldet" : stand.daten?.lage === "abgelaufen" ? "abgelaufen" : null;
  const bereit = !lage && stand.daten && werte;
  return (
    <Dialog
      titel={h.titel}
      zu={zu}
      fuss={
        bereit && (
          <>
            <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
            <Knopf stufe="haupt" laedt={laedt} data-fokus onClick={() => void weiter()}>
              {h.weiter}
            </Knopf>
          </>
        )
      }
    >
      <div className="koppeln">
        {lage ? (
          <Kontohinweis lage={lage} text={h.abgemeldet} />
        ) : stand.fehler ? (
          <Fehlerkasten fehler={stand.fehler} />
        ) : !bereit ? (
          <Zustand laedt titel={t.programm.oeffnet} />
        ) : (
          <>
            <p>{h.vorherText}</p>
            <div className="koppelwahl">
              <Schalterzeile name={h.abgleich} erklaerung={`${h.bilderText} ${t.gemein.spielzeit}`} an={bilderAn} aendern={setBilder} />
              <Schalterzeile name={h.clips} erklaerung={h.clipsVorher} an={clipsAn} gesperrt={!bilderAn} aendern={setClips} />
            </div>
            <p>{h.immer}</p>
            {mehrere && <p>{h.mehrereKonten(konto?.name ?? "")}</p>}
            <p className="koppelwarnung">{h.geheim}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
