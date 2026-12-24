import { useVirtualizer } from "@tanstack/react-virtual";
import { Camera, Copy, FolderOpen, ImageOff, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle, bildVomScreenshotKlein } from "../../bruecke/befehle";
import type { Profil, Screenshot } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden, useLauf } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT, type Sprache } from "../../sprache";
import { arbeiten, useArbeiten, useLaden } from "./arbeit";
import { Bildschau } from "./Bildschau";
import { bereich } from "./liste";
import { datum, groesse, Haken, Kaputt, Laedt, Werkzeug } from "./teile";

const BREITE = 224;
const LUECKE = 12;
const KOPF = 44;

const tag = (zeit: number, sprache: Sprache) => new Intl.DateTimeFormat(sprache, { day: "numeric", month: "long", year: "numeric" }).format(zeit);

export const kopieren = (p: Profil, name: string, fertig: string) =>
  void befehle
    .screenshot_kopieren({ profil: p.id, name })
    .then(() => melden("gut", fertig))
    .catch(fehlerMelden);

type Reihe = { titel: string; bilder?: undefined } | { titel?: undefined; bilder: Screenshot[] };

/** Je Tag eine Überschrift, darunter Reihen zu `spalten` Bildern */
function reihen(liste: Screenshot[], spalten: number, sprache: Sprache): Reihe[] {
  const raus: Reihe[] = [];
  const tage = new Map<string, Screenshot[]>();
  for (const s of liste) {
    const titel = tag(s.geaendert, sprache);
    const da = tage.get(titel);
    if (da) da.push(s);
    else tage.set(titel, [s]);
  }
  for (const [titel, bilder] of tage) {
    raus.push({ titel });
    for (let i = 0; i < bilder.length; i += spalten) raus.push({ bilder: bilder.slice(i, i + spalten) });
  }
  return raus;
}

