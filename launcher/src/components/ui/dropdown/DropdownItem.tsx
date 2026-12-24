"use client";

import type React from "react";

import { cn } from "../../../lib/utils";

interface DropdownItemProps {
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
  isActive?: boolean;
  icon?: React.ReactNode;
}

export function DropdownItem({
  className,
  children,
  onClick,
  isActive = false,
  icon,
}: DropdownItemProps) {
  return (
    <button type="button" className={cn("look-menu-item", className)} data-active={isActive || undefined} onClick={onClick}>
      {icon && <span className="flex-shrink-0">{icon}</span>}
      <span className="truncate">{children}</span>
    </button>
  );
}
