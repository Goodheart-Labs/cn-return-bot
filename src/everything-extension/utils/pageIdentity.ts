import { normalizePageUrl } from "@cn/core/pageUrls";
import { coveredLinkPostOriginalHere } from "./linkPost";
import { resolveReaderCanonical } from "./readerCanonical";

/** The two addresses a content script knows the page at `href` by.
 *  `ownUrl` is the page's own address in the form items are stored under. A
 *  Substack reader page such as substack.com/home/post/p-<id> gets the post's
 *  own address here. `pageUrl` is where the page's notes live. It is `ownUrl`,
 *  except on a forum link post whose original we checked, where it is the
 *  original's address (linkPost.ts). `covered` is the synced coverage list,
 *  or null before the first sync. */
export async function resolvePageUrls(href: string, covered: string[] | null): Promise<{ ownUrl: string; pageUrl: string }> {
  const readerCanonical = await resolveReaderCanonical(href);
  const ownUrl = readerCanonical ? normalizePageUrl(readerCanonical) : normalizePageUrl(href, document);
  const linkPostOriginal = await coveredLinkPostOriginalHere(href, ownUrl, covered);
  return { ownUrl, pageUrl: linkPostOriginal ?? ownUrl };
}
