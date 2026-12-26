import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "../../../sprache";
import { FLAECHEN, flaecheAn } from "./flaechen";
import type { Blatt, Farbe } from "./malen";

export type Werkzeug = "stift" | "radierer" | "fuellen" | "pipette";
export type Ausschnitt = "umhang" | "elytra" | "alles";

/** Gezeigter Teil des Rasters 64 × 32 */
const FELD: Record<Ausschnitt, readonly [x: number, y: number, b: number, h: number]> = { umhang: [0, 0, 22, 17], elytra: [22, 0, 24, 22], alles: [0, 0, 46, 22] };

/** Über der Malfläche stehen die Namen der Flächen. */
const RAND = 26;

interface MalflaecheProps {
  blatt: Blatt;
  stand: number;
  werkzeug: Werkzeug;
  farbe: Farbe;
  dicke: number;
  spiegeln: boolean;
  flaechen: boolean;
  ausschnitt: Ausschnitt;
  nehmen: (f: Farbe) => void;
}

interface Punkt {
  x: number;
  y: number;
}

/** Nicht gezeichnete Stellen sind schraffiert, leere kariert. */
export function Malflaeche({ blatt, stand, werkzeug, farbe, dicke, spiegeln, flaechen, ausschnitt, nehmen }: MalflaecheProps) {
  const t = useT().shopSeite.editor;
  const rahmen = useRef<HTMLDivElement>(null);
  const flaeche = useRef<HTMLCanvasElement>(null);
  const puffer = useRef<HTMLCanvasElement | null>(null);
  const strich = useRef<Punkt | null>(null);
  const [masse, setMasse] = useState({ b: 0, h: 0 });
  /** Punkt unter der Maus oder, beim Malen mit Tasten, der Schreibpunkt */
  const [zeiger, setZeiger] = useState<(Punkt & { tasten: boolean }) | null>(null);
  const [fx, fy, fb, fh] = FELD[ausschnitt];
  const m = blatt.mass;
  // ganze Bildschirmpunkte je Bildpunkt, sonst sind die Kästchen ungleich groß; sehr feine Bilder werden verkleinert
  const roh = Math.min(masse.b / (fb * m), masse.h / (fh * m));
  const gross = roh >= 1 ? Math.floor(roh) : roh;
  const [breite, hoehe] = [Math.round(fb * m * gross), Math.round(fh * m * gross)];

  useEffect(() => {
    const r = rahmen.current;
    if (!r) return;
    const o = new ResizeObserver(() => setMasse({ b: r.clientWidth, h: r.clientHeight - RAND }));
    o.observe(r);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    const l = flaeche.current;
    if (!l || !breite) return;
    const bild = requestAnimationFrame(() => {
      const dichte = Math.min(2, window.devicePixelRatio || 1);
      if (l.width !== breite * dichte || l.height !== hoehe * dichte) [l.width, l.height] = [breite * dichte, hoehe * dichte];
      const c = l.getContext("2d");
      if (!c) return;
      puffer.current ??= document.createElement("canvas");
      const p = puffer.current;
      if (p.width !== blatt.bild.breite) [p.width, p.height] = [blatt.bild.breite, blatt.bild.hoehe];
      p.getContext("2d")?.putImageData(new ImageData(blatt.bild.punkte, blatt.bild.breite, blatt.bild.hoehe), 0, 0);

      const e = m * gross;
      c.setTransform(dichte, 0, 0, dichte, 0, 0);
      c.clearRect(0, 0, breite, hoehe);
      // Untergrund: Karos, vier je Einheit
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fb; x++) {
          if (!flaecheAn(fx + x, fy + y)) continue;
          c.fillStyle = "#6f6764";
          c.fillRect(x * e, y * e, e, e);
          c.fillStyle = "#7f7773";
          c.fillRect(x * e, y * e, e / 2, e / 2);
          c.fillRect((x + 0.5) * e, (y + 0.5) * e, e / 2, e / 2);
        }
      }
      c.imageSmoothingEnabled = gross < 1;
      c.drawImage(p, fx * m, fy * m, fb * m, fh * m, 0, 0, breite, hoehe);

      // Was nie zu sehen ist, liegt unter Schraffur.
      const sperre = new Path2D();
      const hell = new Path2D();
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fb; x++) {
          const hier = flaecheAn(fx + x, fy + y);
          if (!hier) sperre.rect(x * e, y * e, e, e);
          // Rand zwischen zwei Flächen
          if (x && flaecheAn(fx + x - 1, fy + y) !== hier) hell.rect(x * e - 0.5, y * e, 1, e);
          if (y && flaecheAn(fx + x, fy + y - 1) !== hier) hell.rect(x * e, y * e - 0.5, e, 1);
        }
      }
      c.save();
      c.clip(sperre);
      c.fillStyle = "#241f1e";
      c.fillRect(0, 0, breite, hoehe);
      c.strokeStyle = "#352e2c";
      c.lineWidth = 2;
      c.beginPath();
      for (let x = -hoehe; x < breite; x += 10) {
        c.moveTo(x, hoehe);
        c.lineTo(x + hoehe, 0);
      }
      c.stroke();
      c.restore();

      if (gross >= 7) {
        c.strokeStyle = "rgba(0, 0, 0, 0.16)";
        c.lineWidth = 1;
        c.beginPath();
        for (let x = 1; x < fb * m; x++) {
          c.moveTo(x * gross + 0.5, 0);
          c.lineTo(x * gross + 0.5, hoehe);
        }
        for (let y = 1; y < fh * m; y++) {
          c.moveTo(0, y * gross + 0.5);
          c.lineTo(breite, y * gross + 0.5);
        }
        c.stroke();
      }
      c.fillStyle = "rgba(255, 246, 234, 0.7)";
      c.fill(hell);
      if (flaechen) {
        // Nur Ränder: Eine getönte Fläche sähe aus wie Farbe auf dem Cape.
        for (let y = 0; y < fh; y++) {
          for (let x = 0; x < fb; x++) {
            const hier = flaecheAn(fx + x, fy + y);
            if (!hier) continue;
            c.fillStyle = hier.farbe;
            const anders = (dx: number, dy: number) => flaecheAn(fx + x + dx, fy + y + dy) !== hier;
            if (anders(0, -1)) c.fillRect(x * e, y * e, e, 3);
            if (anders(0, 1)) c.fillRect(x * e, (y + 1) * e - 3, e, 3);
            if (anders(-1, 0)) c.fillRect(x * e, y * e, 3, e);
            if (anders(1, 0)) c.fillRect((x + 1) * e - 3, y * e, 3, e);
          }
        }
      }

      if (!zeiger) return;
      const groesse = werkzeug === "stift" || werkzeug === "radierer" ? dicke : 1;
      const ab = Math.floor((groesse - 1) / 2);
      const kasten = (x: number, y: number) => {
        const [kx, ky, kb] = [(x - ab - fx * m) * gross, (y - ab - fy * m) * gross, groesse * gross];
        c.lineWidth = 3;
        c.strokeStyle = "rgba(0, 0, 0, 0.75)";
        c.strokeRect(kx, ky, kb, kb);
        c.lineWidth = 1.5;
        c.strokeStyle = "#fff";
        c.strokeRect(kx, ky, kb, kb);
      };
      const drueben = spiegeln && werkzeug !== "pipette" ? blatt.gegenueber(zeiger.x, zeiger.y) : null;
      // Beim geraden Pinsel liegt die Mitte einen halben Punkt daneben.
      if (drueben !== null) kasten(drueben - (groesse % 2 ? 0 : 1), zeiger.y);
      kasten(zeiger.x, zeiger.y);
    });
    return () => cancelAnimationFrame(bild);
  }, [blatt, stand, breite, hoehe, gross, m, fx, fy, fb, fh, flaechen, zeiger, dicke, spiegeln, werkzeug]);

  const benutzen = (p: Punkt, davor: Punkt | null) => {
    if (werkzeug === "pipette") {
      if (blatt.flaeche(p.x, p.y)) nehmen(blatt.farbeAn(p.x, p.y));
    } else if (werkzeug === "fuellen") blatt.fuellen(p.x, p.y, farbe, spiegeln);
    else if (davor) blatt.linie(davor.x, davor.y, p.x, p.y, farbe, dicke, spiegeln);
    else blatt.tupfen(p.x, p.y, farbe, dicke, spiegeln);
  };
  const stelle = (e: { clientX: number; clientY: number }): Punkt => {
    const r = flaeche.current?.getBoundingClientRect();
    return { x: Math.floor((e.clientX - (r?.left ?? 0)) / gross) + fx * m, y: Math.floor((e.clientY - (r?.top ?? 0)) / gross) + fy * m };
  };
  const los = () => {
    if (strich.current) blatt.beenden();
    strich.current = null;
  };

  const taste = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const weit = e.shiftKey ? 4 : 1;
    const hier = zeiger ?? { x: Math.floor((fx + fb / 2) * m), y: Math.floor((fy + fh / 2) * m) };
    const zug = ({ ArrowLeft: [-weit, 0], ArrowRight: [weit, 0], ArrowUp: [0, -weit], ArrowDown: [0, weit] } as Record<string, [number, number]>)[e.key];
    if (zug) {
      e.preventDefault();
      const halten = (w: number, von: number, lang: number) => Math.max(von * m, Math.min((von + lang) * m - 1, w));
      return setZeiger({ x: halten(hier.x + zug[0], fx, fb), y: halten(hier.y + zug[1], fy, fh), tasten: true });
    }
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    blatt.beginnen();
    benutzen(hier, null);
    blatt.beenden();
    setZeiger({ ...hier, tasten: true });
  };
  const hier = zeiger?.tasten ? blatt.flaeche(zeiger.x, zeiger.y) : null;
  const ansage = zeiger?.tasten
    ? hier
      ? t.stelle(t.flaeche[hier.name], zeiger.x - hier.feld[0] * m + 1, zeiger.y - hier.feld[1] * m + 1)
      : t.stelle(t.ausserhalb, zeiger.x + 1, zeiger.y + 1)
    : "";

  return (
    <div ref={rahmen} className="malrahmen">
      <div className="malnamen" style={{ width: breite, height: RAND }} aria-hidden>
        {FLAECHEN.filter((f) => f.gross && f.feld[0] >= fx && f.feld[0] < fx + fb).map((f) => (
          <span key={f.name} style={{ left: (f.feld[0] - fx + f.feld[2] / 2) * m * gross }}>
            {flaechen && <i style={{ background: f.farbe }} />}
            {t.flaeche[f.name]}
          </span>
        ))}
      </div>
      <canvas
        ref={flaeche}
        className="malflaeche"
        style={{ width: breite, height: hoehe }}
        role="application"
        aria-label={t.leinwand}
        tabIndex={0}
        data-fokus
        data-werkzeug={werkzeug}
        onKeyDown={taste}
        onBlur={() => setZeiger(null)}
        onPointerDown={(e: PointerEvent) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = stelle(e);
          blatt.beginnen();
          benutzen(p, null);
          strich.current = p;
          if (werkzeug === "fuellen" || werkzeug === "pipette") los();
        }}
        onPointerMove={(e: PointerEvent) => {
          const p = stelle(e);
          if (p.x !== zeiger?.x || p.y !== zeiger.y || zeiger.tasten) setZeiger({ ...p, tasten: false });
          if (!strich.current) return;
          benutzen(p, strich.current);
          strich.current = p;
        }}
        onPointerUp={los}
        onPointerCancel={los}
        onPointerLeave={() => !strich.current && setZeiger(null)}
      />
      <span className="nur-vorlesen" aria-live="polite">
        {ansage}
      </span>
    </div>
  );
}
