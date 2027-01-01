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
// A tweet's own page and nothing below it, such as /photo/1 or /analytics. The
// one exception is /history: on an edited tweet's own page the time is "Last
// edited …" and links there, and no other link names the tweet.
const TWEET_PATH = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})(?:\/history)?\/?$/;
const ELEMENT_NODE = 1;

/** Where a link leads on x.com. The attribute is a path there. It is a full
 *  address in a saved page, and on a phone for a reader who is signed out,
 *  where every link leads to the app through m.x.com. */
function xPath(link: Element): string {
  return (link.getAttribute("href") ?? "").replace(/^https?:\/\/(?:www\.|mobile\.|m\.)?(?:x|twitter)\.com/, "").replace(/[?#].*$/, "");
}

/** The handle and the id in a link to a tweet, at 1 and 2, or null. */
function tweetPath(link: Element): RegExpMatchArray | null {
  return xPath(link).match(TWEET_PATH);
}

function tweetLinks(article: Element): { handle: string; tweetId: string }[] {
  const links: { handle: string; tweetId: string }[] = [];
  for (const link of article.querySelectorAll("a[href]")) {
    // A quoted tweet drawn as an article of its own answers for itself.
    if (link.closest(TWEET_ARTICLE) !== article) continue;
    const [, handle, tweetId] = tweetPath(link) ?? [];
    if (handle && tweetId) links.push({ handle, tweetId });
  }
  return links;
}

/** The first profile link in the article is the author's: the picture and the
 *  name come before anything the author wrote or quoted. */
function authorHandle(article: Element): string | null {
  for (const link of article.querySelectorAll("a[href]")) {
    const handle = xPath(link).match(/^\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];
    if (handle) return handle.toLowerCase();
  }
  return null;
}

/** The runs of the author's words: every run of text X marks with a writing
 *  direction that is not a link or a button, which leaves out the name, the
 *  handle, the counts and the quoted tweet's header. */
function wordRuns(article: Element): Element[] {
  const runs: Element[] = [];
  for (const run of article.querySelectorAll("[dir]")) {
    if (run.closest(TWEET_ARTICLE) !== article) continue;
    // Only what is inside the tweet counts: a timeline row is itself one link
    // around its tweet, and the page names a writing direction too.
    const control = run.closest("a, button, [role='button'], [role='link']");
    if (control && control !== article && article.contains(control)) continue;
    const outer = run.parentElement?.closest("[dir]");
    if (outer && article.contains(outer)) continue;
    if (run.textContent?.trim()) runs.push(run);
  }
  return runs;
}

/** The author's words, one run a line. */
function tweetText(article: Element): string {
  return wordRuns(article).map((run) => run.textContent!.trim()).join("\n");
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

/** The child of `ancestor` that holds `node`. */
function childHolding(ancestor: Element, node: Element): Element | null {
  let child: Element | null = node;
  while (child && child.parentElement !== ancestor) child = child.parentElement;
  return child;
}

/** The nearest element that holds both. */
function commonAncestor(a: Element, b: Element): Element | null {
  let node: Element | null = a;
  while (node && !node.contains(b)) node = node.parentElement;
  return node;
}

/** Where our card goes in a tweet: where X puts its own Community Notes,
 *  right under what the tweet shows and inside its text column, so the card
 *  lines up with the words. The card goes before the element this returns.
 *
 *  On a tweet's own page the time it was posted follows the words, as a link
 *  to the tweet itself, and X's note box sits just above that line. In a
 *  timeline that link is in the header, above the words, and X's note box
 *  sits just above the row of counts. That row is the tweet's last group: a
 *  video player is a group too, and comes before it. Null when neither is found, for
 *  example in a tweet without words; the card then goes at the tweet's end. */
export function cardSpot(article: Element, tweetId: string): Element | null {
  const own = (el: Element) => el.closest(TWEET_ARTICLE) === article;
  const runs = wordRuns(article);
  const words = runs[0];
  if (!words) return null;
  // One query lists the words, the links and the counts in page order.
  let afterWords = false;
  let postedAt: Element | undefined;
  let counts: Element | undefined;
  for (const el of article.querySelectorAll("[dir], a[href], [role='group']")) {
    if (el === words) afterWords = true;
    else if (!own(el)) continue;
    else if (el.matches("[role='group']")) counts = el;
    // X links a time such as 9:00 in the words to the tweet itself.
    else if (runs.some((run) => run.contains(el))) continue;
    else if (afterWords && !postedAt && el.matches("a[href]") && tweetPath(el)?.[2] === tweetId) postedAt = el;
  }
  const below = postedAt ?? counts;
  if (!below) return null;
  const column = commonAncestor(words, below);
  return column && article.contains(column) ? childHolding(column, below) : null;
}
