/* When a post that could not be read gets another attempt. Since the post
 * list (GOO-791) only the intake service's read of a post can fail it, so
 * these rules decide when cn-walk puts such a post back for intake to read
 * again. */

import type { ItemOutcome, RetryableErrorItem } from "./db";
import { SOURCE_UNREACHABLE_TEXT } from "../pipeline/media/youtubeCaptions";

/** How long an errored item rests after its last failure before each repeat
 *  attempt. The retries come 1, 3 and 12 hours after the first attempt. A
 *  video tried within an hour of its upload often has no captions yet. Of 14
 *  such videos that got captions later, 9 had them 3 hours after the first
 *  attempt and 5 only 12 hours after it (GOO-422). The retry after 1 hour was
 *  added on 2026-10-23, so a passing failure delays a new post by an hour
 *  instead of three (GOO-549). */
const RETRY_WAIT_HOURS = [1, 2, 9] as const;

/** How long a post whose source could not be reached rests before its first
 *  and second repeat attempts. Such a failure says nothing about the post: mostly YouTube
 *  asking one proxy address to sign in. In the 7 days to 2026-12-31, 150 of
 *  594 fresh videos failed their first read this way and were first checked a
 *  median 85 minutes after listing, against 10 for the rest; over 14 days 317
 *  of 422 such first failures had no second one. In the 7 days to 2027-01-02,
 *  56 videos failed a second time this way; 34 were read on the next attempt,
 *  which came 2 hours later (first checked a median 134 minutes after that
 *  failure). A source that is down for everyone still gets only a few repeat
 *  reads per pass (failingSources). */
const UNREACHED_WAIT_MINUTES = [10, 30] as const;

/** The last listed attempt closes a young video that still has no captions
 *  (recordUnreadableVideo), so it never comes sooner after the post was
 *  listed than it did when every wait was at least an hour: 0:10 + 2 + 9. */
const LAST_ATTEMPT_MIN_AGE_HOURS = 11;

/** How old an item may be and still get attempts beyond its listed ones
 *  because its source could not be reached. */
const SOURCE_DOWN_RETRY_DAYS = 7;

/** Whether an errored post has rested long enough for another attempt.
 *  `RETRY_WAIT_HOURS[n]` is how long a post retried n times waits after its
 *  last failure; the wait spaces the attempts out, so a cause that lasts a
 *  while, say an exhausted API key, does not burn every retry within minutes.
 *
 *  A post whose last failure was an unreached source waits only
 *  UNREACHED_WAIT_MINUTES the first two times, and is tried beyond the list
 *  too, every time the list's last wait has passed, until it is
 *  SOURCE_DOWN_RETRY_DAYS old. On 2026-11-17 the YouTube proxy ran out of
 *  traffic for more than 20 hours, and 8 of the 20 videos reader demand had
 *  queued spent every attempt on it. */
function dueForRetry(item: Pick<RetryableErrorItem, "retries" | "error" | "processed_at" | "created_at">, now = Date.now()): boolean {
  if (!item.processed_at) return false;
  const restedHours = (now - Date.parse(item.processed_at)) / 3600_000;
  const unreached = item.error?.includes(SOURCE_UNREACHABLE_TEXT) ?? false;
  const unreachedWait = unreached ? UNREACHED_WAIT_MINUTES[item.retries] : undefined;
  if (unreachedWait !== undefined) return restedHours > unreachedWait / 60;
  const ageDays = (now - Date.parse(item.created_at)) / (24 * 3600_000);
  if (item.retries === RETRY_WAIT_HOURS.length - 1 && ageDays * 24 < LAST_ATTEMPT_MIN_AGE_HOURS) return false;
  if (item.retries < RETRY_WAIT_HOURS.length) return restedHours > RETRY_WAIT_HOURS[item.retries]!;
  return unreached && restedHours > RETRY_WAIT_HOURS.at(-1)! && ageDays <= SOURCE_DOWN_RETRY_DAYS;
}

/** The posts due another attempt, fewest attempts first: a failing source
 *  gets only a few repeat reads per pass, and those go to posts still on
 *  their listed attempts before ones tried beyond them. */
export function dueRetries<T extends Parameters<typeof dueForRetry>[0]>(items: T[], now = Date.now()): T[] {
  return items.filter((item) => dueForRetry(item, now)).sort((a, b) => a.retries - b.retries);
}

/** How many repeat attempts an errored item gets before it stays an error a
 *  human has to look at. */
export const MAX_ITEM_RETRIES = RETRY_WAIT_HOURS.length;

/** Which attempt a retry of the item is, for the log: "2/4", "3/4" or "4/4",
 *  and "5, its source was down" for an attempt beyond the listed ones
 *  (dueRetries). */
export const attemptLabel = (item: Pick<RetryableErrorItem, "retries">) =>
  item.retries < MAX_ITEM_RETRIES ? `${item.retries + 2}/${MAX_ITEM_RETRIES + 1}` : `${item.retries + 2}, its source was down`;

/** How far back cn-walk looks to decide that a source is failing. */
export const FAILING_SOURCE_WINDOW_MS = 3600_000;

/** The sources whose posts all failed lately: at least two of a source's
 *  posts failed in the last hour and none was read. On 2026-11-16 YouTube
 *  served no captions, every video failed, and each came back for its three
 *  repeat attempts at once. A failing source gets only a few repeat attempts
 *  per pass, so a source that recovers is found within the hour and its posts
 *  keep their attempts meanwhile. */
export function failingSources(outcomes: ItemOutcome[]): Set<string> {
  const failed = new Map<string, number>();
  for (const o of outcomes) if (o.outcome === "failed") failed.set(o.source, (failed.get(o.source) ?? 0) + 1);
  for (const o of outcomes) if (o.outcome === "read") failed.delete(o.source);
  return new Set([...failed].filter(([, count]) => count >= 2).map(([source]) => source));
}
