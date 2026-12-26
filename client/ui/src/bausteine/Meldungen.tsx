import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useMeldungen, weg } from "../speicher/meldungen";
import { useT } from "../sprache";
import { useObersteEbene } from "./ebene";
import { Symbolknopf } from "./Knopf";
import { bedienbares, freihalten, platzWaehlen, type Platz } from "./platz";

const SYMBOL = { gut: CircleCheck, hinweis: TriangleAlert, fehler: CircleAlert };

const leistenhoehe = () => (document.querySelector(".anruffenster") ?? document.querySelector(".leiste"))?.getBoundingClientRect().bottom ?? 0;

export function Meldungen() {
  const t = useT();
  const liste = useMeldungen((s) => s.liste);
  const kasten = useRef<HTMLDivElement>(null);
  // Neben einem offenen Dialog ließe sich nichts anklicken, darum steckt der Kasten darin.
  const ebene = useObersteEbene();
  // Als Popover liegt er über allem; alte Webansichten zeigen ihn normal.
  useLayoutEffect(() => {
    const k = kasten.current;
    // Schließt sich der Dialog gerade, kommt gleich die nächste Ebene.
    if (!k?.isConnected || !k.showPopover) return;
    if (k.matches(":popover-open")) k.hidePopover();
    if (liste.length) k.showPopover();
  }, [liste, ebene]);

  const da = liste.length > 0;
  const platz = useRef<Platz | null>(null);
  useLayoutEffect(() => {
    const k = kasten.current;
    if (!da || !k) return;
    const stellen = () => {
      if (platz.current !== "streifen") {
        // Wer gerade darauf zeigt, dem läuft die Meldung nicht weg.
        if (platz.current && k.matches(":hover")) return;
        const { width, height } = k.getBoundingClientRect();
        const flaeche = { links: 0, oben: leistenhoehe(), rechts: innerWidth, unten: innerHeight };
        platz.current = platzWaehlen(width, height, flaeche, bedienbares(ebene, k), platz.current);
        k.dataset.platz = platz.current;
      }
      freihalten("unten", platz.current === "streifen" ? k.getBoundingClientRect().height : 0);
    };
    stellen();
    // Seite, Dialog und Rollstand ändern sich, während die Meldung steht.
    const uhr = setInterval(stellen, 150);
    window.addEventListener("resize", stellen);
    return () => {
      clearInterval(uhr);
      window.removeEventListener("resize", stellen);
    };
  }, [da, liste, ebene]);
  useLayoutEffect(() => {
    if (da) return;
    platz.current = null;
    freihalten("unten", 0);
  }, [da]);
  return createPortal(
    <div ref={kasten} className="meldungen" popover="manual" aria-live="polite">
      {liste.map((m) => {
        const Symbol = SYMBOL[m.art];
        return (
          <div key={m.nr} className="meldung" data-art={m.art} role={m.art === "fehler" ? "alert" : undefined}>
            <Symbol aria-hidden />
            <div>
              {m.text}
              {m.mehr && <small>{m.mehr}</small>}
              {m.knopf && (
                <button
                  type="button"
                  className="textknopf"
                  onClick={() => {
                    weg(m.nr);
                    m.knopf?.tun();
                  }}
                >
                  {m.knopf.text}
                </button>
              )}
            </div>
            <Symbolknopf name={t.allgemein.schliessen} onClick={() => weg(m.nr)}>
              <X />
            </Symbolknopf>
          </div>
        );
      })}
    </div>,
    ebene,
  );
}
