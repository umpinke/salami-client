import { useLayoutEffect, type RefObject } from "react";

/** Was in der Leiste nacheinander nachgibt, steht in `rahmen.css` unter `data-enge`. */
export const STUFEN = 6;

/** Nimmt die erste Stufe, mit der alles nebeneinander passt. `passt` misst, nachdem die Stufe gesetzt ist. */
export function stufeSuchen(setzen: (stufe: number) => void, passt: () => boolean): number {
  for (let stufe = 0; stufe < STUFEN; stufe++) {
    setzen(stufe);
    if (passt()) return stufe;
  }
  setzen(STUFEN);
  return STUFEN;
}

const alsText = (stufe: number) => Array.from({ length: stufe }, (_, i) => i + 1).join(" ");

/**
 * Misst statt zu raten: Wie viel in die Leiste passt, hängt an Sprache, Zahlen, Update und Name, nicht nur an der
 * Fensterbreite. Läuft vor dem Zeichnen, darum springt nichts.
 */
export function useEinpassen(leiste: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const l = leiste.current;
    if (!l || typeof ResizeObserver === "undefined") return;
    const messen = () =>
      void stufeSuchen(
        (stufe) => (l.dataset.enge = alsText(stufe)),
        () => l.scrollWidth <= l.clientWidth,
      );
    const breite = new ResizeObserver(messen);
    breite.observe(l);
    const inhalt = new MutationObserver(messen);
    inhalt.observe(l, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["aria-current", "data-art"] });
    void document.fonts?.ready.then(messen);
    return () => {
      breite.disconnect();
      inhalt.disconnect();
    };
  }, [leiste]);
}
