/** The site checks for x.com. X shows a tweet's own page, with its replies,
 *  to a browser without an account, also at the services box's address
 *  (tested 2026-12-17). The checks open the newest tweet our X notewriter
 *  wrote a note on that still needs ratings on X, because the card starts
 *  open on such a note, and one reply to it. On the reply's page X draws the
 *  noted tweet above the reply the way a timeline draws it, with its time in
 *  the header and the row of counts under the words. So one tweet shows both
 *  layouts of the card. Tweets get deleted, so the tweet is looked up afresh
 *  on every run, among the newest ones that still load and have a reply. */
import { parseHTML } from "linkedom";
import type { BrowserContext, Page } from "playwright";
import { getSupabaseClient } from "../api/supabaseClient";
import { tweetsIn } from "../everything-extension/utils/tweets";
import { ourMenuRows, withPage } from "./extensionChecks";
import { must, type SiteCheck } from "./siteCheck";

/** How far back the noted tweets are looked up. Our notewriter writes notes
 *  every day, so the newest are hours old. */
const NOTED_SINCE_DAYS = 30;
const NOTED_TWEETS_ASKED = 100;
/** How many of the newest noted tweets are opened before the checks give up. */
const TWEETS_TRIED = 5;
const TWEET_WAIT_MS = 20_000;
/** On a fresh profile the extension first syncs the list of noted tweets. */
const CARD_WAIT_MS = 45_000;
const POLL_MS = 500;
/** The card and the tweet's words both start at the left edge of the tweet's
 *  text column. A rounding of the layout may part them by a pixel. */
const ALIGNMENT_TOLERANCE_PX = 2;
/** The start of the note's words that the card must show, before any link,
 *  because the card shows links in a readable form. */
const NOTE_START_CHARS = 40;
const CHECK_THIS_POST = "Check this post";
/** X draws a tweet's buttons anew a few times while the page loads, and each
 *  time it takes away what the extension put among them. The extension puts
 *  them back within a second. A menu opened before that has settled went
 *  without our row on 2026-12-17, and the check buttons read at that moment
 *  were missing on 2026-12-17 (GOO-1004). */
const SETTLE_MS = 5000;
/** How long the check buttons may take to come back after X drew the tweets
 *  anew. */
const BUTTON_WAIT_MS = 10_000;

interface NotedTweet {
  tweetId: string;
  note: string;
  /** The tweet's own page, as X names it, with the author's handle. */
  url: string;
  /** The page of a reply to it. */
  replyUrl: string;
}

/** The notes our X notewriter wrote lately that still need ratings on X,
 *  newest tweet first. */
async function notesNeedingRatings(): Promise<{ tweetId: string; note: string }[]> {
  const db = getSupabaseClient();
  const since = new Date(Date.now() - NOTED_SINCE_DAYS * 24 * 3600 * 1000).toISOString();
  const { data: ids, error } = await db.rpc("x_tweet_note_ids", { p_since: since });
  if (error) throw new Error(`x_tweet_note_ids failed: ${error.message}`);
  // A tweet's id grows with its age, so the longest and then largest is the newest.
  const newest = (ids as string[]).sort((a, b) => b.length - a.length || b.localeCompare(a)).slice(0, NOTED_TWEETS_ASKED);
  const { data: notes, error: notesError } = await db.rpc("x_tweet_notes", { p_tweet_ids: newest });
  if (notesError) throw new Error(`x_tweet_notes failed: ${notesError.message}`);
  return (notes as { tweet_id: string; note: string; origin: string; x_status: string | null }[])
    .filter((note) => note.origin === "x" && note.x_status === "NEEDS_MORE_RATINGS")
    .sort((a, b) => newest.indexOf(a.tweet_id) - newest.indexOf(b.tweet_id))
    .map((note) => ({ tweetId: note.tweet_id, note: note.note }));
}

/** The address of the first reply on an open tweet's page, or null. */
function firstReply(page: Page, tweetId: string): Promise<string | null> {
  return page.evaluate((id) => {
    for (const article of [...document.querySelectorAll("article")].slice(1)) {
      const link = [...article.querySelectorAll<HTMLAnchorElement>("a[href*='/status/']")].find((a) => /\/status\/\d+$/.test(a.pathname));
      if (link && !link.pathname.endsWith(`/status/${id}`)) return link.href;
    }
    return null;
  }, tweetId);
}

async function findNotedTweet(context: BrowserContext): Promise<NotedTweet> {
  const tried: string[] = [];
  for (const { tweetId, note } of (await notesNeedingRatings()).slice(0, TWEETS_TRIED)) {
    const found = await withPage(context, `https://x.com/i/status/${tweetId}`, async (page) => {
      const loaded = await page.locator("article").first().waitFor({ timeout: TWEET_WAIT_MS }).then(() => true, () => false);
      if (!loaded) return null;
      // The replies load a moment after the tweet.
      await page.locator("article").nth(1).waitFor({ timeout: TWEET_WAIT_MS }).catch(() => {});
      const replyUrl = await firstReply(page, tweetId);
      return replyUrl ? { tweetId, note, url: page.url(), replyUrl } : null;
    });
    if (found) return found;
    tried.push(tweetId);
  }
  throw new Error(`none of the newest noted tweets loaded with a reply (tried ${tried.join(", ") || "none, the database named no tweet"})`);
}

