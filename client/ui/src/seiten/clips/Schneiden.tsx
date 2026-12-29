import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Knopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { gehZu, useFilmstelle } from "../../bausteine/Spieler";
import { Balken, Zustand } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import { streifenVomClip, type Clip, type Clipeinzelheiten } from "../../bruecke/clips";
import type { Id } from "../../bruecke/typen";
import { useBeschaeftigt } from "../../speicher/beschaeftigt";
import { fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { useLaden } from "../profil/arbeit";
import { Kaputt, Laedt } from "../profil/teile";
import { streifenanzahl, streifenHolen, useFilmbilder } from "./filmbilder";
import { anfangAuf, endeAuf, griffTaste, KUERZESTE, uhr, type Schnitt } from "./modell";
import { clipsLaden, useClips } from "./speicher";

export const OHNE = "ohne";

/** Was gerade gewählt ist. `null`: noch nichts geändert */
export interface Wahl {
  schnitt: Schnitt;
  ton: string;
}

/** Bilder des Clips nebeneinander, so viele, wie der Platz ohne Verzerren zeigt */
function Streifen({ clip }: { clip: Clip }) {
  const gemalt = useFilmbilder((x) => x.streifen[clip.id]);
  useEffect(() => (clip.streifen ? undefined : streifenHolen(clip)), [clip]);
  const s = clip.streifen ?? { count: streifenanzahl };
  const bild = clip.streifen ? streifenVomClip(clip.id) : gemalt;
  if (!bild) return <div className="clipstreifen-bilder" aria-hidden />;
  return (
    <div className="clipstreifen-bilder" aria-hidden>
      {Array.from({ length: s.count }, (_, i) => (
        <i key={i} style={{ backgroundImage: `url("${bild}")`, backgroundSize: `${s.count * 100}% 100%`, backgroundPosition: `${s.count > 1 ? (i / (s.count - 1)) * 100 : 0}% 0` }} />
      ))}
    </div>
  );
}

function Pegel({ werte }: { werte: number[] }) {
  if (werte.length < 2) return null;
  const oben = werte.map((w, i) => `${i},${(50 - Math.min(1, w) * 48).toFixed(1)}`);
  const unten = werte.map((w, i) => `${i},${(50 + Math.min(1, w) * 48).toFixed(1)}`).reverse();
  return (
    <svg className="clippegel" viewBox={`0 0 ${werte.length - 1} 100`} preserveAspectRatio="none" aria-hidden>
      <polygon points={[...oben, ...unten].join(" ")} />
    </svg>
  );
}

interface TischProps {
  clip: Clip;
  film: RefObject<HTMLVideoElement | null>;
  wahl: Wahl | null;
  waehlen: (w: Wahl) => void;
  zurueck: () => void;
  schliessenRef: RefObject<() => void>;
}

function Werkbank({ clip, e, film, wahl, waehlen, zurueck, schliessenRef }: TischProps & { e: Clipeinzelheiten }) {
  const t = useT();
  const c = t.clips;
  const s = c.schnitt;
  const { komma } = s;
  const ganz: Wahl = { schnitt: { ab: e.schnittstellen[0] ?? 0, bis: e.sekunden }, ton: e.ton.length ? "0" : OHNE };
  const { schnitt, ton } = wahl ?? ganz;
  const stelle = useFilmstelle(film);
  const [vorgang, setVorgang] = useState<Id | null>(null);
  const bahn = useRef<HTMLDivElement>(null);
  const zieht = useRef<"ab" | "bis" | "stelle" | null>(null);
  const { ab, bis } = schnitt;

  const unveraendert = ab === ganz.schnitt.ab && bis === ganz.schnitt.bis && ton === ganz.ton;
  useBeschaeftigt("schnitt", !unveraendert || vorgang !== null);
  const [abbrechen, abbruchfrage] = useAbbruch(vorgang !== null, () => (vorgang ? void befehle.vorgang_abbrechen({ vorgang }).catch(fehlerMelden) : zurueck()));
  // Esc und das Kreuz gehören dem Dialog außen herum.
  useEffect(() => {
    if (!vorgang) return;
    const alt = schliessenRef.current;
    schliessenRef.current = abbrechen;
    return () => void (schliessenRef.current = alt);
  });

  const springen = (z: number) => gehZu(film.current, z);
  const setzen = (neu: Schnitt, griff: "ab" | "bis") => {
    film.current?.pause();
    waehlen({ schnitt: neu, ton });
    springen(griff === "ab" ? neu.ab : Math.max(neu.ab, neu.bis - 0.05));
  };
  const ziehen = (p: PointerEvent) => {
    const r = bahn.current?.getBoundingClientRect();
    if (!r || !zieht.current) return;
    const wo = Math.min(1, Math.max(0, (p.clientX - r.left) / r.width)) * e.sekunden;
    if (zieht.current === "ab") setzen({ ab: anfangAuf(e.schnittstellen, wo, bis), bis }, "ab");
    else if (zieht.current === "bis") setzen({ ab, bis: endeAuf(wo, ab, e.sekunden) }, "bis");
    else springen(Math.min(bis, Math.max(ab, wo)));
  };
  const sichern = async () => {
    const v = neuerVorgang();
    setVorgang(v);
    film.current?.pause();
    try {
      const neu = await befehle.clip_schneiden({ clip: clip.id, ab, bis, ton: ton === OHNE ? [] : [Number(ton)], vorgang: v });
      await clipsLaden();
      melden("gut", s.fertig(neu.name));
      // Wer das Fenster inzwischen zugemacht hat, bekommt es nicht wieder aufgemacht.
      useClips.setState((x) => (x.offen?.clip === clip.id && x.offen.schneiden ? { offen: { clip: neu.id, schneiden: false } } : x));
    } catch (f) {
      fehlerMelden(f);
      setVorgang(null);
    }
  };
  const griff = (welcher: "ab" | "bis") => {
    const wert = welcher === "ab" ? ab : bis;
    return (
      <div
        className="clipgriff"
        data-art={welcher}
        style={{ left: `${(wert / e.sekunden) * 100}%` }}
        role="slider"
        tabIndex={0}
        aria-label={welcher === "ab" ? s.anfang : s.ende}
        aria-valuemin={welcher === "ab" ? 0 : Math.min(e.sekunden, ab + KUERZESTE)}
        aria-valuemax={welcher === "ab" ? Math.max(0, bis - KUERZESTE) : e.sekunden}
        aria-valuenow={wert}
        aria-valuetext={uhr(wert, komma)}
        onPointerDown={(p) => {
          p.stopPropagation();
          zieht.current = welcher;
          bahn.current?.setPointerCapture(p.pointerId);
          p.currentTarget.focus();
          p.preventDefault();
        }}
        onKeyDown={(k: KeyboardEvent) => {
          if (k.altKey || k.ctrlKey || k.metaKey) return;
          const neu = griffTaste(welcher, k.key, k.shiftKey, schnitt, e.schnittstellen, e.sekunden);
          if (!neu) return;
          k.preventDefault();
          setzen(neu, welcher);
        }}
      />
    );
  };
  const spuren = [
    ...e.ton.map((x, i) => ({ wert: String(i), text: e.ton.length === 1 ? s.mit : (s.spuren[x.name] ?? s.spur(i + 1)) })),
    { wert: OHNE, text: s.ohne },
  ];
  const pegel = e.ton[Number(ton)]?.pegel;
  const prozent = (z: number) => `${(z / e.sekunden) * 100}%`;

  return (
    <>
      <div className="clipteil clipschnitt">
        <div className="clipschnitt-kopf">
          <strong>{uhr(bis - ab, komma)}</strong>
          <span>{s.bleibt(uhr(ab, komma), uhr(bis, komma))}</span>
          <div>
            <Knopf disabled={stelle > bis - KUERZESTE} onClick={() => setzen({ ab: anfangAuf(e.schnittstellen, stelle, bis), bis }, "ab")}>
              {s.anfangHier}
            </Knopf>
            <Knopf disabled={stelle < ab + KUERZESTE} onClick={() => setzen({ ab, bis: endeAuf(stelle, ab, e.sekunden) }, "bis")}>
              {s.endeHier}
            </Knopf>
          </div>
        </div>
        <div
          className="clipbahn"
          ref={bahn}
          onPointerDown={(p) => {
            zieht.current = "stelle";
            film.current?.pause();
            p.currentTarget.setPointerCapture(p.pointerId);
            ziehen(p);
          }}
          onPointerMove={ziehen}
          onPointerUp={() => (zieht.current = null)}
          onPointerCancel={() => (zieht.current = null)}
        >
          <div className="clipstreifen">
            <Streifen clip={clip} />
            {pegel && <Pegel werte={pegel} />}
            <i className="clipweg" style={{ left: 0, width: prozent(ab) }} />
            <i className="clipweg" style={{ left: prozent(bis), right: 0 }} />
            <i className="clipauswahl" style={{ left: prozent(ab), right: `${100 - (bis / e.sekunden) * 100}%` }} />
          </div>
          <i className="clipnadel" style={{ left: prozent(Math.min(e.sekunden, stelle)) }} aria-hidden />
          {griff("ab")}
          {griff("bis")}
        </div>
        <p className="leise">{s.hilfe}</p>
        {e.ton.length > 0 && (
          <div className="clipton">
            <b>{s.ton}</b>
            <Umschalter name={s.ton} wert={ton} liste={spuren} aendern={(neu) => waehlen({ schnitt, ton: neu })} />
          </div>
        )}
      </div>
      <div className="dialog-fuss">
        {vorgang ? (
          <div className="links clipfortschritt" role="status">
            <Balken name={s.sichern} />
          </div>
        ) : (
          <span className="links leise">{s.original}</span>
        )}
        <Knopf onClick={abbrechen}>{t.allgemein.abbrechen}</Knopf>
        <Knopf stufe="haupt" laedt={vorgang !== null} disabled={unveraendert} onClick={() => void sichern()}>
          {s.sichern}
        </Knopf>
        {abbruchfrage}
      </div>
    </>
  );
}

/** Der Tisch unter dem Film. Der Film selbst läuft dabei weiter, wo er war. */
export function Schneiden(p: TischProps) {
  const t = useT().clips.schnitt;
  const e = useLaden(`clip/${p.clip.id}`, () => befehle.clip_einzelheiten({ clip: p.clip.id }));
  if (e.daten?.schnittstellen.length) return <Werkbank {...p} e={e.daten} />;
  return (
    <>
      <div className="clipteil">{e.fehler ? <Kaputt titel={t.geht} fehler={e.fehler} nochmal={e.nochmal} /> : !e.daten ? <Laedt titel={t.laedt} /> : <Zustand titel={t.geht} />}</div>
      <div className="dialog-fuss">
        <Knopf onClick={p.zurueck}>{t.zurueck}</Knopf>
      </div>
    </>
  );
}
