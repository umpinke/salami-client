import { useState } from "react";
import { zeigbaresBild } from "./gemeinsam";

/** Farbton aus dem Namen: gleicher Name, gleiche Kachel */
function ton(text: string): number {
  let h = 7;
  for (const z of text) h = (h * 31 + (z.codePointAt(0) ?? 0)) >>> 0;
  return h % 360;
}

/** Bild eines Projekts; ohne oder mit kaputtem Bild der Anfangsbuchstabe */
export function Kachel({ titel, bild, groesse }: { titel: string; bild: string | null; groesse?: "gross" | "klein" }) {
  const [kaputt, setKaputt] = useState<string | null>(null);
  const zeigen = zeigbaresBild(bild) && kaputt !== bild;
  return (
    <span className="modkachel" data-groesse={groesse} style={zeigen ? undefined : { background: `hsl(${ton(titel)} 34% 36%)` }} aria-hidden>
      {zeigen ? (
        <img src={bild} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setKaputt(bild)} />
      ) : (
        ([...titel.trim()][0] ?? "?").toUpperCase()
      )}
    </span>
  );
}
