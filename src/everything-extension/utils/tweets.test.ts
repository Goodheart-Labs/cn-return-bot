import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { parseHTML } from "linkedom";
import { tweetAround, tweetOf, tweetsIn } from "./tweets";

// The two fixtures are the tweets of real pages of x.com, saved on 2026-12-09
// in headless Chromium without an account: a tweet's own page with two
// replies, and two tweets of a profile's timeline. Classes, styles, drawings
// and picture addresses are removed; every element and every other attribute
// is as X sent it. When X changes its markup and the extension stops finding
// tweets, save the page again and make these tests pass.

function page(fixture: string): Document {
  const html = readFileSync(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8");
  // A timeline row is one link around its tweet, and the page names its
  // writing direction, so both are around the saved tweets here too.
  const rows = html.replaceAll("<article>", '<div role="link"><article>').replaceAll("</article>", "</article></div>");
  return parseHTML(`<html dir="ltr"><body>${rows}</body></html>`).document;
}

const body = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document;

describe("the tweets on a saved page of x.com", () => {
  test("a tweet's own page: the tweet and its replies, each with its own id", () => {
    const tweets = tweetsIn(page("x-status-page.html"), "https://x.com/Seanald_Connery/status/2130448337816142177");
    expect(tweets.map((tweet) => tweet.url)).toEqual([
      "https://x.com/Seanald_Connery/status/2130448337816142177",
      "https://x.com/oldskoolnix/status/2130459964191682805",
      "https://x.com/RAVESODA94/status/2130501645264171281",
    ]);
    expect(tweets[1]!.text).toStartWith("Not boiling mercury either");
    expect(tweets[2]!.text).toBe("They sell them new again! on Amazon!");
  });

  test("a timeline: the text keeps the names it mentions and leaves out the header and the counts", () => {
    const tweets = tweetsIn(page("x-profile-page.html"), "https://x.com/NASA");
    expect(tweets.map((tweet) => tweet.tweetId)).toEqual(["2130430880464470440", "2130418116437905665"]);
    expect(tweets[0]!.handle).toBe("NASA");
    expect(tweets[0]!.text).toStartWith("We've signed an agreement with @ASI_spazio to design");
    expect(tweets[0]!.text).not.toContain("Verified");
  });

  test("an element inside a tweet finds its tweet", () => {
    const document = page("x-profile-page.html");
    const menuButton = document.querySelectorAll('button[aria-haspopup="menu"]')[0]!;
    expect(tweetAround(menuButton, "https://x.com/NASA")?.tweetId).toBe("2130430880464470440");
    expect(tweetAround(document.body, "https://x.com/NASA")).toBeNull();
  });
});

// X shows no quoted tweet to a browser without an account, so these three are
// written by hand in the shape of the saved tweets.
describe("a tweet that links more than one tweet", () => {
  const QUOTE = `<article>
    <a href="/alice"><img alt="@alice"></a>
    <a href="/bob/status/111"><div dir="auto">Bob's words</div></a>
    <div dir="auto"><span>Alice's words</span></div>
    <a href="/alice/status/222">3h</a>
    <a href="/alice/status/222/photo/1">picture</a>
  </article>`;

  test("in a timeline the link under the author's own handle wins over the quoted tweet's", () => {
    const tweet = tweetOf(body(QUOTE).querySelector("article")!, "https://x.com/home");
    expect(tweet).toMatchObject({ tweetId: "222", handle: "alice", text: "Alice's words" });
  });

  test("on a tweet's own page the open tweet wins, even when its author quotes themself first", () => {
    const selfQuote = QUOTE.replace("/bob/status/111", "/alice/status/111");
    expect(tweetOf(body(selfQuote).querySelector("article")!, "https://x.com/alice/status/222")?.tweetId).toBe("222");
    expect(tweetOf(body(selfQuote).querySelector("article")!, "https://x.com/home")?.tweetId).toBe("111");
  });

  test("an article that links no tweet is none, and a quoted article answers for itself", () => {
    expect(tweetOf(body('<article><a href="/alice">Alice</a><a href="/i/lists/1">a list</a></article>').querySelector("article")!, "https://x.com/home")).toBeNull();
    const nested = body('<article><a href="/alice">A</a><article><a href="/bob">B</a><a href="/bob/status/111">1h</a></article><a href="/alice/status/222">2h</a></article>');
    expect(tweetsIn(nested, "https://x.com/home").map((tweet) => tweet.tweetId)).toEqual(["222", "111"]);
  });
});
