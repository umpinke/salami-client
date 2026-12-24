"use client";

import type React from "react";
import { forwardRef } from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../../lib/utils";

/** Kleine Bausteine für Mod-Browser, Mod-Detailseite und Warenkorb. Aussehen: themes/looks/anschnitt/mods.css */

export type KanteTone = "primary" | "secondary" | "danger" | "ghost" | "done";

interface KanteButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: KanteTone;
  size?: "sm" | "md" | "lg";
  icon?: React.ReactNode;
  /** Quadratischer Knopf nur mit Symbol (Text gehört dann in `title`/`aria-label`). */
  iconOnly?: boolean;
  /** Eingeschalteter Zustand eines Umschalt-Knopfs (z. B. Filter offen, im Warenkorb). */
  active?: boolean;
}

const SIZE: Record<NonNullable<KanteButtonProps["size"]>, { text: string; square: string }> = {
  sm: { text: "h-8 px-3 text-sm", square: "h-8 w-8" },
  md: { text: "h-9 px-3.5 text-sm", square: "h-9 w-9" },
  lg: { text: "h-11 px-5 text-base", square: "h-11 w-11" },
};

/** Knopf des Mod-Browsers. Aussehen über `look-btn--*` (themes/looks/anschnitt/bausteine.css). */
export const KanteButton = forwardRef<HTMLButtonElement, KanteButtonProps>(
  ({ tone = "secondary", size = "md", icon, iconOnly, active, className, children, type, ...rest }, ref) => (
    <button
      ref={ref}
      type={type ?? "button"}
      className={cn(
        "look-btn",
        `look-btn--${tone}`,
        active && "look-btn--active",
        iconOnly ? `look-btn--icon ${SIZE[size].square}` : SIZE[size].text,
        className,
      )}
      {...rest}
    >
      {icon}
      {!iconOnly && children}
    </button>
  ),
);
KanteButton.displayName = "KanteButton";

/** Abschnittskopf, rechts Platz für eine Angabe. */
export function SectionHeading({
  children,
  right,
  className,
  size = "md",
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={cn("look-mod-heading", className)} data-size={size}>
      <h3>{children}</h3>
      {right}
    </div>
  );
}

/** Bild eines Projekts oder Profils; ohne Bild steht der Anfangsbuchstabe (oder `fallback`) auf der Fläche. */
export function ModImage({
  src,
  title,
  fallback,
  className,
}: {
  src?: string | null;
  title?: string;
  fallback?: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("look-mod-img", className)}>
      {src ? (
        <img src={src} alt="" loading="lazy" />
      ) : (
        (fallback ?? (String(title ?? "?").trim().charAt(0).toUpperCase() || "?"))
      )}
    </span>
  );
}

/** Gewählter Filter als kleine Pille mit Kreuz; ein Klick entfernt ihn. */
export function RemovableLabel({
  children,
  onRemove,
  removeLabel,
}: {
  children: React.ReactNode;
  onRemove: () => void;
  removeLabel?: string;
}) {
  return (
    <button type="button" onClick={onRemove} aria-label={removeLabel} className="look-label look-filter-chip inline-flex items-center">
      {children}
      <Icon icon="lucide:x" className="h-3.5 w-3.5" />
    </button>
  );
}

/** Eigenschaft in einer Zeile (Loader, Kategorie, Version, „Installiert“): schlichter Text, optional mit Symbol. */
export function Fact({ children, icon, tone, title }: { children: React.ReactNode; icon?: string; tone?: "ok"; title?: string }) {
  return (
    <span className="look-fact" data-tone={tone} title={title}>
      {icon && <Icon icon={icon} />}
      {children}
    </span>
  );
}

const LOADERS = new Set(["fabric", "forge", "neoforge", "quilt", "liteloader", "rift", "modloader", "iris", "optifine", "canvas", "vanilla"]);

/** Modrinth mischt Loader unter die Kategorien – für die Etiketten getrennt halten. */
export function isLoaderTag(tag: string): boolean {
  return LOADERS.has(tag.toLowerCase());
}

const LOADER_NAMES: Record<string, string> = { neoforge: "NeoForge", optifine: "OptiFine", liteloader: "LiteLoader" };

/** „world-generation“ → „World generation“, Loader mit richtigem Namen. Ohne CSS-Großschreibung. */
export function tagLabel(tag: string): string {
  const lower = tag.toLowerCase();
  if (LOADER_NAMES[lower]) return LOADER_NAMES[lower];
  const text = tag.replace(/[-_]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Übersetzungsschlüssel für den Inhaltstyp in der Einzahl („Ressourcenpaket“). */
export function projectTypeKey(type: string | null | undefined): string | null {
  switch ((type ?? "").toLowerCase()) {
    case "mod": return "profiles.content.mod";
    case "modpack": return "profiles.v3.stats.modpack";
    case "resourcepack": return "profiles.content.resourcePack";
    case "shader": return "profiles.content.shaderPack";
    case "datapack": return "profiles.content.dataPack";
    default: return null;
  }
}

const compactFormatters = new Map<string, Intl.NumberFormat>();
/** 286345789 → „286,3 Mio.“ – kurz genug für die Kennzahlenzeile. */
export function compactNumber(value: number, language: string): string {
  let formatter = compactFormatters.get(language);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 });
    } catch {
      formatter = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
    }
    compactFormatters.set(language, formatter);
  }
  return formatter.format(value);
}
