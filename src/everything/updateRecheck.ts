/**
 * Puts checked posts that readers still open back on the post list, to ask
 * what has happened since they were published (migration 221).
 *
 * A post is checked once, within a day of publication, while readers arrive
 * for weeks. cn-walk takes the posts whose check is at least `days` old and
 * that at least `readers` readers opened for the first time in the last 7
 * days (everything_update_recheck_pages), most such readers first, up to
 * `dailyCap` a day. Each is marked (update_recheck_at) and listed as
 * requested, the way recheck.ts lists a page, so only reservations from now
 * on count on it. The Claude note writer sees the mark and looks for
 * developments since publication (updateRecheckSection in
 * src/claude-notes/prompts.ts). A post is taken once.
 *
 * A dry run on 2026-12-11 rechecked 8 such posts: the 3 published 3 weeks or
 * longer before got 4 sound notes, the 5 published within 11 days got none,
 * and a run cost about three times a first check. Hence the age bar and the
 * low cap.
 */

import { setting } from "./demandQueue";
import { countUpdateRechecksSince, fetchUpdateRecheckPages, markItemRequested, markUpdateRecheck, requeueItem } from "./db";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULTS = { readers: 3, days: 14, dailyCap: 5 };

/** Each a variable of cn-walk's environment on the services box. A cap of 0
 *  switches the rule off. */
export function updateRecheckSettings(env: Record<string, string | undefined> = process.env): typeof DEFAULTS {
  return {
    readers: setting(env.EVERYTHING_UPDATE_RECHECK_READERS, DEFAULTS.readers),
    days: setting(env.EVERYTHING_UPDATE_RECHECK_DAYS, DEFAULTS.days),
    dailyCap: setting(env.EVERYTHING_UPDATE_RECHECK_DAILY_CAP, DEFAULTS.dailyCap),
  };
}

/** Lists posts for an update recheck, up to the daily cap. Returns how many. */
export async function queueUpdateRechecks(settings = updateRecheckSettings()): Promise<number> {
  if (settings.dailyCap === 0) return 0;
  const left = settings.dailyCap - (await countUpdateRechecksSince(new Date(Date.now() - DAY_MS)));
  if (left <= 0) return 0;
  let queued = 0;
  for (const page of await fetchUpdateRecheckPages(settings.readers, settings.days, left)) {
    // The mark comes first: it is what the cap counts, and a post that then
    // fails to list is not offered again.
    if (!(await markUpdateRecheck(page.id))) continue;
    await requeueItem(page.id);
    await markItemRequested(page.id);
    queued++;
    console.log(`UPDATE RECHECK · listed again, ${page.readers} new readers in 7 days: ${page.url}`);
  }
  return queued;
}
