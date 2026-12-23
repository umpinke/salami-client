import type React from "react";
import { Icon } from "@iconify/react";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import { CosmeticsViewer, type CosmeticsViewerProps } from "../../lib/skin3d/CosmeticsViewer";
import { cn } from "../../lib/utils";
import { HeadSlot } from "../../themes/looks/anschnitt/PageHead";

/** Überschrift eines Abschnitts im Shop, rechts daneben kleine Knöpfe. */
export function ShopHeading({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="schnitt-shop-heading">
      <h3>{children}</h3>
      {actions}
    </div>
  );
}

/** Raster der Karten. */
export function ShopGrid({ children }: { children: React.ReactNode }) {
  return <div className="schnitt-shop-grid">{children}</div>;
}

interface ShopCardProps {
  label: string;
  note?: string;
  /** Platz, an dem man es trägt, klein im Bild. */
  slot?: string;
  /** Bild hochkant (Capes) statt quadratisch. */
  tall?: boolean;
  /** Trägt der Spieler gerade. */
  worn?: boolean;
  /** Gehört dem Spieler, ohne dass er es trägt (Etappen eines Bundles). */
  owned?: boolean;
  /** Ausgewählt, steht rechts an der Figur. */
  active?: boolean;
  locked?: boolean;
  onPick: () => void;
  /** Bild der Ware. */
  children: React.ReactNode;
  /** Etiketten und Knöpfe unter dem Namen. */
  extra?: React.ReactNode;
}

/** Eine Karte im Shop: Bild, Name, in der Ecke ein Haken (getragen, gehört dir) oder ein Schloss. */
export function ShopCard({ label, note, slot, tall, worn, owned, active, locked, onPick, children, extra }: ShopCardProps) {
  return (
    <div className="schnitt-ware group" data-active={active || undefined} data-worn={worn || undefined} data-tall={tall || undefined}>
      <button type="button" onClick={onPick} aria-pressed={active || worn} title={label}>
        <span className={cn("schnitt-ware-piece", locked && "is-locked")}>{children}</span>
        {slot && <span className="schnitt-ware-slot">{slot}</span>}
        {worn || owned ? (
          <Icon icon="solar:check-circle-bold" className="schnitt-ware-mark is-worn" />
        ) : (
          locked && <Icon icon="solar:lock-keyhole-bold" className="schnitt-ware-mark" />
        )}
        <span className="schnitt-ware-name">{label}</span>
        {note && <span className="schnitt-ware-note">{note}</span>}
      </button>
      {extra && <div className="schnitt-ware-extra">{extra}</div>}
    </div>
  );
}

export interface ShopAction {
  label: string;
  onClick: () => void;
  /** Hauptknopf (Ausrüsten). */
  primary?: boolean;
  disabled?: boolean;
}

interface ShopRoomProps {
  /** Name des Bereichs, steht oben neben „Shop“. */
  heading: string;
  /** Schalter oben rechts, z. B. „Alle / Meine“. */
  tools?: React.ReactNode;
  /** Was die Figur gerade anprobiert. */
  viewer: Pick<CosmeticsViewerProps, "pieces" | "focus" | "emote" | "miniMe" | "cape" | "back">;
  title: string;
  badge?: React.ReactNode;
  details?: React.ReactNode;
  actions?: ShopAction[];
  /** Schalter unter dem Namen (Cape oder Elytra, Platz des Buddys). */
  switcher?: React.ReactNode;
  icon: string;
  children: React.ReactNode;
}

/** Ein Bereich des Shops: in der Mitte die Karten zum Scrollen, rechts die eigene Figur mit dem Gewählten. */
export function ShopRoom({ heading, tools, viewer, title, badge, details, actions, switcher, icon, children }: ShopRoomProps) {
  const skin = useActiveSkinTexture();
  return (
    <>
      <HeadSlot>
        <h2 className="schnitt-shop-title">{heading}</h2>
        {tools}
      </HeadSlot>
      <section className="schnitt-shop-list custom-scrollbar">{children}</section>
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
          {actions?.map((action) => (
            <button
              key={action.label}
              type="button"
              className={cn("schnitt-pill schnitt-shop-action", action.primary && "schnitt-pill--lg")}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </aside>
    </>
  );
}
