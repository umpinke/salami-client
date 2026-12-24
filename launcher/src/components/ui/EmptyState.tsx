"use client";

import type React from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";

interface EmptyStateProps {
  icon?: string;
  message: string;
  description?: string;
  className?: string;
  action?: React.ReactNode;
  fullHeight?: boolean;
  compact?: boolean;
  onIconClick?: () => void;
}

/** Leerer Zustand: Symbol, ein Satz, höchstens eine Aktion. Aussehen: `look-empty` in bausteine.css. */
export function EmptyState({
  icon = "solar:info-circle-linear",
  message,
  description,
  className,
  action,
  fullHeight = true,
  compact = false,
  onIconClick,
}: EmptyStateProps) {
  return (
    <div className={cn("look-empty", fullHeight && "h-full w-full", className)} data-compact={compact || undefined}>
      <span className={cn("look-empty-icon", onIconClick && "cursor-pointer")} onClick={onIconClick} aria-hidden="true">
        <Icon icon={icon} />
      </span>
      <p className="look-empty-title">{message}</p>
      {description && <p className="look-empty-text">{description}</p>}
      {action && <div className="look-empty-action">{action}</div>}
    </div>
  );
}
