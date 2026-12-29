import { Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { create } from "zustand";
import { useT } from "../sprache";
import { Video } from "./Video";

const TEMPI = [1, 1.5, 2, 0.25, 0.5];
const SPRUNG = 5;
const BILD = 1 / 30;
/** So lange bleibt die Bedienung nach der letzten Bewegung stehen. */
const RUHE = 2200;

/** Gilt für alle Filme, bis der Launcher zugeht. */
const useLaut = create<{ laut: number; stumm: boolean }>(() => ({ laut: 1, stumm: false }));

/** Geht zu einer Stelle. Ohne Film passiert nichts. */
export function gehZu(v: HTMLVideoElement | null, sekunden: number) {
  if (v) v.currentTime = sekunden;
}

function stimmen(v: HTMLVideoElement | null, laut: number, stumm: boolean, tempo: number) {
  if (!v) return;
  v.volume = laut;
  v.muted = stumm;
  v.playbackRate = tempo;
}

/** Stelle des Films in Sekunden; beim Abspielen mit jedem Bild neu */
export function useFilmstelle(film: RefObject<HTMLVideoElement | null>): number {
  const [stelle, setStelle] = useState(0);
  useEffect(() => {
    let v: HTMLVideoElement | null = null;
    let bild = 0;
    const lesen = () => v && setStelle(v.currentTime);
    const weiter = () => {
      lesen();
      bild = v && !v.paused ? requestAnimationFrame(weiter) : 0;
    };
    const los = () => {
      cancelAnimationFrame(bild);
      weiter();
    };
    v = film.current;
    const ereignisse = ["play", "pause", "seeking", "seeked", "timeupdate", "loadedmetadata"];
    for (const e of ereignisse) v?.addEventListener(e, e === "play" ? los : lesen);
    los();
    return () => {
      cancelAnimationFrame(bild);
      for (const e of ereignisse) v?.removeEventListener(e, e === "play" ? los : lesen);
    };
  }, [film]);
  return stelle;
}

const uhr = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

interface SpielerProps {
  url: string;
  name: string;
  kaputt: () => void;
  poster?: string;
  autoPlay?: boolean;
  /** Zugriff auf den Film von außen, etwa zum Schneiden */
  film?: RefObject<HTMLVideoElement | null>;
  /** Nur diesen Teil abspielen. Die eigene Leiste fällt dann weg, die Stelle zeigt der, der den Teil vorgibt. */
  teil?: { ab: number; bis: number } | null;
  stumm?: boolean;
  /** Länge in Sekunden, solange der Film sie noch nicht verrät */
  sekunden?: number | null;
  fokus?: boolean;
}

/** Film mit eigener Bedienung. Tasten: Leertaste, Pfeile, Komma und Punkt für einzelne Bilder, M, F. */
export function Spieler({ url, name, kaputt, poster, autoPlay, film: aussen, teil, stumm: ohneTon, sekunden, fokus }: SpielerProps) {
  const t = useT().clips.spieler;
  const eigen = useRef<HTMLVideoElement>(null);
  const film = aussen ?? eigen;
  const kasten = useRef<HTMLDivElement>(null);
  const bahn = useRef<HTMLDivElement>(null);
  const uhrwerk = useRef(0);
  const liefVorher = useRef(false);
  const [laeuft, setLaeuft] = useState(false);
  const [laenge, setLaenge] = useState(sekunden ?? 0);
  const [zieht, setZieht] = useState(false);
  const [wach, setWach] = useState(true);
  const [gross, setGross] = useState(false);
  const [tempo, setTempo] = useState(1);
  const { laut, stumm } = useLaut();
  const stelle = useFilmstelle(film);

  useEffect(() => {
    stimmen(film.current, laut, stumm || !!ohneTon, tempo);
  }, [film, laut, stumm, ohneTon, tempo, url]);
  useEffect(() => {
    const neu = () => setGross(document.fullscreenElement === kasten.current && kasten.current !== null);
    document.addEventListener("fullscreenchange", neu);
    return () => document.removeEventListener("fullscreenchange", neu);
  }, []);
  // Am Ende des gewählten Teils anhalten
  const bis = teil?.bis;
  useEffect(() => {
    const v = film.current;
    if (v && bis !== undefined && !v.paused && stelle >= bis) v.pause();
  }, [film, bis, stelle]);

  const wecken = useCallback(() => {
    setWach(true);
    clearTimeout(uhrwerk.current);
    uhrwerk.current = window.setTimeout(() => setWach(false), RUHE);
  }, []);
  useEffect(() => () => clearTimeout(uhrwerk.current), []);

  const springen = (z: number) => {
    gehZu(film.current, Math.min(teil?.bis ?? laenge, Math.max(teil?.ab ?? 0, z)));
  };
  const spielen = () => {
    const v = film.current;
    if (!v) return;
    if (!v.paused) return v.pause();
    if (teil && (v.currentTime < teil.ab - 0.05 || v.currentTime >= teil.bis - 0.1)) gehZu(v, teil.ab);
    void v.play().catch(() => {});
  };
  const vollbild = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void kasten.current?.requestFullscreen().catch(() => {});
  };
  const lauter = (neu: number) => useLaut.setState({ laut: Math.min(1, Math.max(0, Math.round(neu * 20) / 20)), stumm: neu <= 0 });

  const taste = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const ziel = e.target as HTMLElement;
    const regler = ziel instanceof HTMLInputElement;
    const tun: Record<string, () => void> = {
      ArrowLeft: () => springen(stelle - SPRUNG),
      ArrowRight: () => springen(stelle + SPRUNG),
      ArrowUp: () => lauter(laut + 0.05),
      ArrowDown: () => lauter(laut - 0.05),
      Home: () => springen(0),
      End: () => springen(Infinity),
      ",": () => (film.current?.pause(), springen(stelle - BILD)),
      ".": () => (film.current?.pause(), springen(stelle + BILD)),
      m: () => useLaut.setState({ stumm: !stumm }),
      f: () => document.fullscreenEnabled && vollbild(),
      " ": spielen,
      k: spielen,
    };
    const was = tun[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!was || (regler && e.key.length > 1) || (e.key === " " && ziel.closest("button"))) return;
    e.preventDefault();
    wecken();
    was();
  };
  const ziehen = (p: PointerEvent) => {
    const r = bahn.current?.getBoundingClientRect();
    if (r?.width) springen(((p.clientX - r.left) / r.width) * laenge);
  };
  const loslassen = () => {
    if (!zieht) return;
    setZieht(false);
    if (liefVorher.current) void film.current?.play().catch(() => {});
  };
  const anteil = laenge ? Math.min(1, stelle / laenge) * 100 : 0;
  const leise = stumm || !!ohneTon || laut === 0;
  const tempoText = `${String(tempo).replace(".", t.komma)}×`;

  return (
    <div
      ref={kasten}
      className="spieler"
      data-ruht={(laeuft && !wach && !zieht) || undefined}
      data-gross={gross || undefined}
      role="group"
      aria-label={name}
      tabIndex={0}
      data-fokus={fokus || undefined}
      onKeyDown={taste}
      onPointerMove={wecken}
      onPointerLeave={() => setWach(false)}
      onFocus={wecken}
    >
      <Video
        ref={film}
        url={url}
        name={name}
        kaputt={kaputt}
        poster={poster}
        autoPlay={autoPlay}
        controls={false}
        preload="auto"
        playsInline
        onClick={spielen}
        onDoubleClick={() => document.fullscreenEnabled && vollbild()}
        onPlay={() => {
          setLaeuft(true);
          wecken();
        }}
        onPause={() => setLaeuft(false)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration)) setLaenge(v.duration);
          stimmen(v, laut, stumm || !!ohneTon, tempo);
        }}
      />
      {!laeuft && !zieht && (
        <button type="button" className="spieler-mitte" tabIndex={-1} aria-hidden onClick={spielen}>
          <Play />
        </button>
      )}
      <div className="spieler-leiste">
        {!teil && (
          <div
            ref={bahn}
            className="spieler-bahn"
            role="slider"
            tabIndex={0}
            aria-label={t.stelle}
            aria-valuemin={0}
            aria-valuemax={Math.round(laenge)}
            aria-valuenow={Math.round(stelle)}
            aria-valuetext={t.von(uhr(stelle), uhr(laenge))}
            onPointerDown={(p) => {
              if (p.button) return;
              liefVorher.current = !film.current?.paused;
              film.current?.pause();
              setZieht(true);
              p.currentTarget.setPointerCapture(p.pointerId);
              ziehen(p);
            }}
            onPointerMove={(p) => zieht && ziehen(p)}
            onPointerUp={loslassen}
            onPointerCancel={loslassen}
          >
            <i style={{ width: `${anteil}%` }} />
            <b style={{ left: `${anteil}%` }} />
          </div>
        )}
        <div className="spieler-knoepfe">
          <button type="button" aria-label={laeuft ? t.anhalten : t.abspielen} data-hinweis={laeuft ? t.anhalten : t.abspielen} onClick={spielen}>
            {laeuft ? <Pause data-voll /> : <Play data-voll />}
          </button>
          <button type="button" aria-label={t.zurueck} data-hinweis={t.zurueck} onClick={() => springen(stelle - SPRUNG)}>
            <RotateCcw />
          </button>
          <button type="button" aria-label={t.vor} data-hinweis={t.vor} onClick={() => springen(stelle + SPRUNG)}>
            <RotateCw />
          </button>
          <time>
            {uhr(stelle)} <span>/ {uhr(laenge)}</span>
          </time>
          <button type="button" className="spieler-ton" aria-label={leise ? t.tonAn : t.tonAus} data-hinweis={leise ? t.tonAn : t.tonAus} disabled={ohneTon} onClick={() => useLaut.setState(laut === 0 ? { laut: 1, stumm: false } : { stumm: !stumm })}>
            {leise ? <VolumeX /> : <Volume2 />}
          </button>
          <input type="range" min={0} max={1} step={0.05} value={leise ? 0 : laut} disabled={ohneTon} aria-label={t.lautstaerke} style={{ "--voll": `${(leise ? 0 : laut) * 100}%` } as React.CSSProperties} onChange={(e) => lauter(Number(e.target.value))} />
          <button type="button" className="spieler-tempo" aria-label={t.tempo(tempoText)} data-hinweis={t.tempo(tempoText)} onClick={() => setTempo(TEMPI[(TEMPI.indexOf(tempo) + 1) % TEMPI.length] ?? 1)}>
            {tempoText}
          </button>
          {document.fullscreenEnabled && (
            <button type="button" aria-label={gross ? t.klein : t.gross} data-hinweis={gross ? t.klein : t.gross} onClick={vollbild}>
              {gross ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
