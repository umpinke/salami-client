import { Check, ChevronDown } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { anlegen, obersteEbene, stelleVon, type Stelle } from "./ebene";
import { useSeiten } from "../speicher/seiten";

export interface Menuepunkt {
  id: string;
  text: string;
  symbol?: ReactNode;
  zusatz?: string;
  gefahr?: boolean;
  aus?: boolean;
  /** gesetzt: Auswahlpunkt mit Haken; `mehrfach` lässt das Menü offen */
  gewaehlt?: boolean;
  mehrfach?: boolean;
  /** Linie davor */
  abgesetzt?: boolean;
  tun: () => void;
}

interface MenueProps {
  name: string;
  an: Stelle;
  seite?: "links" | "rechts";
  kopf?: string;
  punkte: Menuepunkt[];
  zu: () => void;
}

/** Menü am Knopf oder an der Maus. Pfeile, Anfangsbuchstaben, Pos1/Ende, Esc; der Fokus geht zurück. */
export function Menue({ name, an, seite = "links", kopf, punkte, zu }: MenueProps) {
  const kasten = useRef<HTMLDivElement>(null);
  const zuletzt = useRef(zu);
  const [ebene] = useState(obersteEbene);
  useEffect(() => {
    zuletzt.current = zu;
  });

  useLayoutEffect(() => {
    if (kasten.current) anlegen(kasten.current, an, seite);
  }, [an, seite]);

  useEffect(() => {
    const vorher = document.activeElement as HTMLElement | null;
    const eigenes = kasten.current;
    const start = eigenes?.querySelector<HTMLElement>('[aria-checked="true"]') ?? eigenes?.querySelector<HTMLElement>(".menuepunkt");
    start?.focus({ preventScroll: false });
    const draussen = (e: Event) => {
      const ziel = e.target as Element;
      // Der eigene Knopf schaltet beim Klick selbst um.
      if (e.type === "pointerdown" && (e as PointerEvent).button === 0 && ziel.closest('[aria-expanded="true"]')) return;
      if (!eigenes?.contains(ziel)) zuletzt.current();
    };
    const weg = () => zuletzt.current();
    // Ein Link von außen kann die Seite wechseln, ohne dass jemand daneben klickt.
    const abmelden = useSeiten.subscribe(weg);
    window.addEventListener("pointerdown", draussen, true);
    window.addEventListener("wheel", draussen, true);
    window.addEventListener("resize", weg);
    window.addEventListener("blur", weg);
    return () => {
      abmelden();
      window.removeEventListener("pointerdown", draussen, true);
      window.removeEventListener("wheel", draussen, true);
      window.removeEventListener("resize", weg);
      window.removeEventListener("blur", weg);
      // Hat die Handlung selbst schon etwas geöffnet, bleibt der Fokus dort.
      if (!document.activeElement || document.activeElement === document.body || eigenes?.contains(document.activeElement)) vorher?.focus();
    };
  }, []);

  const taste = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      zu();
      return;
    }
    const alle = [...(kasten.current?.querySelectorAll<HTMLElement>(".menuepunkt") ?? [])];
    const stelle = alle.indexOf(document.activeElement as HTMLElement);
    let ziel: HTMLElement | undefined;
    if (e.key === "ArrowDown") ziel = alle[(stelle + 1) % alle.length];
    else if (e.key === "ArrowUp") ziel = alle[(stelle - 1 + alle.length) % alle.length];
    else if (e.key === "Home") ziel = alle[0];
    else if (e.key === "End") ziel = alle.at(-1);
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
      const reihe = [...alle.slice(stelle + 1), ...alle.slice(0, stelle + 1)];
      ziel = reihe.find((p) => p.textContent?.toLowerCase().startsWith(e.key.toLowerCase()));
    } else return;
    e.preventDefault();
    ziel?.focus();
  };

  return createPortal(
    <div ref={kasten} className="menue" role="menu" aria-label={name} onKeyDown={taste} onContextMenu={(e) => e.preventDefault()}>
      {kopf && <div className="menue-kopf">{kopf}</div>}
      {punkte.map((p) => (
        <Fragment key={p.id}>
          {p.abgesetzt && <hr />}
          <button
            type="button"
            className="menuepunkt"
            role={p.gewaehlt === undefined ? "menuitem" : p.mehrfach ? "menuitemcheckbox" : "menuitemradio"}
            aria-checked={p.gewaehlt}
            aria-disabled={p.aus || undefined}
            data-gefahr={p.gefahr || undefined}
            tabIndex={-1}
            onPointerMove={(e) => e.currentTarget !== document.activeElement && e.currentTarget.focus({ preventScroll: true })}
            onClick={() => {
              if (p.aus) return;
              if (!p.mehrfach) zu();
              p.tun();
            }}
          >
            {p.symbol}
            <span>{p.text}</span>
            {p.zusatz && <small>{p.zusatz}</small>}
            {p.gewaehlt && <Check className="menue-haken" aria-hidden />}
          </button>
        </Fragment>
      ))}
    </div>,
    ebene,
  );
}

interface AuswahlProps {
  name: string;
  /** steht auf dem Knopf */
  text: string;
  symbol?: ReactNode;
  punkte: Menuepunkt[];
  breit?: boolean;
  aus?: boolean;
}

/** Feld, das seinen Wert nennt und ein Menü mit den Möglichkeiten öffnet */
export function Auswahl({ name, text, symbol, punkte, breit, aus }: AuswahlProps) {
  const [an, setAn] = useState<Stelle | null>(null);
  return (
    <>
      <button
        type="button"
        className="auswahl"
        data-breit={breit || undefined}
        aria-haspopup="menu"
        aria-expanded={an !== null}
        aria-label={`${name}: ${text}`}
        disabled={aus}
        onClick={(e) => setAn(an ? null : stelleVon(e.currentTarget))}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown") return;
          e.preventDefault();
          setAn(stelleVon(e.currentTarget));
        }}
      >
        {symbol}
        <span>{text}</span>
        <ChevronDown aria-hidden />
      </button>
      {an && <Menue name={name} an={an} punkte={punkte} zu={() => setAn(null)} />}
    </>
  );
}
