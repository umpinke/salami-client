import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useMeldungen, weg } from "../speicher/meldungen";
import { useT } from "../sprache";
import { Symbolknopf } from "./Knopf";

const SYMBOL = { gut: CircleCheck, hinweis: TriangleAlert, fehler: CircleAlert };

export function Meldungen() {
  const t = useT();
  const liste = useMeldungen((s) => s.liste);
  const kasten = useRef<HTMLDivElement>(null);
  // Als Popover liegt der Kasten auch über offenen Dialogen; alte Webansichten zeigen ihn normal.
  useEffect(() => {
    const k = kasten.current;
    if (!k?.showPopover) return;
    if (k.matches(":popover-open")) k.hidePopover();
    if (liste.length) k.showPopover();
  }, [liste]);
  return (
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
    </div>
  );
}
