import { describe, expect, test } from "bun:test";
import type { JsonRead } from "../pipeline/fetch/readApi";
import { isOnX, tweetAddress, tweetVisibility } from "./tweetVisibility";

const answering = (answer: JsonRead) => () => Promise.resolve(answer);
const TWEET = "https://x.com/someone/status/1234567890";

describe("tweetAddress", () => {
  test("recognizes a post on x.com and twitter.com, with any subdomain and query", () => {
    expect(tweetAddress(TWEET)).toBe("https://twitter.com/someone/status/1234567890");
    expect(tweetAddress("https://mobile.twitter.com/jack/status/20?s=20")).toBe("https://twitter.com/jack/status/20");
  });

  test("is null for anything else", () => {
    expect(tweetAddress("https://x.com/home")).toBeNull();
    expect(tweetAddress("https://x.com/i/article/1813948213460926465")).toBeNull();
    expect(tweetAddress("https://example.com/x.com/someone/status/1")).toBeNull();
  });
});

describe("isOnX", () => {
  test("is true for every page of x.com and twitter.com, and for nothing else", () => {
    expect(isOnX("https://x.com/someone/article/1813948213460926465")).toBe(true);
    expect(isOnX("https://mobile.twitter.com/jack/status/20")).toBe(true);
    expect(isOnX("https://x.com")).toBe(true);
    expect(isOnX("https://notx.com/someone/status/1")).toBe(false);
    expect(isOnX("https://x.com.example.org/someone/status/1")).toBe(false);
    expect(isOnX("https://example.com/?u=https://x.com/a/status/1")).toBe(false);
  });
});

describe("tweetVisibility", () => {
  test("public only when the embed endpoint answers with the post", async () => {
    expect(await tweetVisibility(TWEET, answering({ type: "json", json: { author_url: "https://x.com/someone", html: "<blockquote>" } }))).toBe("public");
  });

  test("a refusal or a missing post is not public", async () => {
    expect(await tweetVisibility(TWEET, answering({ type: "unreadable", reason: "HTTP 403" }))).toBe("not_public");
    expect(await tweetVisibility(TWEET, answering({ type: "unreadable", reason: "HTTP 404" }))).toBe("not_public");
  });

  test("an outage, a rate limit or an odd answer is unknown, never public", async () => {
    expect(await tweetVisibility(TWEET, answering({ type: "unreadable", reason: "HTTP 429" }))).toBe("unknown");
    expect(await tweetVisibility(TWEET, answering({ type: "unreadable", reason: "HTTP 500" }))).toBe("unknown");
    expect(await tweetVisibility(TWEET, answering({ type: "unreadable", reason: "a bot check stopped every request" }))).toBe("unknown");
    expect(await tweetVisibility(TWEET, answering({ type: "json", json: {} }))).toBe("unknown");
    expect(await tweetVisibility(TWEET, answering({ type: "json", json: null }))).toBe("unknown");
  });

  test("asks about the post's own address", async () => {
    let asked = "";
    await tweetVisibility("https://x.com/someone/status/1234567890?s=20", (address) => { asked = address; return Promise.resolve({ type: "unreadable", reason: "HTTP 404" }); });
    expect(asked).toBe("https://publish.x.com/oembed?omit_script=1&url=https%3A%2F%2Ftwitter.com%2Fsomeone%2Fstatus%2F1234567890");
  });
});
