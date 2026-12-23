import i18n from '../i18n/index.js';

/** Dutch number formatting for sizes and percentages. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) {
    return `${new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / 1e9)} GB`;
  }
  return `${new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 }).format(bytes / 1e6)} MB`;
}

export function percent(fraction: number): number {
  return Math.round(Math.max(0, Math.min(1, fraction)) * 100);
}

/** "minder dan een minuut", "1 minuut", "14 minuten" (elapsed time only, never a countdown). */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? i18n.t('time.lessThanMinute') : i18n.t('time.minutes', { count: minutes });
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('nl-NL', { dateStyle: 'long' }).format(new Date(iso));
}
