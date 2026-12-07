"use client";

import { Children, isValidElement, type ReactNode } from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../../lib/utils";
import { useThemeStore } from "../../../store/useThemeStore";
import { fuzzyMatch, useSettingsSearch } from "./SettingsSearchContext";
import { HelpButton, HelpPanel, useHelp } from "./SettingsHelp";

interface SettingsSectionProps {
  id?: string;
  title: string;
  description?: ReactNode;
  /** Ausführliche Erklärung zum ganzen Abschnitt („?“ neben der Überschrift). */
  help?: ReactNode;
  icon?: string;
  headerActions?: ReactNode;
  keywords?: string[];
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function SettingsSection({
  id,
  title,
  description,
  help,
  icon,
  headerActions,
  keywords,
  children,
  className,
  bodyClassName,
}: SettingsSectionProps) {
  const accentColor = useThemeStore((s) => s.accentColor);
  const query = useSettingsSearch();
  const helpState = useHelp();
  const helpId = `set-section-help-${helpState.id}`;

  let body: ReactNode = children;

  if (query) {
    const sectionHay = [title, ...(keywords ?? [])].join(" ");
    const sectionMatch = fuzzyMatch(sectionHay, query);

    if (!sectionMatch) {
      const kept = Children.toArray(children).filter((child) => {
        if (!isValidElement(child)) return false;
        const p = child.props as { label?: unknown; searchKeywords?: string[] };
        if (typeof p.label !== "string" && !p.searchKeywords) return false;
        const hay = [
          typeof p.label === "string" ? p.label : "",
          ...(p.searchKeywords ?? []),
        ].join(" ");
        return fuzzyMatch(hay, query);
      });
      if (kept.length === 0) return null;
      body = kept;
    }
  }

  return (
    <section id={id} className={cn("look-set-section scroll-mt-4", className)}>
      <div className="look-set-head flex items-center justify-between gap-3 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          {icon && (
            <Icon
              icon={icon}
              className="w-6 h-6 flex-shrink-0"
              style={{ color: accentColor.value }}
            />
          )}
          <h3 className="font-minecraft text-lg leading-none text-white">
            {title}
          </h3>
          {help && <HelpButton open={helpState.open} onClick={helpState.toggle} controls={helpId} />}
        </div>
        {headerActions && <div className="flex-shrink-0">{headerActions}</div>}
      </div>

      {description && (
        <p className="look-set-desc font-minecraft text-xs text-white/45 mt-2">{description}</p>
      )}

      {help && (
        <HelpPanel id={helpId} open={helpState.open}>
          {help}
        </HelpPanel>
      )}

      <div className={cn("look-set-body mt-1", bodyClassName)}>{body}</div>
    </section>
  );
}
