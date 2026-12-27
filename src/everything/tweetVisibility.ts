/** Whether a post on X can be read by anyone. "Check this post" sends a
 *  tweet's words as the reader's own session shows them, which includes the
 *  posts of protected accounts the reader follows. Intake asks X's public
 *  embed endpoint, which needs no login and answers only for posts everyone
 *  can see, before it uses those words (CN-039). */

import { readJsonApi, type JsonRead } from "../pipeline/fetch/readApi";

const OEMBED_URL = "https://publish.x.com/oembed";

export type TweetVisibility = "public" | "not_public" | "unknown";

/** Whether the address is on X at all. The database's rule
 *  (everything_page_checkable) lets two kinds of X page through: a post
 *  (/<handle>/status/<id>) and a long-form article (/<handle>/article/<id>). */
export function isOnX(pageUrl: string): boolean {
  return /^https?:\/\/(?:[a-z]+\.)?(?:x|twitter)\.com(?:[/?#]|$)/i.test(pageUrl);
}

/** The post's address in the form the embed endpoint takes, or null for an
 *  address that is not a post on X. An article has no such address: the
 *  endpoint does not know articles, so nothing can vouch for one. */
export function tweetAddress(pageUrl: string): string | null {
  const match = pageUrl.match(/^https?:\/\/(?:[a-z]+\.)?(?:x|twitter)\.com\/([^/?#]+)\/status\/(\d+)/i);
  return match ? `https://twitter.com/${match[1]}/status/${match[2]}` : null;
}

/** `public` only when the endpoint answers with the post. A refusal (403, as
 *  for a protected account) or a missing post (404) is `not_public`. Anything
 *  else, such as an outage or a rate limit, is `unknown`, and the caller must
 *  not treat that as public. */
export async function tweetVisibility(pageUrl: string, read: (address: string) => Promise<JsonRead> = readJsonApi): Promise<TweetVisibility> {
  const address = tweetAddress(pageUrl);
  if (!address) return "unknown";
  const answer = await read(`${OEMBED_URL}?omit_script=1&url=${encodeURIComponent(address)}`);
  if (answer.type === "json") return typeof (answer.json as { author_url?: unknown } | null)?.author_url === "string" ? "public" : "unknown";
  return /^HTTP 40[34]$/.test(answer.reason) ? "not_public" : "unknown";
}
