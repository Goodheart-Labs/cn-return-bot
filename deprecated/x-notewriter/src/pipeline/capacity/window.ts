
const MIN_DAYS_OF_DECISIONS = 3;
export const EXPLORE_SHARE = 0.1;

export interface Window {
  cap: number | null;
  capSource: "last_403" | "writing_limit" | "unknown";
  used24h: number;
  remaining: number | null;
}

export function quantileBar(scores: number[], spanDays: number, perDay: number, distinctDays: number): number | null {
  if (distinctDays < MIN_DAYS_OF_DECISIONS || scores.length === 0) return null;
  const want = Math.round(perDay * spanDays);
  if (want <= 0) return Infinity;
  if (want >= scores.length) return -Infinity;
  const sorted = [...scores].sort((a, b) => b - a);
  return sorted[want - 1] ?? null;
}

// Trailing-week bar, never below the trailing-month bar.
export function barWithFloor(
  week: { scores: number[]; spanDays: number; distinctDays: number },
  month: { scores: number[]; spanDays: number; distinctDays: number },
  cap: number,
): number | null {
  const bar7 = quantileBar(week.scores, week.spanDays, cap, week.distinctDays);
  const bar30 = quantileBar(month.scores, month.spanDays, cap, month.distinctDays);
  if (bar7 === null) return bar30;
  if (bar30 === null) return bar7;
  return Math.max(bar7, bar30);
}
