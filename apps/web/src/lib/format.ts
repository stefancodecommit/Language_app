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
