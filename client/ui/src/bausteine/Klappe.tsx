import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { anlegen, obersteEbene, stelleVon, type Stelle } from "./ebene";
import { useSeiten } from "../speicher/seiten";

interface KlappeProps {
  name: string;
  an: Stelle;
  zu: () => void;
  children: ReactNode;
}

/** Dialoge darüber und der eigene Knopf schließen nicht: Der Knopf schaltet selbst um. */
const gehoertDazu = (e: Element) => !!e.closest('dialog, [aria-expanded="true"]');

/** Kleines Fenster an einem Knopf der Leiste, mit mehreren Handlungen je Zeile. Esc oder ein Klick daneben schließt. */
export function Klappe({ name, an, zu, children }: KlappeProps) {
  const kasten = useRef<HTMLDivElement>(null);
  const zuletzt = useRef(zu);
  const endet = useRef(false);
  const [ebene] = useState(obersteEbene);
  useEffect(() => {
    zuletzt.current = zu;
  });
  useLayoutEffect(() => {
    if (kasten.current) anlegen(kasten.current, an, "rechts");
  });
  useEffect(() => {
    const vorher = document.activeElement as HTMLElement | null;
    const k = kasten.current;
    endet.current = false;
    k?.focus();
    const draussen = (e: Event) => {
      const ziel = e.target as Element;
      if (!k?.contains(ziel) && !gehoertDazu(ziel)) zuletzt.current();
    };
    const weg = () => zuletzt.current();
    // Ein Link von außen kann die Seite wechseln, ohne dass jemand daneben klickt.
    const abmelden = useSeiten.subscribe(weg);
    window.addEventListener("pointerdown", draussen, true);
    window.addEventListener("resize", weg);
    return () => {
      endet.current = true;
      abmelden();
      window.removeEventListener("pointerdown", draussen, true);
      window.removeEventListener("resize", weg);
      if (!document.activeElement || document.activeElement === document.body || k?.contains(document.activeElement)) vorher?.focus();
    };
  }, []);
  return createPortal(
    <div
      ref={kasten}
      className="menue klappe"
      role="dialog"
      aria-label={name}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        zu();
      }}
      onBlur={(e) => {
        // Tab über das Ende hinaus schließt; ein Dialog darüber nicht.
        const neu = e.relatedTarget as Element | null;
        if (!endet.current && neu && !e.currentTarget.contains(neu) && !gehoertDazu(neu)) zu();
      }}
    >
      {children}
    </div>,
    ebene,
  );
}

/** Merkt sich die Stelle des Knopfs, solange offen ist; noch ein Klick schließt. */
export function useKlappe() {
  const [an, setAn] = useState<Stelle | null>(null);
  return {
    an,
    zu: () => setAn(null),
    knopf: {
      "aria-haspopup": "dialog" as const,
      "aria-expanded": an !== null,
      onClick: (e: React.MouseEvent) => setAn(an ? null : stelleVon(e.currentTarget)),
    },
  };
}
