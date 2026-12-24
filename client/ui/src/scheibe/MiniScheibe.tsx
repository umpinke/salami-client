import { memo } from "react";
import { weicheForm } from "./Scheibe";

/** Zufall, der für denselben Text immer gleich ausfällt. */
function zufallAus(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zwei Pfade statt dreißig: in langen Listen zählt jedes Element. */
function muster(saat: string): { fett: string; hell: string } {
  const zufall = zufallAus(saat);
  const belegt: [number, number, number][] = [];
  const raus = { fett: "", hell: "" };
  const groessen = [
    ...[15, 13, 12],
    ...Array.from({ length: 11 }, () => 6 + zufall() * 4),
    ...Array.from({ length: 18 }, () => 2.4 + zufall() * 2.4),
  ];
  for (const g of groessen) {
    for (let versuch = 0; versuch < 20; versuch++) {
      const winkel = zufall() * 6.283;
      const weit = Math.sqrt(zufall()) * (86 - g);
      const [x, y] = [Math.cos(winkel) * weit, Math.sin(winkel) * weit];
      if (belegt.some(([bx, by, br]) => Math.hypot(bx - x, by - y) < br + g + 2.5)) continue;
      belegt.push([x, y, g]);
      const form = weicheForm(
        Array.from({ length: 7 }, (_, i) => {
          const w = (i / 7) * 6.283;
          const r = g * (0.72 + zufall() * 0.5);
          return [x + Math.cos(w) * r, y + Math.sin(w) * r] as const;
        }),
      );
      raus[zufall() < 0.35 ? "hell" : "fett"] += form;
      break;
    }
  }
  return raus;
}

const gemerkt = new Map<string, { fett: string; hell: string }>();

/** Kleine Scheibe als Profilbild: gleicher Text, gleiche Scheibe. */
export const MiniScheibe = memo(function MiniScheibe({ saat, className = "" }: { saat: string; className?: string }) {
  let m = gemerkt.get(saat);
  if (!m) gemerkt.set(saat, (m = muster(saat)));
  return (
    <svg viewBox="-100 -100 200 200" className={`minischeibe ${className}`} aria-hidden="true">
      <circle r="100" className="s-rinde" />
      <circle r="92" className="s-fleisch" />
      <path d={m.fett} className="s-fett" />
      <path d={m.hell} className="s-fett-hell" />
    </svg>
  );
});
