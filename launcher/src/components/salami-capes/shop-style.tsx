import type React from "react";
import { Icon } from "@iconify/react";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import { CosmeticsViewer, type CosmeticsViewerProps } from "../../lib/skin3d/CosmeticsViewer";
import { cn } from "../../lib/utils";

/** Bildfeld in Dialogen: etwas dunkler als die Karte. */
export const SHOP_WELL: React.CSSProperties = {
  backgroundColor: "rgba(0, 0, 0, 0.28)",
  borderRadius: "calc(var(--border-radius) * 0.8)",
};

/** Überschrift eines Abschnitts im Shop, rechts daneben kleine Knöpfe. */
export function ShopHeading({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="schnitt-shop-heading">
      <h3>{children}</h3>
      {actions}
    </div>
  );
}

/**
 * Goldene Stange, an der die Ware hängt. Jede Reihe ist gleich hoch, deshalb zeichnet ein Verlauf im
 * Hintergrund unter jede Reihe ihre eigene Stange (`row` = Reihenhöhe in px).
 */
export function ShopRail({ row, children }: { row: number; children: React.ReactNode }) {
  return (
    <div className="schnitt-rail" style={{ "--row": `${row}px` } as React.CSSProperties}>
      {children}
    </div>
  );
}

interface HangingItemProps {
  label: string;
  note?: string;
  /** `cape` hängt als Tuch an zwei Klammern, `disc` als runde Scheibe an einer Schnur. */
  shape: "cape" | "disc";
  /** Trägt der Spieler gerade. */
  worn?: boolean;
  active?: boolean;
  locked?: boolean;
  badge?: React.ReactNode;
  onHover?: (inside: boolean) => void;
  onPick: () => void;
  /** Bild der Ware. */
  children: React.ReactNode;
  /** Etiketten und Knöpfe unter dem Namen. */
  extra?: React.ReactNode;
}

/** Ein Stück Ware an der Stange; schwingt kurz, wenn die Maus darüber geht. */
export function HangingItem({ label, note, shape, worn, active, locked, badge, onHover, onPick, children, extra }: HangingItemProps) {
  return (
    <div className="schnitt-ware group" data-shape={shape} onMouseEnter={() => onHover?.(true)} onMouseLeave={() => onHover?.(false)}>
      <button type="button" onClick={onPick} onFocus={() => onHover?.(true)} onBlur={() => onHover?.(false)} aria-pressed={worn || active} title={label}>
        <span className="schnitt-ware-hang">
          <span className={cn("schnitt-ware-piece", locked && "is-locked")} data-worn={worn || undefined}>
            {children}
          </span>
          {badge && <span className="schnitt-ware-badge">{badge}</span>}
        </span>
        <span className="schnitt-ware-name">{label}</span>
        {note && <span className="schnitt-ware-note">{note}</span>}
      </button>
      {extra && <div className="schnitt-ware-extra">{extra}</div>}
    </div>
  );
}

interface ShopRoomProps {
  /** Was die Figur gerade anprobiert. */
  viewer: Pick<CosmeticsViewerProps, "hat" | "belt" | "buddy" | "buddyPlace" | "emote" | "miniMe" | "cape" | "back">;
  title: string;
  badge?: React.ReactNode;
  details?: React.ReactNode;
  /** Knöpfe über der Figur (Cape oder Elytra). */
  switcher?: React.ReactNode;
  icon: string;
  children: React.ReactNode;
}

/** Der Laden: links die Stangen mit der Ware, rechts steht die eigene Figur vor der Scheibe und probiert an. */
export function ShopRoom({ viewer, title, badge, details, switcher, icon, children }: ShopRoomProps) {
  const skin = useActiveSkinTexture();
  return (
    <div className="schnitt-shop">
      <section className="schnitt-shop-rails custom-scrollbar">{children}</section>
      <aside className="schnitt-shop-fitting">
        <div className="schnitt-shop-figure">
          <CosmeticsViewer
            textureUrl={skin.textureUrl}
            variant={skin.variant}
            className="h-full w-full"
            unsupportedFallback={
              <div className="flex h-full items-center justify-center text-white/40">
                <Icon icon={icon} className="h-12 w-12" />
              </div>
            }
            {...viewer}
          />
        </div>
        <div className="schnitt-shop-tag">
          <h3>
            {title}
            {badge}
          </h3>
          {details}
          {switcher}
        </div>
      </aside>
    </div>
  );
}
