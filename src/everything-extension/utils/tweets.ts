// Finding the tweets on a page of x.com. X renames its classes and test ids
// often, so nothing here reads one. A tweet is an <article>, and it names
// itself through the link to its own page, /<handle>/status/<id>, which every
// layout has had since Twitter began: it is what the timestamp links to.

/** One tweet as it sits on the page. */
export interface TweetOnPage {
  article: Element;
  tweetId: string;
  handle: string;
  /** The address of the tweet's own page, which is what a check of it is
   *  requested and stored under. The database reads the tweet id back out of
   *  it with everything_tweet_id (migration 214). */
  url: string;
  /** The author's words. Empty for a tweet that is only a picture or video. */
  text: string;
}

const TWEET_ARTICLE = "article";
// A tweet's own page and nothing below it, such as /photo/1 or /analytics.
const TWEET_PATH = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})\/?$/;
const ELEMENT_NODE = 1;

function tweetLinks(article: Element): { handle: string; tweetId: string }[] {
  const links: { handle: string; tweetId: string }[] = [];
  for (const link of article.querySelectorAll("a[href]")) {
    // A quoted tweet drawn as an article of its own answers for itself.
    if (link.closest(TWEET_ARTICLE) !== article) continue;
    const href = link.getAttribute("href") ?? "";
    // The attribute is a path on x.com, and a full address in a saved page.
    const path = href.replace(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com/, "").replace(/[?#].*$/, "");
    const [, handle, tweetId] = path.match(TWEET_PATH) ?? [];
    if (handle && tweetId) links.push({ handle, tweetId });
  }
  return links;
}

/** The first profile link in the article is the author's: the picture and the
 *  name come before anything the author wrote or quoted. */
function authorHandle(article: Element): string | null {
  for (const link of article.querySelectorAll("a[href]")) {
    const handle = (link.getAttribute("href") ?? "").match(/^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com)?\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];
    if (handle) return handle.toLowerCase();
  }
  return null;
}

/** The author's words: every run of text X marks with a writing direction
 *  that is not a link or a button, which leaves out the name, the handle, the
 *  counts and the quoted tweet's header. */
function tweetText(article: Element): string {
  const parts: string[] = [];
  for (const run of article.querySelectorAll("[dir]")) {
    if (run.closest(TWEET_ARTICLE) !== article) continue;
    // Only what is inside the tweet counts: a timeline row is itself one link
    // around its tweet, and the page names a writing direction too.
    const control = run.closest("a, button, [role='button'], [role='link']");
    if (control && control !== article && article.contains(control)) continue;
    const outer = run.parentElement?.closest("[dir]");
    if (outer && article.contains(outer)) continue;
    const text = run.textContent?.trim();
    if (text) parts.push(text);
  }
  return parts.join("\n");
}

/** The tweet an article is, or null when it names none. An article can link
 *  more than one tweet, because a quoted tweet may link its own page too.
 *  Only a link under the author's own handle can be the tweet itself. When
 *  the author quotes themself there are two of those: in a timeline the
 *  tweet's own link comes first, in its header, and on the tweet's own page it
 *  comes last, under the words, so there the open tweet is the one. One case
 *  stays wrong: a reply that quotes its own author's tweet, seen on that
 *  quoted tweet's page, is taken for the quoted tweet. */
export function tweetOf(article: Element, pageUrl: string): TweetOnPage | null {
  const links = tweetLinks(article);
  if (!links.length) return null;
  let pagePath = "";
  try {
    pagePath = new URL(pageUrl).pathname;
  } catch {
    // Not an address. No tweet is the open one then.
  }
  const openId = pagePath.match(/^\/[A-Za-z0-9_]{1,15}\/status\/(\d{1,25})/)?.[1];
  const author = authorHandle(article);
  const byAuthor = links.filter((link) => link.handle.toLowerCase() === author);
  const candidates = byAuthor.length ? byAuthor : links;
  const own = candidates.find((link) => link.tweetId === openId) ?? candidates[0]!;
  return { article, tweetId: own.tweetId, handle: own.handle, url: `https://x.com/${own.handle}/status/${own.tweetId}`, text: tweetText(article) };
}

/** Every tweet under `root`, in page order. */
export function tweetsIn(root: ParentNode, pageUrl: string): TweetOnPage[] {
  const tweets: TweetOnPage[] = [];
  for (const article of root.querySelectorAll(TWEET_ARTICLE)) {
    const tweet = tweetOf(article, pageUrl);
    if (tweet) tweets.push(tweet);
  }
  return tweets;
}

/** The tweet an element sits in, such as a tweet's menu button. */
export function tweetAround(element: Element, pageUrl: string): TweetOnPage | null {
  const article = element.nodeType === ELEMENT_NODE ? element.closest(TWEET_ARTICLE) : null;
  return article ? tweetOf(article, pageUrl) : null;
}
