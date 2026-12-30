import { Ban, Check, ImageOff, Lock } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useT } from "../../sprache";
import type { Capewahl } from "./capeliste";
import { kartenbild, vorhanden, type Aussehen3d, type Motiv } from "./drei/bilder";
import { capefront } from "./drei/capefront";
import { mitlaufen } from "./drei/ruhe";
import { bogenLaden } from "./drei/umhaenge";

export interface Karte {
  id: string;
  name: string;
  notiz?: ReactNode;
  bild: ReactNode;
  /** noch nicht verdient */
  gesperrt?: boolean;
  /** wird getragen */
  an?: boolean;
  /** kleines Schild oben links */
  etikett?: string;
  /** Farben eines Bundles: Hintergrund und Akzent */
  farben?: [string, string];
  /** unter dem Namen, außerhalb des Knopfs */
  extra?: ReactNode;
}

interface RasterProps {
  name: string;
  karten: Karte[];
  gewaehlt?: string | null;
  waehlen: (id: string) => void;
  art?: "capes" | "etappen";
}

/** Karten nebeneinander. Mit Tab kommt man einmal hinein, mit den Pfeiltasten von Karte zu Karte. */
export function Raster({ name, karten, gewaehlt = null, waehlen, art }: RasterProps) {
  const kasten = useRef<HTMLUListElement>(null);
  const [zuletzt, setZuletzt] = useState<string | null>(null);
  const da = (id: string | null) => id !== null && karten.some((k) => k.id === id);
  const eingang = da(zuletzt) ? zuletzt : da(gewaehlt) ? gewaehlt : karten[0]?.id;

  const taste = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target as Element).matches(".ware-knopf")) return;
    const knoepfe = [...(kasten.current?.querySelectorAll<HTMLElement>(".ware-knopf") ?? [])];
    const hier = knoepfe.indexOf(e.target as HTMLElement);
    const oben = (k: HTMLElement) => k.getBoundingClientRect().top;
    const spalten = Math.max(1, knoepfe.filter((k) => Math.abs(oben(k) - oben(knoepfe[0] as HTMLElement)) < 4).length);
    const ziel = { ArrowRight: hier + 1, ArrowLeft: hier - 1, ArrowDown: hier + spalten, ArrowUp: hier - spalten, Home: 0, End: knoepfe.length - 1 }[e.key];
    if (ziel === undefined) return;
    e.preventDefault();
    knoepfe[ziel]?.focus();
  };

  return (
    <ul ref={kasten} className="waren" aria-label={name} data-art={art} onKeyDown={taste}>
      {karten.map((k) => (
        <Ware key={k.id} karte={k} gewaehlt={k.id === gewaehlt} eingang={k.id === eingang} waehlen={waehlen} fokus={setZuletzt} />
      ))}
    </ul>
  );
}

interface WareProps {
  karte: Karte;
  gewaehlt: boolean;
  eingang: boolean;
  waehlen: (id: string) => void;
  fokus: (id: string) => void;
}

function Ware({ karte: k, gewaehlt, eingang, waehlen, fokus }: WareProps) {
  const t = useT().shopSeite;
  const stil = k.farben && ({ "--bundle": k.farben[0], "--bundle-akzent": k.farben[1] } as CSSProperties);
  return (
    <li className="ware" data-gewaehlt={gewaehlt || undefined} data-an={k.an || undefined} data-gesperrt={k.gesperrt || undefined} style={stil}>
      <button type="button" className="ware-knopf" data-id={k.id} aria-pressed={gewaehlt} tabIndex={eingang ? 0 : -1} onClick={() => waehlen(k.id)} onFocus={() => fokus(k.id)}>
        <span className="ware-bild">{k.bild}</span>
        <span className="ware-name">{k.name}</span>
        {k.notiz && <span className="ware-notiz">{k.notiz}</span>}
        {(k.an || k.gesperrt) && <span className="nur-vorlesen">, {k.an ? t.getragen : t.gesperrt}</span>}
      </button>
      {k.etikett && (
        <span className="ware-etikett" aria-hidden>
          {k.etikett}
        </span>
      )}
      {k.an ? (
        <span className="ware-marke" data-art="an" aria-hidden>
          <Check />
        </span>
      ) : (
        k.gesperrt && (
          <span className="ware-marke" aria-hidden>
            <Lock />
          </span>
        )
      )}
      {k.extra && <div className="ware-extra">{k.extra}</div>}
    </li>
  );
}

