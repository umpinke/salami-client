import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../../lib/utils";
import { useProfileWizardStore } from "../../../store/profile-wizard-store";
import type { LookNavProps } from "../types";

/** Linien-Symbole (Literale, damit das Icon-Bundle sie findet). */
const LINE_ICONS: Record<string, string> = {
  play: "solar:home-2-linear",
  profiles: "solar:layers-minimalistic-linear",
  mods: "solar:compass-linear",
  skins: "solar:t-shirt-linear",
  capes: "solar:cart-large-minimalistic-linear",
  friends: "solar:users-group-rounded-linear",
  quests: "solar:cup-star-linear",
  clips: "solar:videocamera-record-linear",
  settings: "solar:settings-linear",
};

/**
 * Hauptnavigation des Looks „Regal“: schmale Leiste aus runden Symbol-Knöpfen (48 px), der Name steht
 * im Tooltip. Der gewählte Eintrag bekommt einen Kreis im Akzent-Schleier. Unter den Seiten ein
 * Trennstrich und „Neues Profil“, Einstellungen sitzen unten.
 */
export function RegalNav({ items, activeItem, onItemClick }: LookNavProps) {
  const { t } = useTranslation();
  const openProfileWizard = useProfileWizardStore((state) => state.openModal);
  const pages = items.filter((item) => !item.isAction);
  const actions = items.filter((item) => item.isAction);

  const renderItem = (item: (typeof items)[number]) => {
    const active = item.id === activeItem;
    // „Freunde · 2“ → Zahl als Punkt am Symbol
    const [, badge] = item.label.split(" · ");
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onItemClick(item.id)}
        aria-current={active ? "page" : undefined}
        aria-label={item.label}
        title={item.label}
        className={cn("regal-nav-item", active && "is-active")}
      >
        <Icon icon={LINE_ICONS[item.id] ?? item.icon} />
        {badge && <span className="regal-nav-badge">{badge}</span>}
      </button>
    );
  };

  return (
    <nav aria-label="Navigation" className="regal-nav">
      <div className="regal-nav-group">
        {pages.map(renderItem)}
        <span className="regal-nav-divider" aria-hidden="true" />
        <button
          type="button"
          className="regal-nav-item regal-nav-item--create"
          onClick={() => openProfileWizard(null)}
          aria-label={t("regal.nav.create")}
          title={t("regal.nav.create")}
        >
          <Icon icon="solar:add-circle-linear" />
        </button>
      </div>
      <div className="regal-nav-group">{actions.map(renderItem)}</div>
    </nav>
  );
}
