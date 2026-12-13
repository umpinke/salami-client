import { Icon } from "@iconify/react";
import { cn } from "../../../lib/utils";
import { useThemeStore } from "../../../store/useThemeStore";
import type { LookNavProps } from "../types";

/** Ruhige Linien-Symbole statt der gefüllten Standard-Symbole (Literale, damit das Icon-Bundle sie findet). */
const LINE_ICONS: Record<string, string> = {
  play: "solar:home-2-linear",
  profiles: "solar:layers-minimalistic-linear",
  mods: "solar:widget-add-linear",
  skins: "solar:t-shirt-linear",
  capes: "solar:cart-large-minimalistic-linear",
  friends: "solar:users-group-rounded-linear",
  quests: "solar:cup-star-linear",
  clips: "solar:videocamera-record-linear",
  settings: "solar:settings-linear",
};

/**
 * Hauptnavigation des Looks „Klar“: schmale Leiste links, Symbol mit kleiner Beschriftung darunter
 * (ohne „Beschriftungen anzeigen“ nur Symbole, der Name steht dann im Tooltip). Einstellungen
 * sitzen unten in der Leiste.
 */
export function KlarNav({ items, activeItem, onItemClick }: LookNavProps) {
  const showLabels = useThemeStore((state) => state.showNavLabels);
  const pages = items.filter((item) => !item.isAction);
  const actions = items.filter((item) => item.isAction);

  const renderItem = (item: (typeof items)[number]) => {
    const active = item.id === activeItem;
    // „Freunde · 2“ → Zahl als Punkt am Symbol, Name ohne Zahl
    const [label, badge] = item.label.split(" · ");
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onItemClick(item.id)}
        aria-current={active ? "page" : undefined}
        aria-label={item.label}
        title={showLabels ? undefined : item.label}
        className={cn("klar-nav-item", active && "is-active")}
      >
        <span className="klar-nav-icon">
          <Icon icon={LINE_ICONS[item.id] ?? item.icon} />
          {badge && <span className="klar-nav-badge">{badge}</span>}
        </span>
        {showLabels && <span className="klar-nav-label">{label}</span>}
      </button>
    );
  };

  return (
    <nav aria-label="Navigation" className={cn("klar-nav", showLabels && "has-labels")}>
      <div className="klar-nav-group">{pages.map(renderItem)}</div>
      <div className="klar-nav-group klar-nav-group--end">{actions.map(renderItem)}</div>
    </nav>
  );
}
