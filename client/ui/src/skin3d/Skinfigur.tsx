import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Arme } from "../bruecke/typen";
import { Figur } from "./figur";
import { bildLaden, flachesBild, leinwand, skinLaden } from "./textur";

interface SkinfigurProps {
  name: string;
  /** Bildadresse des Skins */
  bild: string;
  arme: Arme;
  cape?: string | null;
  /** von hinten zeigen; dreht sich beim Wechsel sanft herum */
  hinten?: boolean;
  className?: string;
}

const VORN = -0.42;
const HINTEN = Math.PI - 0.5;
const ruhig = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Drehung der Figur; zeichnet nur, solange sich etwas ändert. */
export class Dreher {
  quer = VORN;
  hoch = 0.06;
  private schwung = 0;
  private rollt = false;
  private ziel: number | null = null;
  private bild = 0;
  private zuletzt = 0;

  constructor(private figur: Pick<Figur, "drehen" | "zeichnen">) {}

  anstossen = () => {
    if (!this.bild) this.bild = requestAnimationFrame(this.schritt);
  };

  ziehen(dx: number, dy: number) {
    this.ziel = null;
    this.quer += dx * 0.011;
    this.hoch = Math.max(-0.6, Math.min(0.6, this.hoch + dy * 0.006));
    this.schwung = ruhig() ? 0 : dx * 0.011;
    this.anstossen();
  }

  /** Wer vor dem Loslassen kurz stillhält, bekommt keinen Schwung. */
  loslassen(seitZug: number) {
    if (seitZug > 80) this.schwung = 0;
    this.rollt = true;
    this.anstossen();
  }

  halten() {
    this.rollt = false;
    this.ziel = null;
  }

  hin(quer: number) {
    this.schwung = 0;
    // kürzester Weg herum
    const voll = 2 * Math.PI;
    this.ziel = this.quer + ((((quer - this.quer + Math.PI) % voll) + voll) % voll) - Math.PI;
    if (ruhig()) this.quer = this.ziel;
    this.anstossen();
  }

  halt() {
    cancelAnimationFrame(this.bild);
    this.bild = 0;
  }

  private schritt = (jetzt: number) => {
    this.bild = 0;
    const takt = Math.min(3, (jetzt - this.zuletzt) / 16.7);
    this.zuletzt = jetzt;
    let weiter = false;
    if (this.ziel !== null) {
      this.quer += (this.ziel - this.quer) * (1 - 0.84 ** takt);
      if (Math.abs(this.ziel - this.quer) < 0.004) [this.quer, this.ziel] = [this.ziel, null];
      else weiter = true;
    } else if (this.rollt && Math.abs(this.schwung) > 0.0015) {
      this.quer += this.schwung * takt;
      this.schwung *= 0.92 ** takt;
      weiter = true;
    }
    this.figur.drehen(this.quer, this.hoch);
    this.figur.zeichnen();
    if (weiter) this.anstossen();
  };
}

/** 3D-Figur zum Drehen mit Maus, Finger oder Pfeiltasten. Ohne 3D steht dort die Vorderansicht. */
export function Skinfigur({ name, bild, arme, cape = null, hinten = false, className = "" }: SkinfigurProps) {
  const kasten = useRef<HTMLDivElement>(null);
  const zug = useRef<{ x: number; y: number; zeit: number } | null>(null);
  const [buehne, setBuehne] = useState<{ figur: Figur; dreher: Dreher } | null>(null);
  const [flach, setFlach] = useState<string | null>(null);
  const [ohne3d, setOhne3d] = useState(false);
  const [zieht, setZieht] = useState(false);

  useEffect(() => {
    const k = kasten.current;
    if (!k) return;
    let figur: Figur;
    try {
      figur = new Figur();
    } catch {
      // Erst nach dem Effekt melden, sonst rendert React verschachtelt.
      const spaeter = setTimeout(() => setOhne3d(true));
      return () => clearTimeout(spaeter);
    }
    const dreher = new Dreher(figur);
    k.prepend(figur.flaeche);
    const messen = new ResizeObserver(() => {
      if (!k.clientWidth || !k.clientHeight) return;
      figur.groesse(k.clientWidth, k.clientHeight, Math.min(2, window.devicePixelRatio || 1));
      dreher.anstossen();
    });
    messen.observe(k);
    const verloren = (e: Event) => {
      e.preventDefault();
      dreher.halt();
      setOhne3d(true);
    };
    const wieder = () => {
      setOhne3d(false);
      dreher.anstossen();
    };
    figur.flaeche.addEventListener("webglcontextlost", verloren);
    figur.flaeche.addEventListener("webglcontextrestored", wieder);
    const bereit = setTimeout(() => setBuehne({ figur, dreher }));
    return () => {
      clearTimeout(bereit);
      messen.disconnect();
      dreher.halt();
      figur.flaeche.removeEventListener("webglcontextlost", verloren);
      figur.flaeche.removeEventListener("webglcontextrestored", wieder);
      figur.weg();
      setBuehne(null);
    };
  }, []);

  useEffect(() => {
    let da = true;
    skinLaden(bild)
      .then((skin) => {
        if (!da) return;
        if (ohne3d) setFlach(flachesBild(skin, arme, 12));
        else if (buehne) {
          buehne.figur.anziehen(skin, arme);
          buehne.dreher.anstossen();
        }
      })
      .catch(() => {});
    return () => {
      da = false;
    };
  }, [buehne, bild, arme, ohne3d]);

  useEffect(() => {
    if (!buehne) return;
    let da = true;
    const umhaengen = async () => {
      let l = null;
      if (cape) {
        const b = await bildLaden(cape);
        const [flaeche, c] = leinwand(b.width, b.width / 2);
        c.drawImage(b, 0, 0);
        l = flaeche;
      }
      if (!da) return;
      buehne.figur.umhaengen(l);
      buehne.dreher.anstossen();
    };
    umhaengen().catch(() => {});
    return () => {
      da = false;
    };
  }, [buehne, cape]);

  useEffect(() => buehne?.dreher.hin(hinten ? HINTEN : VORN), [buehne, hinten]);

  const taste = (e: KeyboardEvent) => {
    const [x, y] = ({ ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] } as Record<string, [number, number]>)[e.key] ?? [0, 0];
    if ((!x && !y) || !buehne || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    buehne.dreher.ziehen(x, y);
    buehne.dreher.loslassen(1000);
  };
  const bewegt = (e: PointerEvent) => {
    const z = zug.current;
    if (!z || !buehne) return;
    buehne.dreher.ziehen(e.clientX - z.x, e.clientY - z.y);
    zug.current = { x: e.clientX, y: e.clientY, zeit: e.timeStamp };
  };
  const los = (e: PointerEvent) => {
    if (zug.current) buehne?.dreher.loslassen(e.timeStamp - zug.current.zeit);
    zug.current = null;
    setZieht(false);
  };

  return (
    <div
      ref={kasten}
      className={`skinfigur ${className}`}
      role="img"
      aria-label={name}
      tabIndex={ohne3d ? undefined : 0}
      data-flach={ohne3d || undefined}
      data-zieht={zieht || undefined}
      onKeyDown={taste}
      onPointerDown={(e) => {
        if (e.button !== 0 || !buehne || ohne3d) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        zug.current = { x: e.clientX, y: e.clientY, zeit: e.timeStamp };
        buehne.dreher.halten();
        setZieht(true);
      }}
      onPointerMove={bewegt}
      onPointerUp={los}
      onPointerCancel={los}
    >
      {ohne3d && flach && <img src={flach} alt="" draggable={false} />}
    </div>
  );
}
