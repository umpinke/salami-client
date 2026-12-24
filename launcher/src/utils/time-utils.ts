import i18n from '../i18n/i18n';
import { formatDuration } from './format-relative-time';

/**
 * Replaces raw timestamps embedded in a string with a human-readable, localized form.
 * Detects Unix-ms (13-14 digits), Unix-s (10 digits) and ISO 8601 timestamps and renders
 * them as e.g. "until Jul 15, 2026, 12:34 PM (2 h 30 min left)". Past timestamps older than a
 * year and non-timestamp numbers are left untouched. Reusable for any backend message that
 * embeds a deadline/expiry timestamp (bans, cooldowns, trials, ...).
 */
export function humanizeTimestamps(message: string): string {
  const TIMESTAMP = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})|\b\d{13,14}\b|\b1\d{9}\b/g;

  return message.replace(TIMESTAMP, (match) => {
    let date: Date;
    if (/^\d{13,14}$/.test(match))   date = new Date(Number(match));
    else if (/^\d{10}$/.test(match)) date = new Date(Number(match) * 1000);
    else                             date = new Date(match);

    if (isNaN(date.getTime())) return match;

    const now = Date.now();
    const diff = date.getTime() - now;

    // Reject numbers that resolve to more than 1 year in the past (not a timestamp).
    if (diff < -365 * 86_400_000) return match;

    if (diff > 100 * 365 * 86_400_000) return i18n.t('time.permanent');

    const dateStr = date.toLocaleString(i18n.language, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

    if (diff <= 0) return i18n.t('time.until_expired', { date: dateStr });

    const days = Math.floor(diff / 86_400_000);
    const remaining = days > 0
      ? `${i18n.t('time.days', { count: days })} ${i18n.t('time.hours', { n: Math.floor((diff % 86_400_000) / 3_600_000) })}`
      : formatDuration(diff / 60_000);
    return i18n.t('time.until_remaining', { date: dateStr, remaining });
  });
}
