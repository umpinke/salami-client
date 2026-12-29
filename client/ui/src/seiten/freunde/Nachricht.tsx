import { CircleAlert, Clapperboard, Download, ImageOff, RotateCw, X } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { linkOeffnen } from "../../anmeldung/Anmeldestand";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Symbolknopf } from "../../bausteine/Knopf";
import { Spieler } from "../../bausteine/Spieler";
import { Balken } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import { bildVomAnhang, clipVomAnhang, type Anhang, type Nachricht as Daten } from "../../bruecke/dienste";
import type { Id } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { Grossansicht } from "../mods/Grossansicht";
import { groesse } from "../profil/teile";
import { anhangLaden, nochmalSenden, useFreunde, verwerfen, type Unterwegs } from "./speicher";
import { stuecke } from "./verlauf";

function Text({ text }: { text: string }) {
  const t = useT();
  const c = t.gemein.chat;
  const [link, setLink] = useState<string | null>(null);
  return (
    <p>
      {stuecke(text).map((s, i) =>
        s.link ? (
          <button key={i} type="button" className="chatlink" onClick={() => setLink(s.link)}>
            {s.text}
          </button>
        ) : (
          s.text
        ),
      )}
      {link && (
        <Rueckfrage
          titel={c.linkTitel}
          ja={c.linkJa}
          zu={() => setLink(null)}
          bestaetigen={() => {
            linkOeffnen(link);
            setLink(null);
          }}
        >
          <p className="linkziel">{link}</p>
          <p>{c.linkText}</p>
        </Rueckfrage>
      )}
    </p>
  );
}

function Speichern({ anhang }: { anhang: Anhang }) {
  const c = useT().gemein.chat;
  const [laedt, setLaedt] = useState(false);
  return (
    <Symbolknopf
      name={c.speichern}
      disabled={laedt}
      onClick={() => {
        setLaedt(true);
        befehle
          .chat_anhang_speichern({ anhang: anhang.id, vorgang: neuerVorgang() })
          .then((name) => name && melden("gut", c.gespeichert(name)))
          .catch(fehlerMelden)
          .finally(() => setLaedt(false));
      }}
    >
      <Download />
    </Symbolknopf>
  );
}

function Datei({ anhang, spieler }: { anhang: Anhang; spieler: Id }) {
  const t = useT();
  const c = t.gemein.chat;
  const sprache = useAnsicht((s) => s.sprache);
  const laedt = useFreunde((s) => s.laedt[anhang.id]);
  const kasten = useRef<HTMLDivElement>(null);
  const [gross, setGross] = useState(false);
  const [kaputt, setKaputt] = useState(false);
  const nichtAbspielbar = useCallback(() => setKaputt(true), []);
  const { id, art, name, da, abgelaufen } = anhang;
  const fehlt = !da && abgelaufen;
  const versucht = laedt !== undefined;

  // Bilder kommen von selbst, sobald man zu ihnen scrollt; Clips sind groß und warten auf den Klick.
  useEffect(() => {
    const k = kasten.current;
    if (!k || art !== "bild" || da || fehlt || versucht || typeof IntersectionObserver === "undefined") return;
    const beobachter = new IntersectionObserver((x) => {
      if (x.some((y) => y.isIntersecting)) void anhangLaden(spieler, id);
    });
    beobachter.observe(k);
    return () => beobachter.disconnect();
  }, [art, da, fehlt, id, spieler, versucht]);

  if (fehlt) {
    return (
      <p className="datei-weg">
        <ImageOff aria-hidden />
        {c.anhangArt[art]}: {c.weg}
      </p>
    );
  }
  if (!da) {
    const fehler = typeof laedt === "object" ? laedt : null;
    return (
      <div className="datei" ref={kasten}>
        {typeof laedt === "number" ? (
          <div className="datei-laedt">
            <span>{c.laedtAnhang}</span>
            <Balken name={c.laedtAnhang} anteil={laedt} />
          </div>
        ) : (
          <button type="button" className="datei-holen" onClick={() => void anhangLaden(spieler, id)}>
            {fehler ? <RotateCw aria-hidden /> : art === "clip" ? <Clapperboard aria-hidden /> : <Download aria-hidden />}
            {art === "clip" ? c.clipLaden(groesse(anhang.bytes, sprache)) : c.bildLaden(name)}
          </button>
        )}
        {fehler && <small role="alert">{fehler.titel}</small>}
        <small>{name}</small>
      </div>
    );
  }
  return (
    <div className="datei">
      {kaputt ? (
        <p className="datei-weg">
          <ImageOff aria-hidden />
          {c.abspielenFehlt}
        </p>
      ) : art === "clip" ? (
        <Spieler url={clipVomAnhang(id)} name={name} kaputt={nichtAbspielbar} />
      ) : (
        <button type="button" className="datei-bild" aria-label={c.ansehen(name)} onClick={() => setGross(true)}>
          <img src={bildVomAnhang(id, 1024)} alt="" draggable={false} onError={() => setKaputt(true)} />
        </button>
      )}
      <div className="datei-fuss">
        <small>{name}</small>
        <Speichern anhang={anhang} />
      </div>
      {gross && <Grossansicht bilder={[{ url: bildVomAnhang(id, null), titel: name }]} anfang={0} zu={() => setGross(false)} />}
    </div>
  );
}

export const Nachricht = memo(function Nachricht({ n, eigene, neuerBlock, spieler, name }: { n: Daten; eigene: boolean; neuerBlock: boolean; spieler: Id; name: string }) {
  const t = useT().gemein.chat;
  const sprache = useAnsicht((s) => s.sprache);
  const uhr = new Intl.DateTimeFormat(sprache, { hour: "2-digit", minute: "2-digit" }).format(n.zeit);
  return (
    <li className="blase" data-eigene={eigene || undefined} data-block={neuerBlock || undefined}>
      <span className="nur-vorlesen">{eigene ? t.du : name}: </span>
      {n.anhang ? <Datei anhang={n.anhang} spieler={spieler} /> : <Text text={n.text} />}
      <time dateTime={new Date(n.zeit).toISOString()}>{uhr}</time>
    </li>
  );
});

/** Eigene Nachricht, die noch nicht angekommen ist */
export function Wartende({ u, spieler }: { u: Unterwegs; spieler: Id }) {
  const { gemein, allgemein } = useT();
  const t = gemein.chat;
  const { abbrechen } = allgemein;
  const { fehler, datei } = u;
  return (
    <li className="blase" data-eigene data-wartet={fehler ? "fehler" : ""}>
      <span className="nur-vorlesen">{t.du}: </span>
      {datei ? (
        <div className="datei">
          <small>{datei.name}</small>
          {!fehler && <Balken name={datei.name} anteil={datei.anteil} />}
        </div>
      ) : (
        <p>{u.text}</p>
      )}
      {fehler ? (
        <div className="nichtgesendet" role="alert">
          <CircleAlert aria-hidden />
          <span>
            <b>{t.nichtGesendet}.</b> {fehler.titel} {fehler.text}
          </span>
          <button type="button" className="textknopf" onClick={() => nochmalSenden(spieler, u)}>
            {t.nochmal}
          </button>
          <button type="button" className="textknopf" onClick={() => verwerfen(spieler, u.nr)}>
            {t.verwerfen}
          </button>
        </div>
      ) : (
        <span className="sendet">
          {t.sendet}
          {datei && (
            <Symbolknopf name={abbrechen} onClick={() => void befehle.vorgang_abbrechen({ vorgang: datei.vorgang }).catch(fehlerMelden)}>
              <X />
            </Symbolknopf>
          )}
        </span>
      )}
    </li>
  );
}
