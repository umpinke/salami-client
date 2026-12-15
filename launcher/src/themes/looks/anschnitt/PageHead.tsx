import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SLOT = "schnitt-head-slot";
const GROUND_SLOT = "schnitt-ground-slot";

/** Überschrift der Hauptseiten; rechts daneben ist Platz für Suche und Knöpfe der Seite (`HeadSlot`). */
export function PageHead({ title }: { title: string }) {
  return (
    <header className="schnitt-head">
      <h1>{title}</h1>
      <div id={SLOT} />
    </header>
  );
}

function Slot({ id, children }: { id: string; children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setTarget(document.getElementById(id)), [id]);
  return target ? createPortal(children, target) : null;
}

/** Bedienelemente der Seite in die Zeile der Überschrift setzen. */
export function HeadSlot({ children }: { children: ReactNode }) {
  return <Slot id={SLOT}>{children}</Slot>;
}

/** Etwas mitten auf die große Scheibe im Hintergrund legen (Profilbild). */
export function GroundSlot({ children }: { children: ReactNode }) {
  return <Slot id={GROUND_SLOT}>{children}</Slot>;
}

/** Die Scheibe im Hintergrund weiterdrehen, z. B. beim Wechsel des gewählten Profils. */
export function turnSlice(degrees: number) {
  document.documentElement.style.setProperty("--schnitt-turn", `${degrees}deg`);
}

/** Profilseite: in der Speisekarte liegt die Scheibe groß rechts, bei Liste und Kacheln klein in der Ecke. */
export function placeProfileSlice(menu: boolean) {
  document.documentElement.dataset.profiles = menu ? "menu" : "list";
}

export { GROUND_SLOT };
