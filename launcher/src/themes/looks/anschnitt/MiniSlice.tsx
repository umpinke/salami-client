import { useId, useMemo } from "react";

const R = 100;

/** Zufallszahlen, die für denselben Text immer gleich sind. */
function randomFrom(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (value: number) => value.toFixed(1);

function fatSpots(seed: string) {
  const rand = randomFrom(seed);
  const placed: [number, number, number][] = [];
  const spots: { d: string; light: boolean }[] = [];
  const sizes = [15, 13, 12, ...Array.from({ length: 11 }, () => 6 + rand() * 4), ...Array.from({ length: 18 }, () => 2.4 + rand() * 2.4)];
  for (const size of sizes) {
    for (let tries = 0; tries < 20; tries++) {
      const angle = rand() * 6.283;
      const dist = Math.sqrt(rand()) * (86 - size);
      const x = Math.cos(angle) * dist;
      const y = Math.sin(angle) * dist;
      if (placed.some(([px, py, pr]) => Math.hypot(px - x, py - y) < pr + size + 2.5)) continue;
      placed.push([x, y, size]);
      const points = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * 6.283;
        const r = size * (0.72 + rand() * 0.5);
        return [x + Math.cos(a) * r, y + Math.sin(a) * r] as const;
      });
      const mid = (i: number) => {
        const a = points[i % 7];
        const b = points[(i + 1) % 7];
        return `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
      };
      spots.push({
        d: `M${mid(6)}${points.map((p, i) => `Q${n(p[0])} ${n(p[1])} ${mid(i)}`).join("")}Z`,
        light: rand() < 0.35,
      });
      break;
    }
  }
  return spots;
}

/** Kreisausschnitt von 12 Uhr im Uhrzeigersinn; `part` zwischen 0 und 1. */
function pie(part: number): string {
  const angle = part * 2 * Math.PI - Math.PI / 2;
  const far = R * 1.1;
  return `M0 0V${-far}A${far} ${far} 0 ${part > 0.5 ? 1 : 0} 1 ${n(Math.cos(angle) * far)} ${n(Math.sin(angle) * far)}Z`;
}

/** Zeichen für Salami-Punkte: dieselbe Scheibe wie in der App, grob genug für Schriftgröße. */
export function PointSlice() {
  return (
    <svg viewBox="0 0 100 100" className="schnitt-point" aria-hidden="true">
      <circle cx="50" cy="50" r="49" className="schnitt-s-rind" />
      <circle cx="50" cy="50" r="43" className="schnitt-s-meat" />
      <path className="schnitt-s-fat" d="M25 30a8 6 0 1 0 16 0a8 6 0 1 0-16 0M63 46a7 8 0 1 0 14 0a7 8 0 1 0-14 0M34 72a8 6 0 1 0 16 0a8 6 0 1 0-16 0M20 54a4 5 0 1 0 8 0a4 5 0 1 0-8 0" />
      <path className="schnitt-s-fat-2" d="M53 22a5 4 0 1 0 10 0a5 4 0 1 0-10 0M42 48a6 5 0 1 0 12 0a6 5 0 1 0-12 0M61 74a5 5 0 1 0 10 0a5 5 0 1 0-10 0" />
    </svg>
  );
}

interface MiniSliceProps {
  /** Bestimmt das Muster: gleicher Text, gleiche Scheibe. */
  seed: string;
  className?: string;
  /** Füllstand 0 bis 1: nur dieser Teil der Scheibe liegt auf dem Teller (Fortschritt der Quests). */
  fill?: number;
}

/** Kleine Salamischeibe im Stil der großen. Farben aus `look.css` (`schnitt-s-*`). */
export function MiniSlice({ seed, className, fill }: MiniSliceProps) {
  const id = useId().replace(/:/g, "");
  const spots = useMemo(() => fatSpots(seed), [seed]);
  const part = fill === undefined ? 1 : Math.min(1, Math.max(0, fill));
  const cut = part > 0 && part < 1;
  return (
    <svg viewBox="-100 -100 200 200" className={`schnitt-mini ${className ?? ""}`} aria-hidden="true">
      {fill !== undefined && <circle r={R - 3} className="schnitt-s-plate" />}
      {cut && (
        <clipPath id={id}>
          <path d={pie(part)} />
        </clipPath>
      )}
      {part > 0 && (
        <g clipPath={cut ? `url(#${id})` : undefined}>
          <circle r={R} className="schnitt-s-rind" />
          <circle r={R - 8} className="schnitt-s-meat" />
          {spots.map((spot, i) => (
            <path key={i} d={spot.d} className={spot.light ? "schnitt-s-fat-2" : "schnitt-s-fat"} />
          ))}
        </g>
      )}
    </svg>
  );
}
