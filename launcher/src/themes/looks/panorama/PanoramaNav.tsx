import { cn } from "../../../lib/utils";
import type { LookNavProps } from "../types";

/**
 * Hauptnavigation des Looks „Panorama“: reine Textreiter mitten in der oberen Leiste, der aktive
 * Eintrag trägt eine Linie im Akzent. Einstellungen bleiben das Zahnrad rechts in der Leiste.
 */
export function PanoramaNav({ items, activeItem, onItemClick }: LookNavProps) {
  return (
    <nav aria-label="Navigation" className="pano-nav">
      {items.filter((item) => !item.isAction).map((item) => {
        const active = item.id === activeItem;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onItemClick(item.id)}
            aria-current={active ? "page" : undefined}
            className={cn("pano-nav-item", active && "is-active")}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
