import { beforeEach, expect, test } from "bun:test";
import { fakeBrowser } from "@webext-core/fake-browser";
import { countTweetCheck, getNotedTweetIds, NOTED_TWEET_DAYS, syncNotedTweets, tweetCheckLeft, TWEET_CHECKS_PER_DAY } from "./notedTweets";

beforeEach(() => fakeBrowser.reset());

const now = Date.parse("2026-12-09T12:00:00Z");
const MINUTE = 60_000;

/** A backend that records what it was asked and answers with `ids`. */
function backend(ids: string[] | null) {
  const asked: string[] = [];
  return { asked, fetchSince: async (since: string) => (asked.push(since), ids) };
}

test("a device that never opened x.com downloads nothing", async () => {
  const { asked, fetchSince } = backend(["1"]);
  await syncNotedTweets(fetchSince, { now });
  expect(asked).toEqual([]);
  expect(await getNotedTweetIds()).toBeNull();
});

test("opening x.com fetches the last 90 days, and later ticks only what is new", async () => {
  const first = backend(["1", "2"]);
  await syncNotedTweets(first.fetchSince, { xOpenedNow: true, now });
  expect(first.asked).toEqual([new Date(now - NOTED_TWEET_DAYS * 24 * 60 * MINUTE).toISOString()]);
  expect(await getNotedTweetIds()).toEqual(["1", "2"]);

  const tick = backend(["2", "3"]);
  await syncNotedTweets(tick.fetchSince, { now: now + 5 * MINUTE });
  expect(tick.asked).toEqual([new Date(now - 15 * MINUTE).toISOString()]);
  expect(await getNotedTweetIds()).toEqual(["1", "2", "3"]);

  const nextDay = backend(["3", "4"]);
  await syncNotedTweets(nextDay.fetchSince, { now: now + 24 * 60 * MINUTE });
  expect(await getNotedTweetIds()).toEqual(["3", "4"]);
});

test("several tabs opening x.com within a minute ask once", async () => {
  await syncNotedTweets(backend(["1"]).fetchSince, { xOpenedNow: true, now });
  const second = backend(["2"]);
  await syncNotedTweets(second.fetchSince, { xOpenedNow: true, now: now + 10_000 });
  expect(second.asked).toEqual([]);
});

test("a failed fetch keeps the list and is tried again on the next tick", async () => {
  await syncNotedTweets(backend(["1"]).fetchSince, { xOpenedNow: true, now });
  await syncNotedTweets(backend(null).fetchSince, { now: now + 5 * MINUTE });
  expect(await getNotedTweetIds()).toEqual(["1"]);
  const retry = backend(["2"]);
  await syncNotedTweets(retry.fetchSince, { now: now + 6 * MINUTE });
  expect(retry.asked).toEqual([new Date(now - 15 * MINUTE).toISOString()]);
  expect(await getNotedTweetIds()).toEqual(["1", "2"]);
});

test("a device gets five checks a day and a fresh five the next day", async () => {
  const day = new Date(2026, 11, 9, 23, 0);
  for (let i = 0; i < TWEET_CHECKS_PER_DAY; i++) {
    expect(await tweetCheckLeft(day)).toBe(true);
    await countTweetCheck(day);
  }
  expect(await tweetCheckLeft(day)).toBe(false);
  expect(await tweetCheckLeft(new Date(2026, 11, 10, 0, 5))).toBe(true);
});
