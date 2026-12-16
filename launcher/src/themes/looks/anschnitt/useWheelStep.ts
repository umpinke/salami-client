import { useEffect, useRef, useState } from "react";

/** Weg des Mausrads, der einen Schritt auslöst (eine Raste liefert meist 100–120). */
const STEP_DISTANCE = 60;
/** Pause zwischen zwei Schritten, damit ein Touchpad-Wisch nicht durch die ganze Liste saust. */
const STEP_PAUSE_MS = 140;
/** Nach so langer Ruhe beginnt eine neue Bewegung bei null. */
const IDLE_MS = 250;

/**
 * Mausrad schaltet weiter, statt zu scrollen: liefert einen Ref für die Fläche und ruft `onStep`
 * mit 1 (nach unten) oder -1 (nach oben) auf.
 */
export function useWheelStep(active: boolean, onStep: (direction: 1 | -1) => void) {
  const [area, setArea] = useState<HTMLElement | null>(null);
  const step = useRef(onStep);
  step.current = onStep;

  useEffect(() => {
    if (!area || !active) return;
    let way = 0;
    let lastEvent = 0;
    let lastStep = 0;
    const onWheel = (event: WheelEvent) => {
      // Strg + Mausrad = Zoom, waagerecht = nicht unsere Sache; offene Menüs scrollen selbst
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if ((event.target as Element).closest('[role="menu"], [role="dialog"], [role="listbox"]')) return;
      event.preventDefault();
      const now = performance.now();
      const delta = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * 40;
      if (now - lastEvent > IDLE_MS || Math.sign(delta) !== Math.sign(way)) way = 0;
      lastEvent = now;
      if (now - lastStep < STEP_PAUSE_MS) return;
      way += delta;
      if (Math.abs(way) < STEP_DISTANCE) return;
      step.current(way > 0 ? 1 : -1);
      way = 0;
      lastStep = now;
    };
    area.addEventListener("wheel", onWheel, { passive: false });
    return () => area.removeEventListener("wheel", onWheel);
  }, [area, active]);

  return setArea;
}
