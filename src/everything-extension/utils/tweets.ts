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

/** The handle and the id in a link to a tweet, at 1 and 2, or null. */
function tweetPath(link: Element): RegExpMatchArray | null {
  // The attribute is a path on x.com, and a full address in a saved page.
  const path = (link.getAttribute("href") ?? "").replace(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com/, "").replace(/[?#].*$/, "");
  return path.match(TWEET_PATH);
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
    const handle = (link.getAttribute("href") ?? "").match(/^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com)?\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];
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

function openTweetId(pageUrl: string): string | undefined {
  try {
    return new URL(pageUrl).pathname.match(/^\/(?:[A-Za-z0-9_]{1,15}|i\/web)\/status\/(\d{1,25})/)?.[1];
  } catch {
    return undefined;
  }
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
  const openId = openTweetId(pageUrl);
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

/** Insert after the post and any note X shows. Only the open post has a
 *  timestamp below its body. Timeline posts and replies have it in the header. */
export function cardSpot(article: Element, tweetId: string, pageUrl: string): Element | null {
  const own = (el: Element) => el.closest(TWEET_ARTICLE) === article;
  const runs = wordRuns(article);
  const open = openTweetId(pageUrl) === tweetId;
  // The header can have its own text before a timeline post's body.
  const words = runs.find((run) => run.hasAttribute("lang")) ?? (open ? runs[0] : runs.at(-1));
  if (!words) return null;

  // The counts are the last group, after any video controls.
  let below = [...article.querySelectorAll("[role='group']")].findLast(own);
  if (open) {
    let afterWords = false;
    for (const el of article.querySelectorAll("[dir], a[href]")) {
      if (el === words) afterWords = true;
      if (!afterWords || !el.matches("a[href]") || !own(el) || tweetPath(el)?.[2] !== tweetId) continue;
      // X also links times in the author's text to the tweet itself.
      if (runs.some((run) => run.contains(el))) continue;
      below = el;
      break;
    }
  }
  if (!below) return null;
  const column = commonAncestor(words, below);
  return column && article.contains(column) ? childHolding(column, below) : null;
}

/** X can insert its own note after the card has already mounted. */
export function placeTweetCard(article: Element, host: Element, tweetId: string, pageUrl: string): void {
  const spot = cardSpot(article, tweetId, pageUrl);
  host.toggleAttribute("data-in-column", !!spot);
  if (spot) {
    if (host.nextElementSibling !== spot) spot.before(host);
  } else if (host.parentElement !== article) {
    article.append(host);
  }
}
