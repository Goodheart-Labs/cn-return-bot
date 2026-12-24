import type { ReviewDraft } from "@cn/core/claudeReview";
import { browserById } from "../../lib/extensionStores";

/* The tweet the local posting tool proposes for a note, in the format Nathan
 * used by hand (PR #528): the claim with the creator's X handle, the note, how
 * many people found it helpful, and the note's link. A reply under it links to
 * the extension. Both texts can be edited before they are sent. The handle is
 * the creator's X account (migration 154). A creator without one is named
 * instead. */

/** Stands in for a creator whose X account nobody has looked up yet. A tweet
 *  that still holds it cannot be sent. */
export const MISSING_HANDLE = "@???";

export const EXTENSION_REPLY = `See notes like this on any article or YouTube video with the Common Notes extension:

Chrome: ${browserById("chrome").store!.url}
Firefox: ${browserById("firefox").store!.url}`;

/** A commonnotes.net link as it goes into a tweet. The pageview event keeps
 *  the query string, so visits from X are counted by `utm_source=x` and the
 *  tweet's note by `utm_content`. */
export function taggedForX(link: string, noteId: string): string {
  const url = new URL(link);
  url.searchParams.set("utm_source", "x");
  url.searchParams.set("utm_campaign", "note");
  url.searchParams.set("utm_content", noteId);
  return url.toString();
}

/** The author of a tweet, read from its address. Null for any other page. */
export function tweetAuthor(postUrl: string): string | null {
  const match = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/\d+(?:[/?#]|$)/i.exec(postUrl);
  return match && match[1]!.toLowerCase() !== "i" ? match[1]! : null;
}

function siteOf(postUrl: string): string {
  try {
    return new URL(postUrl).hostname.replace(/^www\./, "") || "Around the web";
  } catch {
    return "Around the web";
  }
}

/** Who the claim is from. "Around the web" (slug `web`) holds pages by
 *  hundreds of authors under one project, so its project handle is never the
 *  author. A tweet there names its own author. Any other page names the site
 *  and leaves the handle missing, and PostOnX offers no one-click send for a
 *  text that holds MISSING_HANDLE. */
function claimAuthor(draft: ReviewDraft): string {
  if (draft.post.creatorSlug === "web") {
    const author = tweetAuthor(draft.post.url);
    return author ? `@${author}` : `${MISSING_HANDLE} (${siteOf(draft.post.url)})`;
  }
  if (draft.fields.creator_x === "found") return `@${draft.fields.creator_x_handle}`;
  return draft.fields.creator_x === "none" ? draft.post.creator : `${MISSING_HANDLE} (${draft.post.creator})`;
}

/** Helpful votes from readers. Jim's and Nathan's own are left out: the tweet
 *  goes out under Nathan's name and says "people found this helpful". */
function readerHelpfulVotes(draft: ReviewDraft): number {
  const team = [draft.fields.jim_vote, draft.fields.nathan_vote].filter((vote) => vote === "helpful").length;
  return Math.max(0, (draft.fields.helpful_votes as number) - team);
}

export function tweetText(draft: ReviewDraft, noteLink: string): string {
  const who = claimAuthor(draft);
  const helpful = readerHelpfulVotes(draft);
  // Transcripts keep their caption line breaks inside a sentence, which looked broken on X (2026-11-17).
  const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
  return [
    `Claim, from ${who}: "${oneLine(draft.passage)}"`,
    "",
    `Additional context: "${oneLine(draft.note)}"`,
    ...(helpful > 0 ? ["", `${helpful} ${helpful === 1 ? "person" : "people"} found this helpful.`] : []),
    "",
    `Link to note: ${noteLink}`,
  ].join("\n");
}
