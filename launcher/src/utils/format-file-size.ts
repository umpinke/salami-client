import i18n from "../i18n/i18n";

/** Kommazahl in der Sprache des Launchers: 3,2 auf Deutsch, 3.2 auf Englisch. */
export function formatDecimal(value: number, digits = 1): string {
  return value.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const UNITS = ["B", "KB", "MB", "GB", "TB"];

/**
 * Größe für die Anzeige: „340 MB“, „4,7 MB“, „3,2 GB“; ohne Angabe „—“. Eine Nachkommastelle gibt es ab GB
 * und bei kleinen Werten. `base` 1000 für Angaben, die zu einem USB-Stick passen sollen.
 */
export function formatBytes(bytes: number | null | undefined, base = 1024): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  let unit = 0;
  let value = bytes;
  while (value >= base && unit < UNITS.length - 1) {
    value /= base;
    unit++;
  }
  return `${formatDecimal(value, unit > 0 && (unit > 2 || value < 10) ? 1 : 0)} ${UNITS[unit]}`;
}

export function formatFileSize(bytes?: number): string {
  return bytes ? formatBytes(bytes) : i18n.t("common.unknown_size");
}
