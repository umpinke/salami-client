"use client";

import React from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";

export interface CheckboxV2Props {
  /** Whether the checkbox is checked */
  checked: boolean;
  /** Change handler */
  onChange: (checked: boolean) => void;
  /** Whether the checkbox is disabled */
  disabled?: boolean;
  /** Whether the checkbox is in indeterminate state */
  indeterminate?: boolean;
  /** Optional label text */
  label?: string;
  /** Optional tooltip text */
  tooltip?: string;
  /** Custom size */
  size?: "sm" | "md" | "lg";
  /** Additional CSS classes */
  className?: string;
  /** Click handler for the entire component */
  onClick?: (e: React.MouseEvent) => void;
}

/** Kästchen für Listen: Klick und Tasten gelten nur ihm, nicht der Zeile darunter. */
export function CheckboxV2({
  checked,
  onChange,
  disabled = false,
  indeterminate = false,
  label,
  tooltip,
  size = "md",
  className = "",
  onClick,
}: CheckboxV2Props) {
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange(!checked);
    onClick?.(e);
  };

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        role="checkbox"
        aria-checked={indeterminate ? "mixed" : checked}
        aria-label={label ?? tooltip}
        title={tooltip}
        disabled={disabled}
        data-size={size}
        className="schnitt-check"
        onClick={handleClick}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.stopPropagation()}
      >
        {(checked || indeterminate) && <Icon icon={indeterminate ? "mdi:minus" : "mingcute:check-line"} />}
      </button>

      {label && (
        <label
          onClick={handleClick}
          className={cn("select-none text-sm text-white", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:text-white/80")}
        >
          {label}
        </label>
      )}
    </div>
  );
}
