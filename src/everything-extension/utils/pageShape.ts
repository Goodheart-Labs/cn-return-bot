/** What kind of page a URL points at. Which pages can be checked at all is
 *  decided by isCheckablePage in @cn/core/checkablePages. The creator question
 *  lives in creatorTarget.ts. */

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
