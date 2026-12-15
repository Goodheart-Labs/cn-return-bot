/** What kind of page a URL points at. Which pages can be checked at all is
 *  decided by the database (fetchPageCheckable in @cn/core/checkablePages).
 *  The creator question lives in creatorTarget.ts. */

/** Substack post pages live under /p/, on subdomains and custom domains alike.
 *  The "we have not checked this yet" overlay only makes sense on a post, not
 *  on a homepage or an archive. */
export function isSubstackPostPage(pageUrl: string): boolean {
  try {
    return new URL(pageUrl).pathname.startsWith("/p/");
  } catch {
    return false;
  }
}

const SUBSTACK_HOST = /(^|\.)substack\.com$/;

/** Whether a page of a Substack creator can be a post. On substack.com and its
 *  subdomains the database's rule already knows every post address, Substack
 *  notes included, so any page there passes this check. A custom-domain Substack is
 *  recognized only through its author feed, so there only a /p/ page passes. */
export function isSubstackCreatorPostPage(pageUrl: string): boolean {
  try {
    return SUBSTACK_HOST.test(new URL(pageUrl).hostname) || isSubstackPostPage(pageUrl);
  } catch {
    return false;
  }
}
