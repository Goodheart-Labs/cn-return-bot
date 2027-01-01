import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { cardSpot, tweetOf, tweetsIn } from "./tweets";

const body = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document;

// The tweets of real pages of x.com are checked every night by the site checks
// (src/site-checks/xChecks.ts). These are written by hand in the shape of X's
// tweets, for cases those pages do not show, such as a quoted tweet, which X
// shows only to a signed-in reader.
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

  test("a phone's page for a signed-out reader, where every link leads to the app", () => {
    const toApp = (html: string) => first(html.replace(/href="([^"]+)"/g, 'href="https://m.x.com$1?launch_app_store=true&ct=engagement_view_post"'));
    expect(tweetOf(toApp(IN_TIMELINE), "https://x.com/home")).toMatchObject({ tweetId: "222", handle: "alice" });
    expect(tweetOf(toApp(ON_OWN_PAGE), "https://x.com/alice/status/222")?.url).toBe("https://x.com/alice/status/222");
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

describe("where our card goes in a tweet", () => {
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
