import { ArrowDown, ArrowLeft, Ban, Clapperboard, Download, FileImage, ImagePlus, Images, Phone, SendHorizontal, UserMinus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { anrufen, imAnruf, tonMoeglich, useAnruf } from "../../anruf/speicher";
import { Rueckfrage } from "../../bausteine/Dialog";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Menue } from "../../bausteine/Menue";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Freund } from "../../bruecke/dienste";
import type { Datei, Id } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { useEreignis } from "../profil/arbeit";
import { Kopf } from "./Kopf";
import { Status } from "./Liste";
import { Nachricht, Wartende } from "./Nachricht";
import { Clipwahl } from "../clips/Clipwahl";
import { useClipsDa } from "../clips/speicher";
import { Screenshotwahl } from "./Screenshotwahl";
import { vorDemSenden, wareAusClip, wareAusDatei, wareAusScreenshot } from "./Sendevorschau";
import { entwurfSetzen, lesen, oeffnen, senden, useFreunde } from "./speicher";
import { zeilen } from "./verlauf";

const LAENGE = 256;
const NAH = 60;
const brauchbar = (d: Datei) => d.art === "bild" || d.art === "clip" || d.art === "skin";

function Kopfzeile({ freund, verbunden }: { freund: Freund; verbunden: boolean }) {
  const t = useT();
  const { anruf: a, freunde: f } = t.gemein;
  const telefoniert = useAnruf((s) => imAnruf(s.anruf));
  const [weg, setWeg] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const hindernis = !tonMoeglich() ? a.keinTon : telefoniert ? a.schonImAnruf : !verbunden || !freund.anrufbar ? a.nichtErreichbar : null;
  const entfernen = async () => {
    setLaedt(true);
    try {
      await befehle.freund_entfernen({ spieler: freund.uuid });
      melden("gut", f.entfernt(freund.name));
    } catch (e) {
      fehlerMelden(e);
    }
    setLaedt(false);
    setWeg(false);
  };
  return (
    <header className="chatkopf auf-band">
      <Symbolknopf name={f.alleFreunde} onClick={() => oeffnen(null)}>
        <ArrowLeft />
      </Symbolknopf>
      <Kopf von={freund} />
      <div>
        <h2>{freund.name}</h2>
        <Status von={freund} />
      </div>
      {/* Bleibt auch gesperrt erreichbar, damit man den Grund erfährt. */}
      <Symbolknopf name={hindernis ? `${a.anrufen(freund.name)}. ${hindernis}` : a.anrufen(freund.name)} aria-disabled={hindernis ? true : undefined} onClick={() => !hindernis && anrufen(freund)}>
        <Phone />
      </Symbolknopf>
      <Symbolknopf name={f.entfernen(freund.name)} onClick={() => setWeg(true)}>
        <UserMinus />
      </Symbolknopf>
      {weg && (
        <Rueckfrage titel={f.entfernenTitel(freund.name)} ja={f.entfernenJa} gefahr laedt={laedt} bestaetigen={() => void entfernen()} zu={() => setWeg(false)}>
          <p>{f.entfernenText(freund.name)}</p>
        </Rueckfrage>
      )}
    </header>
  );
}

