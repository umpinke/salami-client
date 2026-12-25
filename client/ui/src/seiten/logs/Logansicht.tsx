import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, Check, ChevronDown, ChevronUp, Copy, Eraser, FolderOpen, SquareUser, Upload, WrapText } from "lucide-react";
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Suche } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import { setzen, useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { Leser, type Lesestand, type Zeilenquelle } from "./leser";
import { alsText, SICHTBAR, STUFEN, suchmuster, type Stufe, type Zeile } from "./zeilen";

export { quelleVomLauf, quelleVonDatei } from "./quellen";
export type { Zeilenquelle } from "./leser";

interface LogansichtProps {
  quelle: Zeilenquelle;
  /** steht vor den Stufen, zum Beispiel die Dateiauswahl */
  kopf?: ReactNode;
  /** Hochladen ist die Haupthandlung der Seite (Creme) */
  haupt?: boolean;
  /** Text, wenn noch keine Zeile da ist */
  leer?: { titel: string; text?: string };
  /** Nach einem Absturz: bei dieser Zeile beginnen, sonst beim ersten Fehler */
  start?: { text?: string };
}

const HOEHE = 24;

/** Zeigt ein Protokoll und bleibt am Ende, bis man hochscrollt. Füllt die Höhe seines Platzes. */
export function Logansicht({ quelle, kopf, haupt, leer, start }: LogansichtProps) {
  const t = useT().dialogSeiten.logs;
  const [leser] = useState(() => new Leser());
  const stand = useSyncExternalStore(leser.hoeren, leser.lesen);
  const { logUmbruch: umbruch, logThread: mitThread } = useAnsicht();
  const [aus, setAus] = useState<ReadonlySet<Stufe>>(new Set());
  const [suche, setSuche] = useState("");
  const [stelle, setStelle] = useState(0);
  const [folgt, setFolgt] = useState(true);
  const [frage, setFrage] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const kasten = useRef<HTMLDivElement>(null);

  useEffect(() => {
    leser.setzen(quelle);
    return () => leser.halt();
  }, [leser, quelle]);

  // Eine andere Quelle beginnt wieder am Ende und ohne Suche.
  const [bisher, setBisher] = useState(quelle.schluessel);
  if (bisher !== quelle.schluessel) {
    setBisher(quelle.schluessel);
    setFolgt(true);
    setSuche("");
    setStelle(0);
  }

  const gesucht = useDeferredValue(suche.trim());
  const muster = useMemo(() => suchmuster(gesucht), [gesucht]);
  const zeilen = useMemo(() => (aus.size ? stand.zeilen.filter((z) => !aus.has(z.stufe)) : stand.zeilen), [stand, aus]);
  /** Stellen in `zeilen`; `stand` gehört dazu, weil dieselbe Liste wächst. */
  const treffer = useMemo(() => {
    const liste: number[] = [];
    if (muster && stand) zeilen.forEach((z, i) => muster.test(z.text) && liste.push(i));
    return liste;
  }, [muster, zeilen, stand]);
  // Genau einmal, sobald alles gelesen ist. Danach entscheidet der Spieler.
  const [beginn, setBeginn] = useState<number | null>(null);
  const [gesprungen, setGesprungen] = useState(!start);
  if (!gesprungen && stand.da) {
    setGesprungen(true);
    const text = start?.text?.replaceAll("\t", "    ");
    const zeile = (text && stand.zeilen.find((z) => z.text.includes(text))) || stand.zeilen.find((z) => z.stufe === "fehler");
    if (zeile) {
      setBeginn(zeile.nr);
      setFolgt(false);
    }
  }
  const nurFehler = STUFEN.every((s) => aus.has(s) !== (s === "fehler"));
  const aktuell = treffer.length ? Math.min(stelle, treffer.length - 1) : -1;

  const anfang = useMemo(() => {
    const i = beginn === null ? -1 : zeilen.findIndex((z) => z.nr === beginn);
    return i < 0 ? null : i;
  }, [beginn, zeilen]);

  const springen = (schritt: 1 | -1) => {
    if (!treffer.length) return;
    setFolgt(false);
    setStelle((aktuell + schritt + treffer.length) % treffer.length);
  };
  const suchen = (text: string) => {
    setSuche(text);
    setStelle(0);
    if (text.trim()) setFolgt(false);
  };
  const taste = (e: KeyboardEvent) => {
    if (e.key !== "F3" && !(e.key === "Enter" && e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    springen(e.shiftKey ? -1 : 1);
  };
  // Strg+F gilt auf der ganzen Seite, solange kein Dialog offen ist.
  useEffect(() => {
    const ueberall = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "f" || !(e.ctrlKey || e.metaKey) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      kasten.current?.querySelector<HTMLInputElement>("input[type=search]")?.select();
    };
    window.addEventListener("keydown", ueberall);
    return () => window.removeEventListener("keydown", ueberall);
  }, []);

  const schalten = (s: Stufe) =>
    setAus((alt) => {
      const neu = new Set(alt);
      if (!neu.delete(s)) neu.add(s);
      return neu;
    });

  const kopieren = async () => {
    try {
      await befehle.text_kopieren({ text: zeilen.map(alsText).join("\n") });
      melden("gut", t.kopiert(zeilen.length));
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const hochladen = async () => {
    if (!quelle.hochladen) return;
    setLaedt(true);
    try {
      const url = await quelle.hochladen();
      await befehle.text_kopieren({ text: url });
      melden("gut", t.linkKopiert, url, { text: t.linkOeffnen, tun: () => void befehle.link_oeffnen({ url }).catch(fehlerMelden) });
      setFrage(false);
    } catch (f) {
      fehlerMelden(f);
    }
    setLaedt(false);
  };

  const stufen = STUFEN.filter((s) => s !== "trace" || stand.anzahl.trace > 0);
  const lebt = folgt && !stand.fehler;

  return (
    <div className="logansicht" ref={kasten} onKeyDown={taste}>
      <div className="logkopf">
        {kopf}
        <div className="logstufen" role="group" aria-label={t.stufen}>
          {stufen.map((s) => (
            <button key={s} type="button" aria-pressed={!aus.has(s)} data-stufe={s} onClick={() => schalten(s)}>
              <i aria-hidden>{!aus.has(s) && <Check />}</i>
              {t.stufe[s]}
              <span data-null={!stand.anzahl[s] || undefined}>{t.zahl(stand.anzahl[s])}</span>
            </button>
          ))}
          {stand.anzahl.fehler > 0 && (
            <button type="button" aria-pressed={nurFehler} onClick={() => setAus(nurFehler ? new Set() : new Set(STUFEN.filter((s) => s !== "fehler")))}>
              {t.nurFehler}
            </button>
          )}
        </div>
        <div className="logkopf-ende">
          <Symbolknopf name={t.thread} gedrueckt={mitThread} onClick={() => setzen({ logThread: !mitThread })}>
            <SquareUser />
          </Symbolknopf>
          <Symbolknopf name={t.umbruch} gedrueckt={umbruch} onClick={() => setzen({ logUmbruch: !umbruch })}>
            <WrapText />
          </Symbolknopf>
        </div>
      </div>
      <div className="logsuche">
        <Suche name={t.suchen} wert={suche} aendern={suchen} />
        {gesucht && (
          <>
            <span className="logtreffer" role="status">
              {treffer.length ? t.treffer(aktuell + 1, treffer.length) : t.keineTreffer}
            </span>
            <Symbolknopf name={t.voriger} disabled={!treffer.length} onClick={() => springen(-1)}>
              <ChevronUp />
            </Symbolknopf>
            <Symbolknopf name={t.naechster} disabled={!treffer.length} onClick={() => springen(1)}>
              <ChevronDown />
            </Symbolknopf>
          </>
        )}
      </div>

      <div className="logblatt">
        {zeilen.length ? (
          <Zeilenliste
            key={quelle.schluessel}
            zeilen={zeilen}
            stand={stand}
            umbruch={umbruch}
            mitThread={mitThread}
            muster={muster}
            ziel={aktuell >= 0 ? (treffer[aktuell] ?? null) : anfang}
            folgt={folgt}
            setFolgt={setFolgt}
          />
        ) : stand.fehler ? (
          <Zustand fehler titel={stand.fehler.titel} text={stand.fehler.text} knoepfe={<Knopf onClick={() => leser.vonVorn()}>{t.nochmal}</Knopf>} />
        ) : !stand.da ? (
          <Zustand laedt titel={t.laedt} />
        ) : stand.zeilen.length ? (
          <Zustand titel={t.stufenAus} text={t.stufenAusText} knoepfe={<Knopf onClick={() => setAus(new Set())}>{t.alleStufen}</Knopf>} />
        ) : stand.geleert ? (
          <Zustand titel={t.geleert} text={quelle.laeuft ? t.geleertText : undefined} knoepfe={<Knopf onClick={() => leser.vonVorn()}>{t.wiederZeigen}</Knopf>} />
        ) : (
          <Zustand titel={leer?.titel ?? t.leer} text={leer?.text ?? (quelle.laeuft ? t.leerLaeuft : undefined)} />
        )}
        {!folgt && zeilen.length > 0 && (
          <button type="button" className="logende" onClick={() => (setBeginn(null), setFolgt(true))}>
            <ArrowDown aria-hidden />
            {t.ansEnde}
          </button>
        )}
      </div>

      <div className="logfuss">
        {quelle.laeuft && (
          <span className="loglebt" data-an={lebt || undefined}>
            <i className="punkt" />
            {lebt ? t.live : t.pause}
          </span>
        )}
        <span className="logzahl">
          {zeilen.length === stand.zeilen.length ? t.zeilen(zeilen.length) : t.zeilenVon(zeilen.length, stand.zeilen.length)}
          {(stand.weggelassen > 0 || stand.teilweise) && `, ${t.teilweise}`}
          {stand.fehler && zeilen.length > 0 && <em>, {stand.fehler.titel}</em>}
        </span>
        {stand.geleert && zeilen.length > 0 && (
          <button type="button" className="textknopf" onClick={() => leser.vonVorn()}>
            {t.wiederZeigen}
          </button>
        )}
        <div className="logfuss-ende">
          {quelle.ordner && (
            <Symbolknopf name={t.ordner} onClick={quelle.ordner}>
              <FolderOpen />
            </Symbolknopf>
          )}
          <Symbolknopf name={t.leeren} disabled={!stand.zeilen.length} onClick={() => leser.leeren()}>
            <Eraser />
          </Symbolknopf>
          <Knopf symbol={<Copy aria-hidden />} disabled={!zeilen.length} onClick={() => void kopieren()}>
            {t.kopieren}
          </Knopf>
          {quelle.hochladen && (
            <Knopf stufe={haupt ? "haupt" : "feld"} symbol={<Upload aria-hidden />} disabled={!stand.zeilen.length && !stand.geleert} onClick={() => setFrage(true)}>
              {t.hochladen}
            </Knopf>
          )}
        </div>
      </div>

      {frage && (
        <Rueckfrage titel={t.hochladenTitel} ja={t.hochladenJa} laedt={laedt} bestaetigen={() => void hochladen()} zu={() => setFrage(false)}>
          <p>{t.hochladenText}</p>
          <p className="leise">{t.hochladenDatenschutz}</p>
        </Rueckfrage>
      )}
    </div>
  );
}

interface ListeProps {
  zeilen: readonly Zeile[];
  /** neu bei jeder Änderung, auch wenn `zeilen` dieselbe Liste ist */
  stand: Lesestand;
  umbruch: boolean;
  mitThread: boolean;
  muster: RegExp | null;
  /** Zeile des gewählten Treffers */
  ziel: number | null;
  folgt: boolean;
  setFolgt: (folgt: boolean) => void;
}

const Zeilenliste = memo(function Zeilenliste({ zeilen, stand, umbruch, mitThread, muster, ziel, folgt, setFolgt }: ListeProps) {
  const t = useT().dialogSeiten.logs;
  const roller = useRef<HTMLDivElement>(null);
  const liste = useVirtualizer({
    count: zeilen.length,
    getScrollElement: () => roller.current,
    estimateSize: useCallback(() => HOEHE, []),
    overscan: 12,
  });
  useLayoutEffect(() => liste.measure(), [liste, umbruch, mitThread]);

  const gesamt = liste.getTotalSize();
  useLayoutEffect(() => {
    const r = roller.current;
    if (folgt && r) r.scrollTop = r.scrollHeight;
  }, [folgt, gesamt]);
  useLayoutEffect(() => {
    if (!folgt && ziel !== null) liste.scrollToIndex(ziel, { align: "center" });
  }, [liste, ziel, folgt]);

  const oben = useRef(0);
  const gescrollt = () => {
    const r = roller.current;
    if (!r) return;
    const amEnde = r.scrollHeight - r.scrollTop - r.clientHeight < HOEHE;
    if (amEnde && !folgt && ziel === null) setFolgt(true);
    else if (!amEnde && folgt && r.scrollTop < oben.current) setFolgt(false);
    oben.current = r.scrollTop;
  };

  const nummern = String(stand.weggelassen + stand.zeilen.length).length;
  return (
    <div
      ref={roller}
      className="logzeilen"
      role="log"
      aria-live="off"
      aria-label={t.titel}
      tabIndex={0}
      data-umbruch={umbruch || undefined}
      data-thread={mitThread || undefined}
      onScroll={gescrollt}
      style={{ "--nr": `${Math.max(3, nummern)}ch`, "--lang": `${stand.laengste}ch` } as React.CSSProperties}
    >
      <div style={{ height: gesamt }}>
        {liste.getVirtualItems().map((v) => {
          const z = zeilen[v.index];
          if (!z) return null;
          return (
            <div
              key={v.key}
              ref={umbruch ? liste.measureElement : undefined}
              data-index={v.index}
              className="logzeile"
              data-stufe={z.stufe}
              data-folge={z.zeit ? undefined : ""}
              data-ziel={v.index === ziel || undefined}
              style={{ transform: `translateY(${v.start}px)` }}
            >
              <span className="logzeile-nr">{z.nr}</span>
              <span className="logzeile-zeit">{z.zeit}</span>
              {mitThread && (
                <span className="logzeile-thread" title={z.thread}>
                  {z.thread}
                </span>
              )}
              <span className="logzeile-text">
                <Zeilentext text={z.text} muster={muster} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
});

/** Text mit hervorgehobenen Treffern */
function Zeilentext({ text, muster }: { text: string; muster: RegExp | null }) {
  const kurz = text.length > SICHTBAR ? `${text.slice(0, SICHTBAR)} …` : text;
  if (!muster) return kurz;
  const stuecke: ReactNode[] = [];
  let ab = 0;
  for (const m of kurz.matchAll(new RegExp(muster, "gi"))) {
    stuecke.push(kurz.slice(ab, m.index), <mark key={m.index}>{m[0]}</mark>);
    ab = m.index + m[0].length;
  }
  return [...stuecke, kurz.slice(ab)];
}
