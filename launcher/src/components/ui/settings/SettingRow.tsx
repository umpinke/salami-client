"use client";

import type { ReactNode } from "react";
import { cn } from "../../../lib/utils";
import { SimpleTooltip } from "../Tooltip";
import { HelpButton, HelpPanel, useHelp } from "./SettingsHelp";

interface SettingRowProps {
  label: ReactNode;
  description?: ReactNode;
  tooltip?: string;
  /** Ausführliche Erklärung – erscheint nach Klick auf das „?“ neben dem Namen. */
  help?: ReactNode;
  disabled?: boolean;
  vertical?: boolean;
  searchKeywords?: string[];
  className?: string;
  children: ReactNode;
}

export function SettingRow({
  label,
  description,
  tooltip,
  help,
  disabled,
  vertical,
  className,
  children,
}: SettingRowProps) {
  const labelNode = (
    <span className="font-minecraft text-base text-white">{label}</span>
  );

  const helpState = useHelp();
  const helpId = `set-help-${helpState.id}`;

  return (
    <div className={cn("look-set-row py-3 border-b border-white/10 last:border-b-0", className)}>
      <div
        className={cn(
          "flex gap-4",
          vertical ? "flex-col" : "items-center justify-between",
          disabled && "opacity-50",
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {tooltip ? <SimpleTooltip content={tooltip}>{labelNode}</SimpleTooltip> : labelNode}
            {help && <HelpButton open={helpState.open} onClick={helpState.toggle} controls={helpId} />}
          </div>
          {description && (
            <div className="font-minecraft text-xs text-white/50 mt-0.5">
              {description}
            </div>
          )}
        </div>
        <div className={cn(vertical ? "w-full" : "flex-shrink-0")}>{children}</div>
      </div>
      {help && (
        <HelpPanel id={helpId} open={helpState.open}>
          {help}
        </HelpPanel>
      )}
    </div>
  );
}
