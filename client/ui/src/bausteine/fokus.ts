import { useEffect, useRef, type RefObject } from "react";

/** Verschwindet die Zeile, auf der man gerade steht, geht der Fokus auf ihre Nachbarin statt verloren. */
export function useFokushalt(liste: RefObject<HTMLElement | null>) {
  const zuletzt = useRef<{ element: Element; stelle: number } | null>(null);
  useEffect(() => {
    const merken = (e: FocusEvent) => {
      const element = e.target as Element;
      if (element.closest("dialog, .menue, .meldungen")) return;
      const zeile = liste.current?.contains(element) ? element.closest("li") : null;
      zuletzt.current = zeile ? { element, stelle: stelleIn(liste.current, zeile) } : null;
    };
    document.addEventListener("focusin", merken);
    return () => document.removeEventListener("focusin", merken);
  }, [liste]);
  useEffect(() => {
    const z = zuletzt.current;
    if (!z || z.element.isConnected || document.activeElement !== document.body) return;
    zuletzt.current = null;
    const zeilen = [...(liste.current?.querySelectorAll("li") ?? [])];
    const naechste = zeilen.find((l) => stelleIn(liste.current, l) >= z.stelle) ?? zeilen.at(-1);
    const ziel = naechste?.querySelector<HTMLElement>("[data-name]") ?? naechste?.querySelector<HTMLElement>("button:not(:disabled)");
    ziel?.focus({ preventScroll: true });
  });
}

/** Lange Listen haben nur sichtbare Zeilen im Dokument; dort zählt die genannte Nummer. */
const stelleIn = (liste: HTMLElement | null, zeile: Element) => Number(zeile.getAttribute("aria-posinset")) || [...(liste?.querySelectorAll("li") ?? [])].indexOf(zeile as HTMLLIElement);
