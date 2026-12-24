"use client";

import type { ButtonHTMLAttributes } from "react";
import { Icon } from "@iconify/react";

import { Tooltip } from "../ui/Tooltip";
import { cn } from "../../lib/utils";

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: string;
  label: string;
  tone?: "default" | "danger";
  tooltipPosition?: "top" | "bottom";
}

export function ClipIconButton({
  icon,
  label,
  tone = "default",
  tooltipPosition = "bottom",
  className,
  disabled,
  ...rest
}: Props) {
  return (
    <Tooltip content={label} position={tooltipPosition}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        className={cn(
          "look-clip-btn",
          tone === "danger" && "look-clip-btn--danger",
          className,
        )}
        {...rest}
      >
        <Icon icon={icon} className="w-4 h-4" />
      </button>
    </Tooltip>
  );
}
