import type { Spieler } from "../../bruecke/dienste";
import { useAussehen } from "./koepfe";

/** Gesicht des Spielers; der Name steht immer daneben. */
export function Kopf({ von, gross }: { von: Spieler; gross?: boolean }) {
  const { stelle, aussehen } = useAussehen<HTMLSpanElement>(von.uuid);
  return (
    <span className="kopf" data-gross={gross || undefined} ref={stelle} aria-hidden>
      {aussehen ? <img src={aussehen.kopf} alt="" draggable={false} /> : von.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
