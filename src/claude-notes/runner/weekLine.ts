/* The week line: a straight line from 0% at the start of a Claude plan's week
 * to 100% at its reset. With CN_WEEK_LINE=1 the runner starts a Claude only
 * while the plan's weekly usage is under 80% of that line, or under 95% of it
 * in the last 24 hours, so a plan never runs out days before its reset. The
 * fixed weekly stop (planUsage.ts) holds as well. Claudes already at work
 * finish. Nathan set the rule on 2026-12-17: "common notes should also go to
 * 80% on everything and 95% on the last day". It is off unless a runner's
 * environment turns it on. */

import type { UsageReading } from "../usage";

const HOUR_MS = 3600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;
const LAST_DAY_MS = 24 * HOUR_MS;
const SHARE_OF_LINE = 0.8;
const SHARE_OF_LINE_ON_LAST_DAY = 0.95;

/** Anything but 1, 0 or nothing is refused, so a typo cannot leave the line
 *  off unnoticed. */
export function weekLineOn(setting: string | undefined): boolean {
  if (setting === undefined || setting === "" || setting === "0") return false;
  if (setting === "1") return true;
  throw new Error(`CN_WEEK_LINE must be 1 or 0, not ${JSON.stringify(setting)}`);
}

/** The weekly usage, in percent, that the runner must be under to start a
 *  Claude now. After the reset the reading is of the old week, so nothing is
 *  under it until a new one comes. An unreadable reset time gives NaN, which
 *  nothing is under either. */
export function weekLinePercent(weeklyResetsAt: string, now: Date): number {
  const msLeft = new Date(weeklyResetsAt).getTime() - now.getTime();
  if (msLeft < 0) return 0;
  const weekGone = Math.max(0, 1 - msLeft / WEEK_MS);
  return 100 * weekGone * (msLeft <= LAST_DAY_MS ? SHARE_OF_LINE_ON_LAST_DAY : SHARE_OF_LINE);
}

/** Why a reading lets no Claude start, or null when it lets them. */
/** The reading to go on after a failed read of the usage: none once the login
 *  is refused or the last good read is older than `maxAgeMs`, so the runner
 *  starts nothing, as its alerts say (planUsage.ts). */
export function readingAfterFailedRead(last: UsageReading | null, loginRefused: boolean, sinceGoodReadMs: number, maxAgeMs: number): UsageReading | null {
  return loginRefused || sinceGoodReadMs > maxAgeMs ? null : last;
}

export function usageHold(reading: UsageReading | null, now: Date, stopAt: number, lineOn: boolean): string | null {
  if (reading === null) return "the usage is unknown";
  const { weekly, weeklyResetsAt } = reading;
  if (!(weekly < stopAt)) return `the plan is at ${weekly}%`;
  // A week nobody has used yet may have no reset time.
  if (!lineOn || (weekly === 0 && !weeklyResetsAt)) return null;
  if (!weeklyResetsAt) return "the plan's reset time is unknown";
  const limit = weekLinePercent(weeklyResetsAt, now);
  return weekly < limit ? null : `the plan is at ${weekly}%, not under the week line's ${limit.toFixed(1)}%`;
}
