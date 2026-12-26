import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { Video } from "../../bausteine/Video";
import { Balken, Zustand } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import { filmVomClip, streifenVomClip, type Clip, type Clipeinzelheiten } from "../../bruecke/clips";
import type { Id } from "../../bruecke/typen";
import { useBeschaeftigt } from "../../speicher/beschaeftigt";
import { fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { useLaden } from "../profil/arbeit";
import { Kaputt, Laedt } from "../profil/teile";
import { anfangAuf, endeAuf, griffTaste, KUERZESTE, uhr, type Schnitt } from "./modell";
import { clipsLaden, useClips } from "./speicher";

const OHNE = "ohne";

/** Bilder des Clips nebeneinander, so viele, wie der Platz ohne Verzerren zeigt */
function Streifen({ clip }: { clip: Clip }) {
  const s = clip.streifen;
  if (!s) return null;
  return (
    <div className="clipstreifen-bilder" aria-hidden>
      {Array.from({ length: s.count }, (_, i) => (
        <i key={i} style={{ backgroundImage: `url("${streifenVomClip(clip.id)}")`, backgroundSize: `${s.count * 100}% 100%`, backgroundPosition: `${s.count > 1 ? (i / (s.count - 1)) * 100 : 0}% 0` }} />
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

function Werkbank({ clip, e, zurueck, schliessenRef }: { clip: Clip; e: Clipeinzelheiten; zurueck: () => void; schliessenRef: RefObject<() => void> }) {
  const t = useT();
  const c = t.clips;
  const s = c.schnitt;
  const { komma } = s;
  const [schnitt, setSchnitt] = useState<Schnitt>({ ab: e.schnittstellen[0] ?? 0, bis: e.sekunden });
  const [ton, setTon] = useState(e.ton.length ? "0" : OHNE);
  const [stelle, setStelle] = useState(schnitt.ab);
  const [spielt, setSpielt] = useState(false);
  const [kaputt, setKaputt] = useState(false);
  const [vorgang, setVorgang] = useState<Id | null>(null);
  const film = useRef<HTMLVideoElement>(null);
  const bahn = useRef<HTMLDivElement>(null);
  const zieht = useRef<"ab" | "bis" | "stelle" | null>(null);
  const nichtLesbar = useCallback(() => setKaputt(true), []);
  const { ab, bis } = schnitt;

  const unveraendert = ab === (e.schnittstellen[0] ?? 0) && bis === e.sekunden && ton === (e.ton.length ? "0" : OHNE);
  useBeschaeftigt("schnitt", !unveraendert || vorgang !== null);
  const [abbrechen, abbruchfrage] = useAbbruch(vorgang !== null, () => (vorgang ? void befehle.vorgang_abbrechen({ vorgang }).catch(fehlerMelden) : zurueck()));
  // Esc und das Kreuz gehören dem Dialog außen herum.
  useEffect(() => {
    if (!vorgang) return;
    const alt = schliessenRef.current;
    schliessenRef.current = abbrechen;
    return () => void (schliessenRef.current = alt);
  });

  const springen = (z: number) => {
    setStelle(z);
    if (film.current) film.current.currentTime = z;
  };
  const setzen = (neu: Schnitt, griff: "ab" | "bis") => {
    film.current?.pause();
    setSchnitt(neu);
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
  const spielen = () => {
    const f = film.current;
    if (!f) return;
    if (!f.paused) return f.pause();
    if (f.currentTime < ab - 0.05 || f.currentTime >= bis - 0.1) f.currentTime = ab;
    void f.play().catch(() => {});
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
      <div className="dialog-inhalt clipschau clipschnitt">
        <div className="clipfilm">
          {kaputt ? (
            <p className="clipohne">{c.kaputt}</p>
          ) : (
            <Video
              url={filmVomClip(clip.id)}
              name={clip.name}
              kaputt={nichtLesbar}
              ref={film}
              controls={false}
              preload="auto"
              muted={ton === OHNE}
              onClick={spielen}
              onPlay={() => setSpielt(true)}
              onPause={() => setSpielt(false)}
              onTimeUpdate={(v) => {
                const z = v.currentTarget.currentTime;
                if (zieht.current || v.currentTarget.paused) return;
                setStelle(Math.min(z, bis));
                if (z >= bis) v.currentTarget.pause();
              }}
            />
          )}
        </div>
        <div className="clipschnitt-kopf">
          <Symbolknopf name={spielt ? s.anhalten : s.abspielen} disabled={kaputt} onClick={spielen} data-fokus>
            {spielt ? <Pause /> : <Play />}
          </Symbolknopf>
          <strong>{uhr(bis - ab, komma)}</strong>
          <span>{s.bleibt(uhr(ab, komma), uhr(bis, komma))}</span>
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
          <i className="clipnadel" style={{ left: prozent(stelle) }} aria-hidden />
          {griff("ab")}
          {griff("bis")}
        </div>
        <p className="leise">{s.hilfe}</p>
        {e.ton.length > 0 && (
          <div className="clipton">
            <b>{s.ton}</b>
            <Umschalter name={s.ton} wert={ton} liste={spuren} aendern={setTon} />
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

export function Schneiden({ clip, zurueck, zu }: { clip: Clip; zurueck: () => void; zu: () => void }) {
  const t = useT().clips.schnitt;
  const e = useLaden(`clip/${clip.id}`, () => befehle.clip_einzelheiten({ clip: clip.id }));
  const schliessen = useRef(zu);
  return (
    <Dialog titel={t.titel(clip.name)} zu={() => schliessen.current()}>
      {e.fehler ? <Kaputt titel={t.geht} fehler={e.fehler} nochmal={e.nochmal} /> : !e.daten ? <Laedt titel={t.laedt} /> : !e.daten.schnittstellen.length ? <Zustand titel={t.geht} /> : <Werkbank clip={clip} e={e.daten} zurueck={zurueck} schliessenRef={schliessen} />}
    </Dialog>
  );
}
