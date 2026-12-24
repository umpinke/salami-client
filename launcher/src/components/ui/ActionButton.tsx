"use client";

import React from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";

export type ActionButtonVariant = "primary" | "secondary" | "icon-only" | "destructive" | "text" | "highlight";

export interface ActionButtonProps {
  /** Unique identifier for the button */
  id?: string;
  /** Label text to display */
  label?: string;
  /** Icon to display */
  icon: string;
  /** Button variant/style */
  variant?: ActionButtonVariant;
  /** Optional tooltip text */
  tooltip?: string;
  /** Whether the button is disabled */
  disabled?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Click handler */
  onClick?: (e: React.MouseEvent) => void;
  /** Custom size override */
  size?: "sm" | "md" | "lg";
  /** Additional CSS classes for the icon */
  iconClassName?: string;
}

const SIZES = {
  sm: { box: "h-8 px-3.5 text-[13px]", round: "h-8 w-8", glyph: "h-3.5 w-3.5" },
  md: { box: "h-10 px-[18px] text-[15px]", round: "h-10 w-10", glyph: "h-[18px] w-[18px]" },
  lg: { box: "h-11 px-6 text-base", round: "h-11 w-11", glyph: "h-5 w-5" },
} as const;

/** Knopf der Werkzeugleisten: Symbol, dazu wahlweise Text. Aussehen über `look-btn--*` (bausteine.css). */
export function ActionButton({
  id,
  label,
  icon,
  variant = "secondary",
  tooltip,
  disabled = false,
  className = "",
  onClick,
  size = "md",
  iconClassName = "",
}: ActionButtonProps) {
  const iconOnly = !label || variant === "icon-only";
  const dims = SIZES[size];

  return (
    <button
      id={id}
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      className={cn("look-btn", `look-btn--${variant === "icon-only" ? "secondary" : variant}`, iconOnly ? `look-btn--icon ${dims.round}` : dims.box, className)}
      title={tooltip}
      aria-label={iconOnly ? label ?? tooltip : undefined}
      disabled={disabled}
    >
      <Icon icon={icon} className={cn("flex-shrink-0", dims.glyph, iconClassName)} />
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}
