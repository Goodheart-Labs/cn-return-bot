import { browser } from "#imports";
import { mergeCoveredUrls, parseSyncState, planSync } from "./notedSitesSync";

// The list of tweets that have a note, kept on the device. The content script
// on x.com reads it before it asks for any note, which is the same privacy
// point as the covered-pages list (coveredPages.ts): whether a tweet has a
// note is decided on the reader's own device, so scrolling X sends us nothing
// about the tweets on screen. Only a tweet that is on the list is looked up.
//
// The list is fetched only on a device that has opened x.com at least once,
// so everyone else downloads nothing. It then goes the way of the
// covered-pages sync: the whole list once a day, and on the five-minute tick
// only the tweets noted since the last sync.

export const NOTED_TWEET_IDS_KEY = "cn:notedTweetIds";
const SYNC_STATE_KEY = "cn:notedTweetsSyncState";
const X_OPENED_KEY = "cn:xOpened";
/** The content script on x.com sends this when it starts. It tells the
 *  background that this device uses x.com, which is what makes it keep the
 *  list. */
export const X_OPENED_MESSAGE_TYPE = "cn-x-opened";

const FULL_SYNC_EVERY_MS = 24 * 60 * 60_000;
/** A timeline shows recent tweets, so the list holds the tweets noted in this
 *  many days: 3,800 tweets on 2026-12-09, which makes the list about 80 KB.
 *  An older tweet shows no card. */
export const NOTED_TWEET_DAYS = 90;
/** Ticks closer together than this are one tick, so a burst of tabs opening
 *  x.com asks once. */
const MIN_SYNC_GAP_MS = 60_000;

/** Null means the list has never been synced. */
export async function getNotedTweetIds(): Promise<string[] | null> {
  const stored = (await browser.storage.local.get(NOTED_TWEET_IDS_KEY))[NOTED_TWEET_IDS_KEY];
  return Array.isArray(stored) ? (stored as string[]) : null;
}

/** Called for every tab that opens x.com, and by the background's tick with
 *  `xOpenedNow` false. `force` skips the minimum gap between syncs, for a
 *  check the reader asked for that has just written its notes.
 *  `fetchSince` is fetchNotedTweetIds. A failed fetch leaves the list and the
 *  state alone, so the next tick tries again. */
export async function syncNotedTweets(
  fetchSince: (since: string) => Promise<string[] | null>,
  { xOpenedNow = false, force = false, now = Date.now() }: { xOpenedNow?: boolean; force?: boolean; now?: number } = {},
): Promise<void> {
  const stored = await browser.storage.local.get([X_OPENED_KEY, SYNC_STATE_KEY, NOTED_TWEET_IDS_KEY]);
  if (xOpenedNow && !stored[X_OPENED_KEY]) await browser.storage.local.set({ [X_OPENED_KEY]: true });
  if (!xOpenedNow && !stored[X_OPENED_KEY]) return;
  const cached = Array.isArray(stored[NOTED_TWEET_IDS_KEY]) ? (stored[NOTED_TWEET_IDS_KEY] as string[]) : null;
  const state = parseSyncState(stored[SYNC_STATE_KEY]);
  const plan = planSync(state, cached !== null, now, FULL_SYNC_EVERY_MS);
  if (plan.kind === "delta" && state && cached) {
    if (!force && now - state.lastAt < MIN_SYNC_GAP_MS) return;
    const added = await fetchSince(plan.since);
    if (!added) return;
    const merged = mergeCoveredUrls(cached, added);
    await browser.storage.local.set({ ...(merged ? { [NOTED_TWEET_IDS_KEY]: merged } : {}), [SYNC_STATE_KEY]: { fullAt: state.fullAt, lastAt: now } });
    return;
  }
  const all = await fetchSince(new Date(now - NOTED_TWEET_DAYS * 24 * 60 * 60_000).toISOString());
  if (!all) return;
  await browser.storage.local.set({ [NOTED_TWEET_IDS_KEY]: all, [SYNC_STATE_KEY]: { fullAt: now, lastAt: now } });
}

/** Calls `onChange` with the new list whenever a sync changed it. Returns the
 *  function that stops listening. */
export function onNotedTweetIdsChanged(onChange: (ids: string[]) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    const next = area === "local" ? changes[NOTED_TWEET_IDS_KEY]?.newValue : undefined;
    if (Array.isArray(next)) onChange(next as string[]);
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}

// "Check this post" starts a Claude on our side for every tweet asked, so one
// device gets a few a day. The count lives on the device: a reader who clears
// the extension's storage gets a fresh day, which is fine for a courtesy cap.
// It is not a defence against someone calling the request API directly.

export const TWEET_CHECKS_PER_DAY = 5;
const TWEET_CHECKS_KEY = "cn:tweetChecks";

const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

async function tweetChecksUsed(now: Date): Promise<number> {
  const stored = (await browser.storage.local.get(TWEET_CHECKS_KEY))[TWEET_CHECKS_KEY] as { day?: string; count?: number } | undefined;
  return stored?.day === dayOf(now) && typeof stored.count === "number" ? stored.count : 0;
}

/** Whether the device may ask for another tweet today. The day is the
 *  device's own calendar day. */
export const tweetCheckLeft = async (now = new Date()): Promise<boolean> => (await tweetChecksUsed(now)) < TWEET_CHECKS_PER_DAY;

/** Counts one check, once its request is saved. */
export async function countTweetCheck(now = new Date()): Promise<void> {
  await browser.storage.local.set({ [TWEET_CHECKS_KEY]: { day: dayOf(now), count: (await tweetChecksUsed(now)) + 1 } });
}