function Eingabe({ freund, verbunden }: { freund: Freund; verbunden: boolean }) {
  const c = useT().gemein.chat;
  const text = useFreunde((s) => s.entwuerfe[freund.uuid] ?? "");
  const [menue, setMenue] = useState<Stelle | null>(null);
  const [bilder, setBilder] = useState(false);
  const [clips, setClips] = useState(false);
  const clipsDa = useClipsDa();
  const clip = useT().clips.chat.quelle;
  const rest = LAENGE - text.length;
  const datei = async () => {
    try {
      vorDemSenden(freund, (await befehle.datei_waehlen({ zweck: "chat" })).map(wareAusDatei));
    } catch (f) {
      fehlerMelden(f);
    }
  };
  return (
    <form
      className="chateingabe"
      onSubmit={(e) => {
        e.preventDefault();
        if (verbunden) senden(freund.uuid, text);
      }}
    >
      <Symbolknopf name={c.anhaengen} aria-haspopup="menu" aria-expanded={menue !== null} disabled={!verbunden} onClick={(e) => setMenue(menue ? null : stelleVon(e.currentTarget))}>
        <ImagePlus />
      </Symbolknopf>
      <div className="eingabe">
        <input id="chat-eingabe" value={text} maxLength={LAENGE} placeholder={c.schreiben(freund.name)} aria-label={c.schreiben(freund.name)} autoComplete="off" onChange={(e) => entwurfSetzen(freund.uuid, e.target.value)} />
        {rest <= 56 && (
          <small aria-label={c.nochUebrig(rest)} data-knapp={rest <= 10 || undefined}>
            {rest}
          </small>
        )}
      </div>
      <Knopf type="submit" className="senden" stufe={text.trim() && verbunden ? "haupt" : "feld"} gross disabled={!text.trim() || !verbunden} symbol={<SendHorizontal aria-hidden />}>
        {c.senden}
      </Knopf>
      {!verbunden && <p role="status">{c.getrennt}</p>}
      {menue && (
        <Menue
          name={c.anhaengen}
          an={menue}
          zu={() => setMenue(null)}
          punkte={[
            { id: "datei", text: c.datei, symbol: <FileImage />, tun: () => void datei() },
            { id: "screenshot", text: c.screenshot, symbol: <Images />, tun: () => setBilder(true) },
            ...(clipsDa ? [{ id: "clip", text: clip, symbol: <Clapperboard />, tun: () => setClips(true) }] : []),
          ]}
        />
      )}
      {clips && (
        <Clipwahl
          zu={() => setClips(false)}
          waehlen={(clip, datei, name) => {
            setClips(false);
            vorDemSenden(freund, [wareAusClip(clip, datei, name)]);
          }}
        />
      )}
      {bilder && (
        <Screenshotwahl
          zu={() => setBilder(false)}
          waehlen={(profil, name) => {
            setBilder(false);
            vorDemSenden(freund, [wareAusScreenshot(profil, name)]);
          }}
        />
      )}
    </form>
  );
}

/** Nimmt Bilder und Clips an, die man auf das Gespräch zieht oder einfügt. */
function Ablegen({ freund, verbunden }: { freund: Freund; verbunden: boolean }) {
  const c = useT().gemein.chat;
  const [da, setDa] = useState<"passt" | "falsch" | null>(null);
  useEreignis("ablage", ({ art, dateien }) => {
    if (document.querySelector("dialog[open]") || (dateien.length > 0 && dateien.every((d) => d.art === "modpack"))) return setDa(null);
    if (art === "darueber") return setDa(!dateien.length || dateien.some((d) => brauchbar(d) || d.art === null) ? "passt" : "falsch");
    setDa(null);
    if (art !== "abgelegt") return;
    const gut = dateien.filter(brauchbar);
    if (gut.length < dateien.length) melden("hinweis", c.ablegenFalsch);
    vorDemSenden(freund, gut.map(wareAusDatei));
  });
  // Strg+V: Text bleibt Text, ein kopiertes Bild kommt in die Vorschau.
  useEffect(() => {
    const einfuegen = (e: ClipboardEvent) => {
      const ziel = e.target as Element | null;
      if (!verbunden || document.querySelector("dialog[open]") || e.clipboardData?.getData("text/plain") || ziel?.closest?.("input:not(#chat-eingabe), textarea")) return;
      e.preventDefault();
      befehle.zwischenablage_bild().then((d) => d && vorDemSenden(freund, [wareAusDatei(d)]), fehlerMelden);
    };
    window.addEventListener("paste", einfuegen);
    return () => window.removeEventListener("paste", einfuegen);
  }, [freund, verbunden]);
  if (!da) return null;
  return (
    <div className="chatablage" data-falsch={da === "falsch" || undefined} role="status">
      {da === "passt" ? <Download aria-hidden /> : <Ban aria-hidden />}
      <b>{da === "passt" ? c.ablegen(freund.name) : c.ablegenFalsch}</b>
    </div>
  );
}