/** Where our card sits in the tweet that has it, measured in the page. */
interface CardPlace {
  text: string;
  inColumn: boolean;
  /** The element right after the card holds the line with the posting time. */
  postedAtBelow: boolean;
  /** The element right after the card holds the row of counts. */
  countsBelow: boolean;
  /** How far the card's left edge is from the tweet's words' left edge. */
  offsetFromWords: number | null;
}

/** Waits until the card on the tweet shows, and measures where it sits. */
async function waitForCard(page: Page, tweetId: string): Promise<CardPlace> {
  for (let waited = 0; waited < CARD_WAIT_MS; waited += POLL_MS) {
    const place = await page.evaluate((id): CardPlace | null => {
      const host = [...document.querySelectorAll("common-notes-tweet:not([data-empty])")].find((element) =>
        element.closest("article")?.querySelector(`a[href*="/status/${id}"]`),
      );
      const card = host?.shadowRoot?.querySelector<HTMLElement>(".cn-theme-root");
      if (!host || !card?.innerText.trim()) return null;
      const next = host.nextElementSibling;
      const words = host.closest("article")!.querySelector("div[lang]");
      return {
        text: card.innerText,
        inColumn: host.hasAttribute("data-in-column"),
        postedAtBelow: !!next?.querySelector(`a[href$="/status/${id}"]`),
        countsBelow: !!(next?.matches("[role='group']") || next?.querySelector("[role='group']")),
        offsetFromWords: words ? Math.abs(host.getBoundingClientRect().left - words.getBoundingClientRect().left) : null,
      };
    }, tweetId);
    if (place) return place;
    await page.waitForTimeout(POLL_MS);
  }
  throw new Error(`no card showed on the tweet ${tweetId} within ${CARD_WAIT_MS / 1000} seconds`);
}

const squashed = (text: string) => text.replace(/\s+/g, " ").trim();

/** Checks that the card shows the note and lines up with the tweet's words. */
function mustShowNoteInColumn(place: CardPlace, note: string): void {
  const noteStart = squashed(note.split(/https?:\/\//)[0]!).slice(0, NOTE_START_CHARS);
  must(squashed(place.text).includes(noteStart), `the card does not show the note, which starts "${noteStart}". It shows "${squashed(place.text).slice(0, 80)}"`);
  must(place.inColumn, "the card is not in the tweet's text column: cardSpot found no place for it and it went to the tweet's end");
  must(place.offsetFromWords !== null && place.offsetFromWords <= ALIGNMENT_TOLERANCE_PX, `the card starts ${place.offsetFromWords}px away from the tweet's words`);
}

/** The check buttons of the tweets on the open page: for each tweet, whether
 *  it has one and whether it sits just before the tweet's More button. */
function checkButtons(page: Page): Promise<{ hasNote: boolean; buttons: number; beforeMore: boolean }[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("article")].map((article) => {
      const own = (element: Element) => element.closest("article") === article;
      const buttons = [...article.querySelectorAll("[data-cn-check-tweet]")].filter(own);
      return {
        hasNote: !!article.querySelector("common-notes-tweet:not([data-empty])"),
        buttons: buttons.length,
        beforeMore: !!buttons[0]?.nextElementSibling?.matches('button[aria-haspopup="menu"]'),
      };
    }),
  );
}

const rightButtons = (found: { hasNote: boolean; buttons: number; beforeMore: boolean }) =>
  found.hasNote ? found.buttons === 0 : found.buttons === 1 && found.beforeMore;

/** Waits until every tweet on the open page has the check buttons it should,
 *  and returns them as they were last read. */
async function waitForCheckButtons(page: Page): ReturnType<typeof checkButtons> {
  let tweets = await checkButtons(page);
  for (let waited = 0; waited < BUTTON_WAIT_MS && !tweets.every(rightButtons); waited += POLL_MS) {
    await page.waitForTimeout(POLL_MS);
    tweets = await checkButtons(page);
  }
  return tweets;
}

