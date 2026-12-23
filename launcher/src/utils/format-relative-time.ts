import i18n from "../i18n/i18n";

/**
 * Zeitabstand in der einen Schreibweise des Launchers: „gerade eben“, „vor 5 Min“, „vor 3 Std“, „gestern“,
 * „vor 3 Tagen“, „letzte Woche“, „vor 2 Monaten“. Immer klein, weil er meist mitten im Satz steht.
 */
export function formatRelativeTime(iso: string | null | undefined): string {
  const t = i18n.t.bind(i18n);
  if (!iso) return t("profiles.v3.time.never");

  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return t("profiles.v3.time.never");

  const diffMs = Date.now() - then;
  if (diffMs < 0) return t("profiles.v3.time.justNow");

  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return t("profiles.v3.time.justNow");

  const min = Math.floor(sec / 60);
  if (min < 60) return t("profiles.v3.time.minutesAgo", { count: min });

  const hr = Math.floor(min / 60);
  if (hr < 24) return t("profiles.v3.time.hoursAgo", { count: hr });

  const day = Math.floor(hr / 24);
  if (day === 1) return t("profiles.v3.time.yesterday");
  if (day < 7) return t("profiles.v3.time.daysAgo", { count: day });

  const week = Math.floor(day / 7);
  if (week === 1) return t("profiles.v3.time.lastWeek");
  if (week < 5) return t("profiles.v3.time.weeksAgo", { count: week });

  const month = Math.floor(day / 30);
  if (month === 1) return t("profiles.v3.time.monthAgo");
  if (month < 12) return t("profiles.v3.time.monthsAgo", { count: month });

  const year = Math.floor(day / 365);
  return year === 1
    ? t("profiles.v3.time.yearAgo")
    : t("profiles.v3.time.yearsAgo", { count: year });
}

/** Dauer in der Schreibweise des Launchers: „25 Min“, „3 Std“, „3 Std 25 Min“ (en: „3 h 25 min“). */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(i18n.t("time.hours", { n: hours.toLocaleString(i18n.language) }));
  if (rest > 0 || hours === 0) parts.push(i18n.t("time.minutes", { n: rest }));
  return parts.join(" ");
}

/** Spielzeit (Sekunden) wie `formatDuration`; ohne Spielzeit „—“, unter einer Minute „unter 1 Min“. */
export function formatPlaytime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  return seconds < 60 ? i18n.t("profiles.v3.time.lessThanMinute") : formatDuration(seconds / 60);
}
