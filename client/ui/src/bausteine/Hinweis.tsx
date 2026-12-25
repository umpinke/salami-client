import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anlegen, obersteEbene, stelleVon, type Stelle } from "./ebene";

/** Eine einzige Hinweisblase für alles mit `data-hinweis`, nach kurzer Ruhe oder sofort beim Tastaturfokus. */
export function Hinweisblase() {
  const [zeigt, setZeigt] = useState<{ text: string; von: Element; an: Stelle; ebene: HTMLElement } | null>(null);
  const blase = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let uhr = 0;
    let ziel: Element | null = null;
    const weg = () => {
      clearTimeout(uhr);
      ziel = null;
      setZeigt(null);
    };
    const zeigen = (e: Element) => {
      const text = e.getAttribute("data-hinweis");
      if (text && e.isConnected && e.getAttribute("aria-expanded") !== "true") setZeigt({ text, von: e, an: stelleVon(e), ebene: obersteEbene() });
    };
    const drueber = (e: PointerEvent) => {
      const neu = (e.target as Element).closest?.("[data-hinweis]") ?? null;
      if (neu === ziel) return;
      weg();
      ziel = neu;
      if (neu && e.pointerType === "mouse") uhr = window.setTimeout(() => zeigen(neu), 450);
    };
    const fokus = (e: FocusEvent) => {
      const neu = (e.target as Element).closest?.("[data-hinweis]");
      if (neu?.matches(":focus-visible")) zeigen(neu);
    };
    document.addEventListener("pointerover", drueber);
    document.addEventListener("pointerdown", weg, true);
    document.addEventListener("keydown", weg, true);
    document.addEventListener("scroll", weg, true);
    document.addEventListener("focusin", fokus);
    document.addEventListener("focusout", weg);
    return () => {
      clearTimeout(uhr);
      document.removeEventListener("pointerover", drueber);
      document.removeEventListener("pointerdown", weg, true);
      document.removeEventListener("keydown", weg, true);
      document.removeEventListener("scroll", weg, true);
      document.removeEventListener("focusin", fokus);
      document.removeEventListener("focusout", weg);
    };
  }, []);

  useLayoutEffect(() => {
    if (zeigt && blase.current) anlegen(blase.current, zeigt.an, "mitte", 8);
  }, [zeigt]);

  // Verschwindet der Knopf, etwa samt seiner Zeile, meldet das kein Ereignis.
  useEffect(() => {
    if (!zeigt) return;
    const waechter = new MutationObserver(() => {
      if (!zeigt.von.isConnected) setZeigt(null);
    });
    waechter.observe(document.body, { childList: true, subtree: true });
    return () => waechter.disconnect();
  }, [zeigt]);

  if (!zeigt) return null;
  return createPortal(
    <div ref={blase} className="hinweis" role="presentation" aria-hidden>
      {zeigt.text}
    </div>,
    zeigt.ebene,
  );
}