export function xChecks(context: BrowserContext): SiteCheck[] {
  // Every check needs the same tweet, so it is looked up once. A failed
  // lookup is tried again by the next check.
  let lookup: Promise<NotedTweet> | null = null;
  const notedTweet = () => (lookup ??= findNotedTweet(context).catch((err) => ((lookup = null), Promise.reject(err))));

  return [
    {
      site: "X",
      name: "The tweets on a tweet's page are read with their ids and words",
      code: "tweetsIn (src/everything-extension/utils/tweets.ts)",
      run: async () => {
        const tweet = await notedTweet();
        return withPage(context, tweet.url, async (page) => {
          await page.locator("article").nth(1).waitFor({ timeout: TWEET_WAIT_MS });
          const tweets = tweetsIn(parseHTML(await page.content()).document, page.url());
          const own = tweets.find((found) => found.tweetId === tweet.tweetId);
          must(own, `the reader found the tweets ${tweets.map((found) => found.tweetId).join(", ") || "none"}, but not ${tweet.tweetId}`);
          must(new Set(tweets.map((found) => found.tweetId)).size === tweets.length && tweets.length > 1, "the replies were not each read as a tweet of their own");
          const xWords = squashed(await page.locator("article").first().locator("div[lang]").first().innerText());
          must(squashed(own.text).includes(xWords), `the reader read the words "${squashed(own.text).slice(0, 80)}", and X shows "${xWords.slice(0, 80)}"`);
          return `${tweets.length} tweets, @${own.handle} first`;
        });
      },
    },
    {
      site: "X",
      name: "Our card shows on a tweet's own page, just above the line with its posting time, lined up with the words",
      code: "mountTweetCards and cardSpot (src/everything-extension/utils/)",
      run: async () => {
        const tweet = await notedTweet();
        return withPage(context, tweet.url, async (page) => {
          const place = await waitForCard(page, tweet.tweetId);
          mustShowNoteInColumn(place, tweet.note);
          must(place.postedAtBelow, "the card is not just above the line with the tweet's posting time");
          return `on ${tweet.url}`;
        });
      },
    },
    {
      site: "X",
      name: "Our card shows in a timeline, just above the row of counts, lined up with the words",
      code: "mountTweetCards and cardSpot (src/everything-extension/utils/)",
      run: async () => {
        const tweet = await notedTweet();
        return withPage(context, tweet.replyUrl, async (page) => {
          const place = await waitForCard(page, tweet.tweetId);
          mustShowNoteInColumn(place, tweet.note);
          must(place.countsBelow, "the card is not just above the row of counts");
          return `on ${tweet.replyUrl}, above the reply`;
        });
      },
    },
    {
      site: "X",
      name: "Our card shows on a tweet's own page on a phone, where X leads a signed-out reader's links to its app",
      code: "xPath (src/everything-extension/utils/tweets.ts), mountTweetCards and cardSpot",
      run: async () => {
        const tweet = await notedTweet();
        return withPage(context, tweet.url, async (page) => {
          mustShowNoteInColumn(await waitForCard(page, tweet.tweetId), tweet.note);
          return `on ${tweet.url}`;
        }, { phone: true });
      },
    },
    {
      site: "X",
      name: "Every tweet without a note gets a check button just before its More button",
      code: "syncCheckButtons (src/everything-extension/utils/tweetCheckButtons.ts)",
      run: async () => {
        const tweet = await notedTweet();
        return withPage(context, tweet.replyUrl, async (page) => {
          await waitForCard(page, tweet.tweetId);
          await page.waitForTimeout(SETTLE_MS);
          const tweets = await waitForCheckButtons(page);
          const others = tweets.filter((found) => !found.hasNote);
          must(others.length > 0, "the page shows no tweet without a note");
          must(tweets.filter((found) => found.hasNote).every((found) => found.buttons === 0), "the tweet with our note has a check button");
          must(others.every(rightButtons), `of ${others.length} tweets without a note, ${others.filter(rightButtons).length} have one button just before More`);
          return `${others.length} buttons`;
        });
      },
    },
    {
      site: "X",
      name: `A tweet's More menu offers "${CHECK_THIS_POST}", and not on a tweet that has our note`,
      code: "xMenuSite (src/everything-extension/utils/xMenuRows.ts)",
      run: async () => {
        const tweet = await notedTweet();
        return withPage(context, tweet.replyUrl, async (page) => {
          await waitForCard(page, tweet.tweetId);
          await page.waitForTimeout(SETTLE_MS);
          const moreOf = (article: number) => page.locator("article").nth(article).locator('button[aria-haspopup="menu"]').first();
          const notedArticle = (await checkButtons(page)).findIndex((found) => found.hasNote);
          const otherArticle = notedArticle === 0 ? 1 : 0;
          const rows = await ourMenuRows(page, moreOf(otherArticle));
          must(rows.includes(CHECK_THIS_POST), `the menu of a tweet without a note has the rows ${JSON.stringify(rows)}`);
          await page.keyboard.press("Escape");
          const notedRows = await ourMenuRows(page, moreOf(notedArticle));
          must(notedRows.length === 0, `the menu of the tweet with our note has the rows ${JSON.stringify(notedRows)}`);
          return rows.join(", ");
        });
      },
    },
  ];
}
