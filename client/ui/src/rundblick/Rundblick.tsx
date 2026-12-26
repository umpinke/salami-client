import { useEffect, useRef, useState } from "react";
import { useT } from "../sprache";
import { rundblickStarten, type Stand } from "./steuerung";
import { seitenbild } from "./zeichner";

/** Rundum-Bild aus sechs Würfelseiten zum Umsehen. Füllt die Fläche, in der es liegt. */
export function Rundblick() {
  const t = useT().rundblick;
  const flaeche = useRef<HTMLDivElement>(null);
  const [stand, setStand] = useState<Stand>("laedt");
  const [umgesehen, setUmgesehen] = useState(false);

  useEffect(() => {
    if (flaeche.current) return rundblickStarten(flaeche.current, setStand, () => setUmgesehen(true));
  }, []);

  const beweglich = stand !== "bild";
  return (
    <>
      <div
        ref={flaeche}
        className="rundblick"
        data-stand={stand}
        role={beweglich ? "application" : "img"}
        aria-label={beweglich ? t.beschreibung : t.bild}
        tabIndex={beweglich ? 0 : undefined}
      >
        {/* Liegt immer dahinter: Manche Grafik meldet Erfolg und zeigt trotzdem nichts. */}
        <img src={seitenbild("vorn")} alt="" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
      </div>
      {stand === "da" && (
        <span className="rundblick-hinweis" data-weg={umgesehen || undefined} aria-hidden>
          {t.hinweis}
        </span>
      )}
    </>
  );
}
