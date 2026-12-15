import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { parseHTML } from "linkedom";
import { cardSpot, tweetAround, tweetOf, tweetsIn } from "./tweets";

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
  // In a timeline a tweet's own link is in its header, before what it quotes.
  const IN_TIMELINE = `<article>
    <a href="/alice"><img alt="@alice"></a>
    <a href="/alice/status/222">3h</a>
    <div dir="auto"><span>Alice's words</span></div>
    <a href="/bob/status/111"><div dir="auto">Bob's words</div></a>
  </article>`;
  // On its own page the link is under the words, after what it quotes.
  const ON_OWN_PAGE = `<article>
    <a href="/alice"><img alt="@alice"></a>
    <div dir="auto"><span>Alice's words</span></div>
    <a href="/bob/status/111"><div dir="auto">Bob's words</div></a>
    <a href="/alice/status/222">3:41 PM</a>
    <a href="/alice/status/222/photo/1">picture</a>
  </article>`;
  const first = (html: string) => body(html).querySelector("article")!;

  test("the link under the author's own handle wins over the quoted tweet's, in both layouts", () => {
    expect(tweetOf(first(IN_TIMELINE), "https://x.com/home")).toMatchObject({ tweetId: "222", handle: "alice", text: "Alice's words" });
    expect(tweetOf(first(ON_OWN_PAGE), "https://x.com/alice/status/222")?.tweetId).toBe("222");
    // A reply by Alice that quotes the tweet the page is open on is still Alice's reply.
    expect(tweetOf(first(IN_TIMELINE), "https://x.com/bob/status/111")?.tweetId).toBe("222");
  });

  test("an author who quotes themself: the header link in a timeline, the open tweet on its own page", () => {
    const self = (html: string) => first(html.replace("/bob/status/111", "/alice/status/111"));
    expect(tweetOf(self(IN_TIMELINE), "https://x.com/home")?.tweetId).toBe("222");
    expect(tweetOf(self(ON_OWN_PAGE), "https://x.com/alice/status/222")?.tweetId).toBe("222");
  });

  test("an article that links no tweet is none, and a quoted article answers for itself", () => {
    expect(tweetOf(body('<article><a href="/alice">Alice</a><a href="/i/lists/1">a list</a></article>').querySelector("article")!, "https://x.com/home")).toBeNull();
    const nested = body('<article><a href="/alice">A</a><article><a href="/bob">B</a><a href="/bob/status/111">1h</a></article><a href="/alice/status/222">2h</a></article>');
    expect(tweetsIn(nested, "https://x.com/home").map((tweet) => tweet.tweetId)).toEqual(["222", "111"]);
    const words = body('<article><a href="/alice">A</a><a href="/alice/status/222">2h</a><div dir="auto">Outer</div><article><a href="/bob/status/111">1h</a><div dir="auto">Inner</div></article></article>');
    expect(tweetsIn(words, "https://x.com/home").map((tweet) => tweet.text)).toEqual(["Outer", "Inner"]);
  });
});

describe("where our card goes in a saved tweet", () => {
  test("a tweet's own page: just above the line with the time it was posted", () => {
    const document = page("x-status-page.html");
    const [tweet] = tweetsIn(document, "https://x.com/Seanald_Connery/status/2130448337816142177");
    const spot = cardSpot(tweet!.article, tweet!.tweetId)!;
    expect(spot.querySelector('a[href$="/status/2130448337816142177"]')).not.toBeNull();
    expect(spot.textContent).not.toContain(tweet!.text.slice(0, 20));
    expect(spot.querySelector("[role='group']")).toBeNull();
  });

  test("a timeline: just above the row of counts, in the text column", () => {
    const document = page("x-profile-page.html");
    const [tweet] = tweetsIn(document, "https://x.com/NASA");
    const spot = cardSpot(tweet!.article, tweet!.tweetId)!;
    expect(spot.querySelector("[role='group']")).not.toBeNull();
    expect(spot.querySelector("[dir][lang]")).toBeNull();
    expect(spot.parentElement!.querySelector("[data-post-avatar]")).toBeNull();
  });

  test("a timeline tweet with a video: above the counts, not above the player", () => {
    const article = body(`<article><div><a href="/alice"><img alt="@alice"></a><a href="/alice/status/222">3h</a></div><div><div dir="auto">Look at this</div><div id="media"><div role="group" aria-label="Video"></div></div><div id="counts"><div role="group"></div></div></div></article>`).querySelector("article")!;
    expect(cardSpot(article, "222")?.id).toBe("counts");
  });

  test("a time in the words, which X links to the tweet itself, is not the line with the time it was posted", () => {
    const article = body(`<article><a href="/alice"><img alt="@alice"></a><div><div dir="auto" lang="en">Tomorrow at <span><a href="/alice/status/222?t=540">9:00</a></span> AM</div><div id="posted"><a href="/alice/status/222">6:43 PM</a></div><div role="group"></div></div></article>`).querySelector("article")!;
    expect(cardSpot(article, "222")?.id).toBe("posted");
  });

  test("an edited tweet's own page, where the time links to the tweet's history", () => {
    const document = body(`<article><a href="/alice"><img alt="@alice"></a><div><div dir="auto" lang="en">Words</div><div id="posted"><a href="/alice/status/222/history">Last edited 2:04 AM</a></div><div role="group"></div></div></article>`);
    const [tweet] = tweetsIn(document, "https://x.com/alice/status/222");
    expect(tweet?.url).toBe("https://x.com/alice/status/222");
    expect(cardSpot(tweet!.article, "222")?.id).toBe("posted");
  });

  test("a tweet without words has no spot, and the card goes at its end", () => {
    const article = body(`<article><a href="/alice"><img alt="@alice"></a><a href="/alice/status/222">3h</a><div role="group"></div></article>`).querySelector("article")!;
    expect(cardSpot(article, "222")).toBeNull();
  });
});
