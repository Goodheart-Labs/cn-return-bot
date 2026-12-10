/**
 * Small helpers for describing tweets in logs: a tweet's age and a compact
 * count. The weighted ranking that used to live here served only the July 2026
 * Pangram pre-pass, which GOO-880 replaced.
 */

/** Formats a large number compactly. For example 1234567 becomes "1.2M". */
export function formatCount(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
