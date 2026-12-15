import { useCallback, useEffect, useRef, useState } from "react";
import { Slice } from "./Slice";

const IN_MS = 360;
const OUT_MS = 400;

interface Roll {
  /** 1 = von links nach rechts, -1 = andersherum. */
  direction: 1 | -1;
  onCover: () => void;
}

/**
 * Übergang zwischen den Reitern: eine Salamischeibe rollt einmal durchs Fenster. In der Mitte deckt sie
 * alles zu – genau dann wechselt die Seite –, danach rollt sie weiter und gibt den neuen Reiter frei.
 * Bei „Bewegung reduzieren“ wechselt die Seite sofort.
 */
export function useSliceRoll() {
  const [roll, setRoll] = useState<Roll | null>(null);
  // letzter Wunsch: wer während des Rollens weiterklickt, landet beim zuletzt gewählten Reiter
  const target = useRef<(() => void) | null>(null);

  const start = useCallback((direction: 1 | -1, change: () => void) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      change();
      return;
    }
    const rolling = target.current !== null;
    target.current = change;
    if (rolling) return;
    setRoll({
      direction,
      onCover: () => {
        const go = target.current;
        target.current = null;
        go?.();
      },
    });
  }, []);

  const overlay = roll ? <RollingSlice key="roll" roll={roll} onDone={() => setRoll((current) => (current === roll ? null : current))} /> : null;
  return { start, overlay };
}

function RollingSlice({ roll, onDone }: { roll: Roll; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let cancelled = false;
    let covered = false;
    const cover = () => {
      if (covered) return;
      covered = true;
      roll.onCover();
    };

    const width = window.innerWidth;
    const height = window.innerHeight;
    // so groß, dass die Scheibe in der Mitte auch die Fensterecken verdeckt (mit Rand und Pelle)
    const size = Math.hypot(width, height) * 1.12;
    element.style.width = `${size}px`;
    element.style.height = `${size}px`;
    const travel = (width + size) / 2 + 40;
    // echtes Abrollen: Weg = Winkel mal Radius
    const turn = (travel / (size / 2)) * (180 / Math.PI);
    const at = (position: number) =>
      `translate(-50%, -50%) translateX(${position * travel * roll.direction}px) rotate(${position * turn * roll.direction}deg)`;

    const run = async () => {
      await element.animate([{ transform: at(-1) }, { transform: at(0) }], {
        duration: IN_MS,
        easing: "cubic-bezier(0.45, 0.05, 0.75, 0.7)",
        fill: "forwards",
      }).finished;
      if (cancelled) return;
      cover();
      // die neue Seite einmal zeichnen lassen, bevor sie frei wird
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (cancelled) return;
      await element.animate([{ transform: at(0) }, { transform: at(1) }], {
        duration: OUT_MS,
        easing: "cubic-bezier(0.25, 0.3, 0.45, 1)",
        fill: "forwards",
      }).finished;
      if (!cancelled) done.current();
    };
    run().catch(() => {
      // Animation abgebrochen: Seite trotzdem wechseln
      if (cancelled) return;
      cover();
      done.current();
    });
    return () => {
      cancelled = true;
    };
  }, [roll]);

  return (
    <div className="schnitt-roll" aria-hidden="true">
      <div ref={ref} className="schnitt-roll-slice">
        <Slice />
      </div>
    </div>
  );
}
