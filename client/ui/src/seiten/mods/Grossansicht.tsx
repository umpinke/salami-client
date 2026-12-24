import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Symbolknopf } from "../../bausteine/Knopf";
import type { Projekt } from "../../bruecke/typen";
import { useT } from "../../sprache";

/** Bilder groß über dem ganzen Fenster: Pfeile blättern, Leertaste oder Klick vergrößert, Esc schließt. */
export function Grossansicht({ bilder, anfang, zu }: { bilder: Projekt["galerie"]; anfang: number; zu: () => void }) {
  const t = useT();
  const m = t.modsSeite;
  const kasten = useRef<HTMLDialogElement>(null);
  const [nr, setNr] = useState(anfang);
  const [gross, setGross] = useState(false);
  const bild = bilder[nr];
  const blaettern = (schritt: number) => {
    setNr((n) => (n + schritt + bilder.length) % bilder.length);
    setGross(false);
  };

  useEffect(() => {
    const d = kasten.current;
    const vorher = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    d?.focus();
    return () => {
      d?.close();
      if (vorher?.isConnected) vorher.focus();
    };
  }, []);

  if (!bild) return null;
  return (
    <dialog
      ref={kasten}
      className="grossansicht"
      aria-label={bild.titel ?? m.galerie}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        zu();
      }}
      onKeyDown={(e) => {
        const schritt = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (schritt && bilder.length > 1) blaettern(schritt);
        else if (e.key === " " && !(e.target as Element).closest("button:not(.grossansicht-bild)")) setGross((g) => !g);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => e.target === e.currentTarget && zu()}
    >
      <div className="grossansicht-kopf">
        <b>{bild.titel}</b>
        {bilder.length > 1 && <span role="status">{m.bildVon(nr + 1, bilder.length)}</span>}
        <Symbolknopf name={t.allgemein.schliessen} onClick={zu}>
          <X />
        </Symbolknopf>
      </div>
      <div className="grossansicht-mitte" data-gross={gross || undefined}>
        <button type="button" className="grossansicht-bild" aria-label={m.bildVergroessern} aria-pressed={gross} onClick={() => setGross(!gross)}>
          <img key={bild.url} src={bild.url} alt={bild.titel ?? ""} referrerPolicy="no-referrer" draggable={false} />
        </button>
      </div>
      {bilder.length > 1 && (
        <>
          <Symbolknopf className="grossansicht-pfeil" data-seite="links" name={m.bildVorher} onClick={() => blaettern(-1)}>
            <ChevronLeft />
          </Symbolknopf>
          <Symbolknopf className="grossansicht-pfeil" data-seite="rechts" name={m.bildNaechstes} onClick={() => blaettern(1)}>
            <ChevronRight />
          </Symbolknopf>
        </>
      )}
    </dialog>
  );
}