export default function Screenshots({ profil }: { profil: Profil }) {
  const t = useT();
  const s = t.profilSeite.screenshots;
  const sprache = useAnsicht((a) => a.sprache);
  const lauf = useLauf(profil.id);
  const { daten, fehler, neu, nochmal } = useLaden(`${profil.id}/${lauf?.id}`, () => befehle.screenshots_liste({ profil: profil.id }));
  const [gewaehlt, setGewaehlt] = useState<ReadonlySet<string>>(new Set());
  const [gross, setGross] = useState<string | null>(null);
  const [weg, setWeg] = useState<string[] | null>(null);
  const [breite, setBreite] = useState(0);
  const roller = useRef<HTMLDivElement>(null);
  const letzter = useRef<string | null>(null);
  const loescht = useArbeiten((a) => `${profil.id}/screenshots` in a);

  const liste = useMemo(() => daten?.toSorted((a, b) => b.geaendert - a.geaendert) ?? [], [daten]);
  const spalten = Math.max(2, Math.floor((breite + LUECKE) / (BREITE + LUECKE)));
  const zeilen = useMemo(() => reihen(liste, spalten, sprache), [liste, spalten, sprache]);
  const hoehe = breite ? ((breite - (spalten - 1) * LUECKE) / spalten) * (9 / 16) + LUECKE : 0;
  const auswahl = liste.filter((b) => gewaehlt.has(b.name)).map((b) => b.name);
  const da = liste.length > 0;

  useEffect(() => {
    const kasten = roller.current;
    if (!kasten) return;
    const beobachter = new ResizeObserver(() => {
      const stil = getComputedStyle(kasten);
      setBreite(kasten.clientWidth - parseFloat(stil.paddingLeft) - parseFloat(stil.paddingRight));
    });
    beobachter.observe(kasten);
    return () => beobachter.disconnect();
  }, [da]);

  // Beim Zurückkommen aus dem Spiel sind meist neue Bilder da.
  useEffect(() => {
    const frisch = () => void neu();
    window.addEventListener("focus", frisch);
    return () => window.removeEventListener("focus", frisch);
  }, [neu]);

  // eslint-disable-next-line react-hooks/incompatible-library -- der Rechner lebt nur in diesem Bauteil
  const rechner = useVirtualizer({
    count: breite ? zeilen.length : 0,
    getScrollElement: () => roller.current,
    estimateSize: (n) => (zeilen[n]?.titel ? KOPF : hoehe),
    overscan: 3,
  });
  useEffect(() => rechner.measure(), [rechner, hoehe, zeilen]);

  if (fehler) return <Kaputt titel={s.fehlerTitel} fehler={fehler} nochmal={nochmal} />;
  if (!daten) return <Laedt titel={s.laedt} />;
  const ordner = () => void befehle.profil_ordner_oeffnen({ profil: profil.id, ordner: "screenshots" }).catch(fehlerMelden);
  if (!da) {
    return (
      <Zustand
        titel={s.leerTitel}
        text={s.leerText}
        knoepfe={
          <Knopf symbol={<RefreshCw aria-hidden />} onClick={() => void neu()}>
            {s.neuLaden}
          </Knopf>
        }
      />
    );
  }

  const waehlen = (name: string, maus: MouseEvent) => {
    const namen = maus.shiftKey
      ? bereich(
          liste.map((b) => b.name),
          letzter.current,
          name,
        )
      : [name];
    letzter.current = name;
    setGewaehlt((alt) => {
      const satz = new Set(alt);
      const an = maus.shiftKey || !alt.has(name);
      for (const n of namen) {
        if (an) satz.add(n);
        else satz.delete(n);
      }
      return satz;
    });
  };
  const taste = (e: KeyboardEvent) => {
    if (e.key === "Escape" && auswahl.length) {
      e.preventDefault();
      setGewaehlt(new Set());
    } else if (e.key === "a" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      setGewaehlt(new Set(liste.map((b) => b.name)));
    } else if (e.key === "Delete" && auswahl.length) setWeg(auswahl);
  };
  const loeschen = async (namen: string[]) => {
    setWeg(null);
    // In der Großansicht geht es mit dem nächsten Bild weiter.
    if (gross && namen.includes(gross)) {
      const stelle = liste.findIndex((b) => b.name === gross);
      setGross((liste[stelle + 1] ?? liste[stelle - 1])?.name ?? null);
    }
    if (await arbeiten([`${profil.id}/screenshots`], () => befehle.screenshots_loeschen({ profil: profil.id, namen }))) {
      melden("gut", s.geloescht(namen.length));
      setGewaehlt(new Set());
    }
    await neu();
  };

  return (
    <div className="pliste" onKeyDown={taste}>
      {auswahl.length > 0 ? (
        <div className="werkzeug pwerkzeug wahlleiste" role="toolbar" aria-label={t.profilSeite.inhalte.auswahl}>
          <Haken
            name={t.profilSeite.inhalte.alleWaehlen}
            an={auswahl.length === liste.length ? true : "teils"}
            aendern={() => setGewaehlt(auswahl.length === liste.length ? new Set() : new Set(liste.map((b) => b.name)))}
          />
          <b role="status">{t.profilSeite.inhalte.gewaehlt(auswahl.length)}</b>
          <div className="wahlleiste-knoepfe">
            {auswahl.length === 1 && (
              <Knopf symbol={<Copy aria-hidden />} onClick={() => kopieren(profil, auswahl[0] ?? "", s.kopiert)}>
                {s.kopieren}
              </Knopf>
            )}
            <Knopf stufe="gefahr" symbol={<Trash2 aria-hidden />} laedt={loescht} onClick={() => setWeg(auswahl)}>
              {t.profile.loeschen}
            </Knopf>
          </div>
          <Symbolknopf name={t.profilSeite.inhalte.auswahlWeg} onClick={() => setGewaehlt(new Set())}>
            <X />
          </Symbolknopf>
        </div>
      ) : (
        <Werkzeug>
          <span className="bilderzahl">
            <Camera aria-hidden />
            {s.anzahl(liste.length)}
            <small>
              {groesse(
                liste.reduce((n, b) => n + b.bytes, 0),
                sprache,
              )}
            </small>
          </span>
          <div className="werkzeug-ende">
            <Symbolknopf name={s.neuLaden} onClick={() => void neu()}>
              <RefreshCw />
            </Symbolknopf>
            <Knopf symbol={<FolderOpen aria-hidden />} onClick={ordner}>
              {t.profile.ordner}
            </Knopf>
          </div>
        </Werkzeug>
      )}
      <div className="bilderliste" ref={roller} data-waehlt={auswahl.length > 0 || undefined}>
        <div style={{ height: rechner.getTotalSize() }}>
          {rechner.getVirtualItems().map((v) => {
            const zeile = zeilen[v.index];
            if (!zeile) return null;
            const lage = { transform: `translateY(${v.start}px)` };
            if (!zeile.bilder) {
              return (
                <h2 key={v.key} style={lage}>
                  {zeile.titel}
                </h2>
              );
            }
            return (
              <div key={v.key} className="bilderreihe" style={{ ...lage, height: hoehe - LUECKE, gridTemplateColumns: `repeat(${spalten}, 1fr)` }}>
                {zeile.bilder.map((b) => (
                  <Kachel key={b.name} profil={profil} bild={b} titel={s.oeffnen(datum(b.geaendert, sprache))} wahl={s.waehlen(datum(b.geaendert, sprache))} gewaehlt={gewaehlt.has(b.name)} waehlen={waehlen} oeffnen={setGross} />
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {gross && <Bildschau profil={profil} liste={liste} name={gross} zeigen={setGross} loeschen={(n) => setWeg([n])} zu={() => setGross(null)} />}
      {weg && (
        <Rueckfrage titel={s.loeschenTitel(weg.length)} ja={t.profile.loeschen} gefahr bestaetigen={() => void loeschen(weg)} zu={() => setWeg(null)}>
          <p>{weg.length === 1 ? s.loeschenEins(weg[0] ?? "") : s.loeschenViele}</p>
        </Rueckfrage>
      )}
    </div>
  );
}

interface KachelProps {
  profil: Profil;
  bild: Screenshot;
  titel: string;
  wahl: string;
  gewaehlt: boolean;
  waehlen: (name: string, maus: MouseEvent) => void;
  oeffnen: (name: string) => void;
}

function Kachel({ profil, bild, titel, wahl, gewaehlt, waehlen, oeffnen }: KachelProps) {
  const [kaputt, setKaputt] = useState(false);
  return (
    <div className="bildkachel" data-gewaehlt={gewaehlt || undefined}>
      <button type="button" aria-label={titel} title={bild.name} onClick={(e) => (e.ctrlKey || e.metaKey || e.shiftKey ? waehlen(bild.name, e) : oeffnen(bild.name))}>
        {kaputt ? <ImageOff aria-hidden /> : <img src={bildVomScreenshotKlein(profil.id, bild.name, 512)} alt="" loading="lazy" draggable={false} onError={() => setKaputt(true)} />}
      </button>
      <Haken name={wahl} an={gewaehlt} aendern={(e) => waehlen(bild.name, e)} />
    </div>
  );
}
