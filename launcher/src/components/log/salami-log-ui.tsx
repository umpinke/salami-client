/**
 * Gemeinsame Bausteine der Salami-Log-Ansichten (Profil-Tab „Logs“ und Log-Fenster):
 * Stufenfilter als Textreiter, Suchfeld mit Trefferzahl, Log-Zeile mit Farbleiste und
 * Zeilennummer, Statuszeile und flache Werkzeugknöpfe – Haarlinien statt Kästen.
 */
import type React from "react";
import { Fragment } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";

export type LevelKey = "ERROR" | "WARN" | "INFO" | "DEBUG" | "TRACE";
export const LEVEL_ORDER: LevelKey[] = ["ERROR", "WARN", "INFO", "DEBUG", "TRACE"];

/** Farbe je Stufe; Fehler und Warnungen färben zusätzlich die Zeile leicht ein. */
export const LEVEL_STYLE: Record<LevelKey, { color: string; rowTint?: string }> = {
  ERROR: { color: "var(--schnitt-fehler)", rowTint: "color-mix(in srgb, var(--schnitt-fehler) 10%, transparent)" },
  WARN: { color: "var(--schnitt-warnung)", rowTint: "color-mix(in srgb, var(--schnitt-warnung) 7%, transparent)" },
  INFO: { color: "var(--schnitt-leise)" },
  DEBUG: { color: "var(--schnitt-matt)" },
  TRACE: { color: "var(--schnitt-matt)" },
};

export type LevelCounts = Partial<Record<LevelKey, number>>;

function isLevelKey(level: string | undefined | null): level is LevelKey {
  return !!level && (LEVEL_ORDER as string[]).includes(level);
}

