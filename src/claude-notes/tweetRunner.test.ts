import { describe, expect, test } from "bun:test";
import { secondRunnerTakes, tweetNotewriterFrom, tweetsStartedBy, tweetsToTake } from "./tweetRunner";

const wsdm = { xAccount: "wsdm" as const, startedBy: null };
const stilt = { xAccount: "stilt" as const, startedBy: null };
const owners = (wsdmOwner: string) => (account: string) => (account === "wsdm" ? wsdmOwner : "claude-devbox");

describe("tweetsToTake", () => {
  test("a host without the image screen takes no tweet, even its own account's", () => {
    expect(tweetsToTake([wsdm, stilt], "claude-devbox", false, owners("claude-devbox"))).toEqual([]);
  });

  test("a runner takes only the tweets of the accounts that are its own", () => {
    expect(tweetsToTake([wsdm, stilt], "claude-hq-nathan", true, owners("claude-hq-nathan"))).toEqual([wsdm]);
    expect(tweetsToTake([wsdm, stilt], "claude-devbox", true, owners("claude-hq-nathan"))).toEqual([stilt]);
  });

  test("no tweet is taken by two runners or by none", () => {
    const runners = ["claude-devbox", "claude-hq-nathan"];
    for (const owner of runners) {
      const takers = runners.filter((me) => tweetsToTake([wsdm], me, true, owners(owner)).length > 0);
      expect(takers).toEqual([owner]);
    }
  });
});

describe("tweetNotewriterFrom", () => {
  test("without a stored row the tweets are the devbox runner's", () => {
    expect(tweetNotewriterFrom(null)).toBe("claude-devbox");
    expect(tweetNotewriterFrom(" ")).toBe("claude-devbox");
    expect(tweetNotewriterFrom("claude-hq-nathan")).toBe("claude-hq-nathan");
  });
});

describe("tweetsStartedBy", () => {
  test("a runner picks up only the running tweets it started", () => {
    const mine = { ...wsdm, startedBy: "claude-hq-nathan" };
    const old = { ...wsdm, startedBy: null };
    expect(tweetsStartedBy([mine, old], "claude-hq-nathan")).toEqual([mine]);
    expect(tweetsStartedBy([mine, old], "claude-devbox")).toEqual([old]);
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