// ---------------------------------------------------------------- Bilder

/** Ein Stück vorher zählt schon, damit beim Scrollen kaum etwas nachkommt. */
function useSichtbar(an: RefObject<Element | null>): boolean {
  const [sichtbar, setSichtbar] = useState(false);
  useEffect(() => {
    const e = an.current;
    if (!e) return;
    const o = new IntersectionObserver(([x]) => setSichtbar(!!x?.isIntersecting), { rootMargin: "120px" });
    o.observe(e);
    return () => o.disconnect();
  }, [an]);
  return sichtbar;
}

/** Standbild der Figur mit dem Teil; gerechnet wird es erst, wenn die Karte zu sehen ist. `aussehen: null`: noch unbekannt */
export function Motivbild({ motiv, aussehen }: { motiv: Motiv; aussehen: Aussehen3d | null }) {
  const hier = useRef<HTMLSpanElement>(null);
  const sichtbar = useSichtbar(hier);
  const fuer = aussehen && `${motiv.kennung}|${aussehen.arme}|${aussehen.bild.length}|${aussehen.bild.slice(-40)}`;
  const [fertig, setFertig] = useState<{ fuer: string | null; bild: string | null } | null>(null);
  const bild = fertig?.fuer === fuer ? fertig.bild : aussehen && vorhanden(motiv, aussehen);
  const fehlt = fertig?.fuer === fuer && !fertig.bild;
  const offen = sichtbar && !bild && !fehlt;
  useEffect(() => {
    if (!offen || !aussehen) return;
    return kartenbild(motiv, aussehen, (b) => setFertig({ fuer, bild: b }));
    // `motiv` entsteht bei jedem Zeichnen neu; `fuer` sagt, ob es dasselbe ist.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen, fuer]);
  return (
    <span ref={hier} className="motiv" data-bereit={!!bild || fehlt || undefined}>
      {bild ? <img src={bild} alt="" draggable={false} /> : fehlt ? <ImageOff aria-hidden /> : null}
    </span>
  );
}

export function Capebild({ cape }: { cape: Capewahl }) {
  const hier = useRef<HTMLSpanElement>(null);
  const sichtbar = useSichtbar(hier);
  const adresse = cape.umhang?.bild;
  const [front, setFront] = useState<{ adresse: string; bild: string | null; grob: boolean } | null>(null);
  const passt = front?.adresse === adresse ? front : null;
  const geladen = !!passt?.bild;
  useEffect(() => {
    if (!sichtbar || !adresse || geladen) return;
    let da = true;
    capefront(adresse).then(
      (f) => da && setFront({ adresse, ...f }),
      () => da && setFront({ adresse, bild: null, grob: false }),
    );
    return () => {
      da = false;
    };
  }, [sichtbar, adresse, geladen]);

  if (!adresse) return <span className="capebild" data-bereit>{cape.id === "" ? <Ban aria-hidden /> : <ImageOff aria-hidden />}</span>;
  return (
    <span ref={hier} className="capebild" data-bereit={!!passt || undefined}>
      {passt?.bild ? <img src={passt.bild} alt="" draggable={false} data-grob={passt.grob || undefined} /> : passt ? <ImageOff aria-hidden /> : null}
      {cape.mitgeliefert && sichtbar && passt?.bild && <Bewegt bogen={cape.mitgeliefert.front} />}
    </span>
  );
}

/** Läuft über dem Standbild, solange die Karte zu sehen ist und sich etwas bewegen darf. */
function Bewegt({ bogen }: { bogen: NonNullable<Capewahl["mitgeliefert"]>["front"] }) {
  const flaeche = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let ab: (() => void) | undefined;
    let da = true;
    void bogenLaden(bogen)
      .then((b) => {
        const c = flaeche.current?.getContext("2d");
        if (!da || !c) return;
        let zuletzt = -1;
        ab = mitlaufen((s) => {
          const nr = Math.floor((s * 1000) / b.ms) % b.bilder;
          if (nr !== zuletzt) b.malen(c, nr, c.canvas.width, c.canvas.height);
          zuletzt = nr;
        });
      })
      .catch(() => {});
    return () => {
      da = false;
      ab?.();
    };
  }, [bogen]);
  return <canvas ref={flaeche} width={160} height={256} aria-hidden />;
}