function Verlauf({ freund, ich, verbunden }: { freund: Freund; ich: Id; verbunden: boolean }) {
  const t = useT();
  const c = t.gemein.chat;
  const sprache = useAnsicht((s) => s.sprache);
  const g = useFreunde((s) => s.gespraeche[freund.uuid]);
  const roller = useRef<HTMLDivElement>(null);
  const inhalt = useRef<HTMLUListElement>(null);
  const unten = useRef(true);
  const zuletztOben = useRef(0);
  const [neue, setNeue] = useState(0);
  const [weit, setWeit] = useState(false);
  const liste = g?.liste ?? null;
  const reihen = useMemo(() => zeilen(liste ?? [], ich, t, sprache), [liste, ich, t, sprache]);
  const letzte = liste?.at(-1);
  const wartend = g?.unterwegs.length ?? 0;

  const nachUnten = useCallback(() => {
    const r = roller.current;
    if (r) r.scrollTop = r.scrollHeight;
  }, []);
  const gesehen = useRef<string | undefined>(undefined);
  // Wer gerade Älteres liest, wird nicht weggerissen; Eigenes springt immer nach unten.
  useLayoutEffect(() => {
    const neu = letzte && letzte.id !== gesehen.current && gesehen.current !== undefined;
    if (unten.current || (neu && letzte.von === ich)) nachUnten();
    else if (neu) setNeue((n) => n + 1);
    gesehen.current = letzte?.id ?? gesehen.current;
  }, [letzte, ich, nachUnten]);
  useLayoutEffect(() => {
    if (wartend) nachUnten();
  }, [wartend, nachUnten]);
  // Bilder werden beim Laden höher, das Fenster ändert seine Größe: Unten bleibt unten.
  useEffect(() => {
    const [r, i] = [roller.current, inhalt.current];
    if (!r || !i || typeof ResizeObserver === "undefined") return;
    const beobachter = new ResizeObserver(() => unten.current && nachUnten());
    beobachter.observe(r);
    beobachter.observe(i);
    return () => beobachter.disconnect();
  }, [liste !== null, nachUnten]); // eslint-disable-line react-hooks/exhaustive-deps -- die Liste gibt es erst nach dem Laden

  if (!liste && g?.fehler) {
    return (
      <Zustand
        fehler
        titel={c.fehler}
        text={`${g.fehler.titel} ${g.fehler.text}`}
        knoepfe={
          <Knopf stufe="haupt" onClick={() => void lesen(freund.uuid)}>
            {t.allgemein.nochmal}
          </Knopf>
        }
      />
    );
  }
  if (!liste) return verbunden ? <Zustand laedt titel={c.laedt} /> : <Zustand titel={c.wartet} text={c.wartetText} />;
  if (!liste.length && !wartend) return <Zustand titel={c.leer(freund.name)} text={c.leerText} />;
  return (
    <div className="verlaufkasten">
      <div
        className="chatverlauf"
        ref={roller}
        tabIndex={0}
        role="log"
        aria-label={c.gespraech(freund.name)}
        onScroll={(e) => {
          const r = e.currentTarget;
          // Nur wer selbst hochrollt, verlässt das Ende: Ein Bild, das beim Laden höher wird, meldet sich hier auch.
          if (r.scrollHeight - r.scrollTop - r.clientHeight < NAH) unten.current = true;
          else if (r.scrollTop < zuletztOben.current - 1) unten.current = false;
          zuletztOben.current = r.scrollTop;
          setWeit(!unten.current);
          if (unten.current) setNeue(0);
        }}
      >
        <ul ref={inhalt}>
          {liste.length >= 100 && <li className="chattag">{c.aeltere}</li>}
          {reihen.map((z) =>
            z.art === "tag" ? (
              <li key={z.id} className="chattag">
                {z.tag}
              </li>
            ) : (
              <Nachricht key={z.nachricht.id} n={z.nachricht} eigene={z.eigene} neuerBlock={z.neuerBlock} spieler={freund.uuid} name={freund.name} />
            ),
          )}
          {g?.unterwegs.map((u) => (
            <Wartende key={u.nr} u={u} spieler={freund.uuid} />
          ))}
        </ul>
      </div>
      {weit && (
        <button type="button" className="nachunten" onClick={nachUnten}>
          <ArrowDown aria-hidden />
          {neue > 0 ? c.neue(neue) : c.nachUnten}
        </button>
      )}
    </div>
  );
}

export function Gespraech({ freund, ich, verbunden }: { freund: Freund; ich: Id; verbunden: boolean }) {
  return (
    <section className="gespraech" aria-label={useT().gemein.chat.gespraech(freund.name)}>
      <Kopfzeile freund={freund} verbunden={verbunden} />
      <Verlauf freund={freund} ich={ich} verbunden={verbunden} />
      <Eingabe freund={freund} verbunden={verbunden} />
      <Ablegen freund={freund} verbunden={verbunden} />
    </section>
  );
}
