import type React from "react";
import { MiniSlice } from "../../themes/looks/anschnitt/MiniSlice";
import { SURFACE, hexAlpha } from "../ui/design-system";

/**
 * Karten im Shop im Feinkost-Stil (Vorbild: Profil-Kachel): ruhige Fläche mit Haarlinie, beim Hover
 * 2px hoch, Rand und weicher Schein im Akzent. Der Hover läuft über CSS-Variablen, damit die Karten
 * keinen eigenen Zustand brauchen (die Seiten merken sich schon, welche Karte die Vorschau zeigt).
 */
export const SHOP_CARD_CLASS =
  "look-card schnitt-ware border border-[color:var(--shop-line)] transition-[transform,border-color,box-shadow,background-color] duration-200 hover:border-[color:var(--shop-hover)] hover:shadow-[0_10px_24px_-12px_var(--shop-glow)] motion-safe:hover:-translate-y-0.5";

export function shopCardStyle(accent: string, selected = false): React.CSSProperties {
  return {
    "--ware-ring": selected ? "var(--schnitt-gold)" : "transparent",
    "--shop-line": selected ? accent : SURFACE.line,
    "--shop-hover": selected ? accent : hexAlpha(accent, 0.55),
    "--shop-glow": hexAlpha(accent, 0.6),
    backgroundColor: selected ? hexAlpha(accent, 0.1) : SURFACE.base,
    borderRadius: "var(--border-radius)",
  } as React.CSSProperties;
}

/** Bildfeld in den Karten und in der großen Vorschau: etwas dunkler als die Karte. */
export const SHOP_WELL: React.CSSProperties = {
  backgroundColor: "rgba(0, 0, 0, 0.28)",
  borderRadius: "calc(var(--border-radius) * 0.8)",
};

/** Überschrift eines Abschnitts im Shop (Salami-Capes, Deine Capes, Galerie). */
export function ShopHeading({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={`schnitt-shop-heading ${className ?? ""}`}>{children}</h3>;
}

/**
 * Große Vorschau links auf allen Shop-Seiten: Figur bzw. Cape vor einer Salamischeibe, darunter der
 * Text zum gezeigten Eintrag.
 */
export function ShopPreviewCard({
  viewer,
  viewerStyle,
  children,
}: {
  viewer: React.ReactNode;
  viewerStyle?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <div className="schnitt-shop-preview">
      <div className="relative h-[300px] flex-shrink-0" style={viewerStyle}>
        <MiniSlice seed="shop" className="schnitt-shop-slice" />
        <div className="relative h-full w-full overflow-hidden">{viewer}</div>
      </div>
      <div className="pt-4">{children}</div>
    </div>
  );
}
