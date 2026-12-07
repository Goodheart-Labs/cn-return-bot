import { describe, expect, test } from "bun:test";
import { drawsApi, secondRunnerTakes, tweetApiShareFrom, tweetNotewriterFrom, tweetsToOffer, tweetsToTake } from "./tweetRunner";

/** Run ids are random UUIDs. The draw reads their first 8 hex digits as a
 *  fraction of 2^32, so these two draw about 0.06 and 0.94. */
const LOW_DRAW = "10000000-0000-4000-8000-000000000000";
const HIGH_DRAW = "f0000000-0000-4000-8000-000000000000";

const tweet = (xAccount: "wsdm" | "stilt", runId = LOW_DRAW, returnedFromApi = false) => ({ xAccount, runId, returnedFromApi });
const wsdm = tweet("wsdm");
const stilt = tweet("stilt");
const owners = (wsdmOwner: string) => (account: string) => (account === "wsdm" ? wsdmOwner : "claude-devbox");
const noShare = () => 0;

describe("tweetsToTake", () => {
  test("a host without the image screen takes no tweet, even its own account's", () => {
    expect(tweetsToTake([wsdm, stilt], "claude-devbox", false, owners("claude-devbox"), noShare)).toEqual([]);
  });

  test("a runner takes only the tweets of the accounts that are its own", () => {
    expect(tweetsToTake([wsdm, stilt], "claude-hq-nathan", true, owners("claude-hq-nathan"), noShare)).toEqual([wsdm]);
    expect(tweetsToTake([wsdm, stilt], "claude-devbox", true, owners("claude-hq-nathan"), noShare)).toEqual([stilt]);
  });

  test("no tweet is taken by two runners or by none", () => {
    const runners = ["claude-devbox", "claude-hq-nathan"];
    for (const owner of runners) {
      const takers = runners.filter((me) => tweetsToTake([wsdm], me, true, owners(owner), noShare).length > 0);
      expect(takers).toEqual([owner]);
    }
  });
});

describe("the share of an account's tweets that goes to the X tweet API", () => {
  const wsdmShare = (share: number) => (account: string) => (account === "wsdm" ? share : 0);
  const [wsdmLow, wsdmHigh, stiltLow] = [tweet("wsdm", LOW_DRAW), tweet("wsdm", HIGH_DRAW), tweet("stilt", LOW_DRAW)];
  const waiting = [wsdmLow, wsdmHigh, stiltLow];

  test("without a share the runner takes every tweet of its accounts and offers none", () => {
    expect(tweetsToTake(waiting, "claude-devbox", true, owners("claude-devbox"), noShare)).toEqual(waiting);
    expect(tweetsToOffer(waiting, "claude-devbox", true, owners("claude-devbox"), noShare)).toEqual([]);
  });

  test("the tweets that draw the API are offered, and the runner takes the rest", () => {
    expect(tweetsToOffer(waiting, "claude-devbox", true, owners("claude-devbox"), wsdmShare(0.5))).toEqual([wsdmLow]);
    expect(tweetsToTake(waiting, "claude-devbox", true, owners("claude-devbox"), wsdmShare(0.5))).toEqual([wsdmHigh, stiltLow]);
  });

  test("a tweet the API gave back is the runner's, and is never offered again", () => {
    const returned = tweet("wsdm", LOW_DRAW, true);
    expect(tweetsToOffer([returned], "claude-devbox", true, owners("claude-devbox"), wsdmShare(1))).toEqual([]);
    expect(tweetsToTake([returned], "claude-devbox", true, owners("claude-devbox"), wsdmShare(1))).toEqual([returned]);
  });

  test("only the runner that owns the account offers its tweets, and only with the image screen", () => {
    expect(tweetsToOffer(waiting, "claude-hq-nathan", true, owners("claude-devbox"), wsdmShare(1))).toEqual([]);
    expect(tweetsToOffer(waiting, "claude-devbox", false, owners("claude-devbox"), wsdmShare(1))).toEqual([]);
  });

  test("every tweet is either taken or offered by exactly one runner, whatever the share", () => {
    const runners = ["claude-devbox", "claude-hq-nathan"];
    for (const share of [0, 0.5, 1]) {
      for (const t of waiting) {
        const routes = runners.flatMap((me) => [
          ...tweetsToTake([t], me, true, owners("claude-devbox"), wsdmShare(share)).map(() => `${me} takes`),
          ...tweetsToOffer([t], me, true, owners("claude-devbox"), wsdmShare(share)).map(() => `${me} offers`),
        ]);
        expect(routes).toHaveLength(1);
      }
    }
  });

  test("the draw is the same on every call and follows the share", () => {
    expect(drawsApi(LOW_DRAW, 0.5)).toBe(true);
    expect(drawsApi(LOW_DRAW, 0.5)).toBe(true);
    expect(drawsApi(HIGH_DRAW, 0.5)).toBe(false);
    expect(drawsApi(HIGH_DRAW, 1)).toBe(true);
    expect(drawsApi(LOW_DRAW, 0)).toBe(false);
    const ids = Array.from({ length: 4000 }, () => crypto.randomUUID());
    const share = ids.filter((id) => drawsApi(id, 0.3)).length / ids.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.35);
  });

  test("the stored share is a number from 0 to 1, and a missing row means none", () => {
    expect(tweetApiShareFrom(null)).toBe(0);
    expect(tweetApiShareFrom(" ")).toBe(0);
    expect(tweetApiShareFrom("0.3")).toBe(0.3);
    expect(() => tweetApiShareFrom("30%")).toThrow();
    expect(() => tweetApiShareFrom("1.5")).toThrow();
  });
});

describe("tweetNotewriterFrom", () => {
  test("without a stored row the tweets are the devbox runner's", () => {
    expect(tweetNotewriterFrom(null)).toBe("claude-devbox");
    expect(tweetNotewriterFrom(" ")).toBe("claude-devbox");
    expect(tweetNotewriterFrom("claude-hq-nathan")).toBe("claude-hq-nathan");
  });
});

describe("secondRunnerTakes", () => {
  test("a second runner writes posts only unless CN_X_TWEETS says otherwise", () => {
    expect(secondRunnerTakes(undefined)).toEqual({ tweets: false, posts: true });
    expect(secondRunnerTakes("1")).toEqual({ tweets: true, posts: true });
  });

  test("CN_X_TWEETS=only takes tweets and no Common Notes post", () => {
    expect(secondRunnerTakes("only")).toEqual({ tweets: true, posts: false });
  });
});