/** Stufenfilter als Textreiter: aktive Stufen weiß mit Strich in ihrer Farbe, dahinter die Anzahl. */
export function LevelChips({
  enabled,
  counts,
  onToggle,
}: {
  enabled: Partial<Record<LevelKey, boolean>>;
  counts: LevelCounts;
  onToggle: (level: LevelKey) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="schnitt-log-levels">
      {LEVEL_ORDER.map((level) => {
        const active = !!enabled[level];
        const count = counts[level] ?? 0;
        return (
          <button
            key={level}
            type="button"
            onClick={() => onToggle(level)}
            aria-pressed={active}
            title={t(`salami_logs.toggle_${active ? "hide" : "show"}`, { level: t(`salami_logs.level.${level}`) })}
          >
            {t(`salami_logs.level.${level}`)}
            <span style={{ color: active && count > 0 ? LEVEL_STYLE[level].color : undefined }}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Suchfeld mit Trefferzahl und Löschen-Knopf. */
export function LogSearchField({
  value,
  onChange,
  matches,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  matches?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <label
      className={cn(
        "look-input flex h-10 items-center gap-2.5 px-3.5",
        className,
      )}
    >
      <Icon icon="solar:magnifer-linear" className="h-[18px] w-[18px] shrink-0" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("salami_logs.search")}
        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
      />
      {value && (
        <>
          {matches !== undefined && (
            <span className="schnitt-dlg-hint shrink-0 tabular-nums">
              {t("salami_logs.matches", { count: matches })}
            </span>
          )}
          <button
            type="button"
            onClick={() => onChange("")}
            className="schnitt-dlg-link shrink-0"
            aria-label={t("salami_logs.clear_search")}
          >
            <Icon icon="lucide:x" />
          </button>
        </>
      )}
    </label>
  );
}

/** Text mit hervorgehobenen Suchtreffern. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  let hit = lower.indexOf(needle, from);
  while (hit !== -1) {
    if (hit > from) parts.push(<Fragment key={`t${from}`}>{text.slice(from, hit)}</Fragment>);
    parts.push(
      <mark key={`m${hit}`} className="schnitt-log-hit">
        {text.slice(hit, hit + needle.length)}
      </mark>,
    );
    from = hit + needle.length;
    hit = lower.indexOf(needle, from);
  }
  if (from < text.length) parts.push(<Fragment key={`t${from}`}>{text.slice(from)}</Fragment>);
  return <>{parts}</>;
}

/** Eine Log-Zeile: Farbleiste, optional Zeilennummer, Uhrzeit, optional Thread, Nachricht. */
export function LogRowView({
  level,
  timestamp,
  thread,
  message,
  showThread,
  wrap = true,
  query = "",
  selected = false,
  lineNumber,
  rowProps,
}: {
  level?: string | null;
  timestamp?: string | null;
  thread?: string | null;
  message: string;
  showThread: boolean;
  wrap?: boolean;
  query?: string;
  selected?: boolean;
  /** Laufende Nummer am linken Rand (Log-Fenster). */
  lineNumber?: number;
  rowProps?: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>;
}) {
  const style = isLevelKey(level) ? LEVEL_STYLE[level] : null;
  const continuation = !timestamp;
  return (
    <div
      {...rowProps}
      className="schnitt-log-row group flex items-stretch gap-3 pr-3"
      data-selected={selected || undefined}
      style={{ backgroundColor: selected ? undefined : style?.rowTint }}
    >
      <span
        className="w-[3px] shrink-0"
        style={{ backgroundColor: style?.rowTint ? style.color : "transparent" }}
      />
      {lineNumber !== undefined && (
        <span className="w-9 shrink-0 select-none py-[3px] text-right schnitt-log-leise font-mono text-[12px] tabular-nums leading-[1.6]">
          {lineNumber}
        </span>
      )}
      <span className="w-[62px] shrink-0 select-none py-[3px] schnitt-log-leise font-mono text-[12px] tabular-nums leading-[1.6]">
        {timestamp ?? ""}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 py-[3px] font-mono text-[12.5px] leading-[1.55]",
          wrap ? "whitespace-pre-wrap break-words" : "overflow-x-auto whitespace-pre",
          continuation && "schnitt-log-leise pl-4",
          !continuation && "schnitt-log-text",
        )}
      >
        {showThread && thread && !continuation && (
          <span className="schnitt-log-leise mr-2 select-none text-[12px]">{thread} ›</span>
        )}
        <Highlight text={message} query={query} />
      </span>
    </div>
  );
}

/** Flacher Knopf mit Symbol und Text für Log-Werkzeugleisten; `primary` = Hauptaktion in Creme. */
export function LogToolButton({
  icon,
  label,
  onClick,
  disabled,
  busy,
  active,
  primary,
  title,
}: {
  icon: string;
  label?: string;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  active?: boolean;
  primary?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title ?? label}
      aria-label={title ?? label}
      aria-pressed={active}
      className={cn("look-btn h-9 text-sm", label ? "px-3.5" : "w-9 px-0", primary ? "look-btn--primary" : active ? "look-btn--active" : "look-btn--ghost")}
    >
      <Icon icon={busy ? "svg-spinners:ring-resize" : icon} className="h-[18px] w-[18px] shrink-0" />
      {label && <span>{label}</span>}
    </button>
  );
}

/** Zusammenfassung „1.234 Zeilen · 3 Fehler · 12 Warnungen“. */
export function LogSummary({ lines, counts }: { lines: number; counts: LevelCounts }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.language || undefined);
  const errors = counts.ERROR ?? 0;
  const warnings = counts.WARN ?? 0;
  return (
    <div className="schnitt-dlg-hint flex items-center gap-3">
      <span className="tabular-nums">{t("salami_logs.lines", { count: lines, formatted: fmt.format(lines) })}</span>
      {errors > 0 && (
        <span className="flex items-center gap-1.5 tabular-nums">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: LEVEL_STYLE.ERROR.color }} />
          {t("salami_logs.errors", { count: errors })}
        </span>
      )}
      {warnings > 0 && (
        <span className="flex items-center gap-1.5 tabular-nums">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: LEVEL_STYLE.WARN.color }} />
          {t("salami_logs.warnings", { count: warnings })}
        </span>
      )}
    </div>
  );
}

/** Zählt Zeilen je Stufe (nur Zeilen mit eigener Stufe). */
export function countLevels(levels: Iterable<string | undefined | null>): LevelCounts {
  const counts: LevelCounts = {};
  for (const level of levels) {
    if (isLevelKey(level)) counts[level] = (counts[level] ?? 0) + 1;
  }
  return counts;
}

/** Leerer Zustand: Logo oder Symbol, Titel, Hinweis darunter. */
export function LogEmptyState({ icon, title, hint }: { icon?: string; title: string; hint?: string }) {
  return (
    <div className="look-empty h-full">
      {icon ? (
        <span className="look-empty-icon">
          <Icon icon={icon} />
        </span>
      ) : (
        <img src="/salami-logo-64.png" alt="" className="mb-4 h-14 w-14 rounded-full" />
      )}
      <p className="look-empty-title">{title}</p>
      {hint && <p className="look-empty-text">{hint}</p>}
    </div>
  );
}
