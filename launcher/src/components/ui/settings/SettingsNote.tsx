import type { ReactNode } from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../../lib/utils";

const ICONS = {
  info: "solar:info-circle-linear",
  warning: "solar:danger-triangle-linear",
  error: "solar:danger-circle-linear",
  success: "solar:check-circle-linear",
};

interface SettingsNoteProps {
  tone?: keyof typeof ICONS;
  title?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** Hinweis zwischen Einstellungen: Symbol und Text, kein Kasten. */
export function SettingsNote({ tone = "info", title, className, children }: SettingsNoteProps) {
  return (
    <div className={cn("look-set-note", className)} data-tone={tone} role={tone === "info" || tone === "success" ? "note" : "alert"}>
      <Icon icon={ICONS[tone]} aria-hidden="true" />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}
