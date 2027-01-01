import { browser } from "#imports";
import { normalizePageUrl } from "@cn/core/pageUrls";
import { isForumPostPage } from "./creatorTarget";
import { pageIsCovered } from "./coveredPages";

// A link post on LessWrong, the Alignment Forum or the EA Forum is a forum post
// that copies an article published elsewhere, usually on Substack. We check the
// original and store its notes under the original's address. The forum page has
// an address of its own, so without help it found no item and the popup said
// "We haven't checked this page yet", while the forum's front page showed the
// original's badge on the post's card (GOO-1030). So a link post whose original
// we have is looked up as that original. The text is the same, so the notes
// anchor on the forum's copy.

/** The address a forum link post copies, read from the line "This is a linkpost
 *  for <link>" that ForumMagnum shows on every link post. Null on any other
 *  page. The popup and the background inject this function into the tab with
 *  scripting.executeScript, which sends only the function's own source. So it
 *  must stay self-contained, without imports or constants outside it. */
export function readLinkPostOriginal(): string | null {
  const LINK_POST_LEAD = "This is a linkpost for";
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (!link.parentElement?.textContent?.trim().startsWith(LINK_POST_LEAD)) continue;
    if (/^https?:$/.test(link.protocol) && link.hostname !== location.hostname) return link.href;
  }
  return null;
}

/** Reads the link post's original out of another tab, for the popup and the
 *  background. Null when the tab cannot be read. */
export async function readLinkPostOriginalInTab(tabId: number): Promise<string | null> {
  try {
    const [result] = await browser.scripting.executeScript({ target: { tabId }, func: readLinkPostOriginal });
    return (result?.result as string | null) ?? null;
  } catch {
    return null;
  }
}

/** How long a content script waits for a forum post to show its link-post line
 *  after a navigation. */
const LINK_POST_WAIT_MS = 5_000;

/** The link post's original, once the page shows the post at `href`. The forum
 *  is a single-page app. When a reader opens a post from the front page, the
 *  navigation event fires before the new post is on screen, so a single read
 *  would see the front page. We watch the page until it is on the post's
 *  address and shows the line. A post that is no link post never shows it, so
 *  that case ends only at the time limit. Callers wait only for a page that has
 *  no notes of its own, so the wait delays nothing a reader sees. */
function waitForLinkPostOriginal(href: string): Promise<string | null> {
  const postPath = new URL(href).pathname;
  const readOnPost = () => (location.pathname === postPath ? readLinkPostOriginal() : null);
  const original = readOnPost();
  if (original) return Promise.resolve(original);
  return new Promise((resolve) => {
    const finish = (result: string | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(result);
    };
    const observer = new MutationObserver(() => {
      const found = readOnPost();
      if (found) finish(found);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => finish(null), LINK_POST_WAIT_MS);
  });
}

/** The covered original of the forum link post at `href`, as the address its
 *  item is stored under. Null when the page is no forum post, when the forum
 *  page has notes of its own, or when we never checked the original. The
 *  covered list decides on the reader's device, so a page that is no link post
 *  to a checked page never causes a backend call. `readOriginal` reads the
 *  original out of the page, in whichever way the caller can reach it. */
async function coveredLinkPostOriginal(
  href: string,
  ownUrl: string,
  covered: string[] | null,
  readOriginal: () => Promise<string | null>,
): Promise<string | null> {
  if (!covered || !isForumPostPage(href) || pageIsCovered(ownUrl, covered)) return null;
  const original = await readOriginal();
  if (!original) return null;
  const originalUrl = normalizePageUrl(original);
  return pageIsCovered(originalUrl, covered) ? originalUrl : null;
}

/** The same for a content script, which reads its own page. */
export function coveredLinkPostOriginalHere(href: string, ownUrl: string, covered: string[] | null): Promise<string | null> {
  return coveredLinkPostOriginal(href, ownUrl, covered, () => waitForLinkPostOriginal(href));
}

/** The same for the popup and the background, which read the tab. */
export function coveredLinkPostOriginalInTab(tabId: number, href: string, ownUrl: string, covered: string[] | null): Promise<string | null> {
  return coveredLinkPostOriginal(href, ownUrl, covered, () => readLinkPostOriginalInTab(tabId));
}
