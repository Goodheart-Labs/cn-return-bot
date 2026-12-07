/* Which runner takes an X account's tweets, and which tweets a runner takes.
 *
 * Two runners can be up at once: Jim's on the devbox (claude-devbox) and a
 * second one on another Claude plan, such as Nathan's hq. A tweet must get
 * one Claude, on one plan. So each X account's tweets belong to one
 * notewriter, named in pipeline_state under `<account>:tweet_notewriter`.
 * Without that row they belong to RUNNER_NOTEWRITER, as before this switch
 * existed. Moving an account is one row, and so is moving it back:
 *
 *   insert into pipeline_state (key, value) values ('wsdm:tweet_notewriter', 'claude-hq-nathan')
 *     on conflict (key) do update set value = excluded.value, updated_at = now();
 *   delete from pipeline_state where key = 'wsdm:tweet_notewriter';   -- back to the devbox
 *
 * Every runner reads the row on each round, so the old one stops taking new
 * tweets within its next round and finishes the ones it started. A tweet is
 * claimed by the stage guard of markXTweetRunning, so a tweet that both
 * runners see in the same seconds still starts once.
 *
 * X's contest feeds are not filtered for adult or graphic media, so a runner
 * takes tweets only on a host whose image screen is on (imageScreen.ts). A
 * host without the Arachnid Shield login takes none, whatever the row says.
 *
 * The runner that owns an account can also hand a share of its tweets to the
 * X tweet API (GOO-922, apiTweets.ts), where notewriters with their own key,
 * such as Nathan's Claude Code on hq, answer them. The share is the
 * pipeline_state row `<account>:tweet_api_share`, a number from 0 to 1:
 *
 *   insert into pipeline_state (key, value) values ('wsdm:tweet_api_share', '0.3')
 *     on conflict (key) do update set value = excluded.value, updated_at = now();
 *
 * Without the row the share is 0 and nothing goes to the API. Which tweets
 * go is drawn from each tweet's run id, so a tweet draws the same on every
 * round. A tweet the API gave back is the runner's again. */

import type { XAccount } from "../api/xAccount";
import { getSupabaseClient } from "../api/supabaseClient";
import { RUNNER_NOTEWRITER } from "../notewriters/ids";

export const tweetNotewriterKey = (account: XAccount) => `${account}:tweet_notewriter`;

/** The notewriter the stored value names. */
export const tweetNotewriterFrom = (stored: string | null | undefined) => stored?.trim() || RUNNER_NOTEWRITER;

/** The notewriter that takes the account's tweets. A failed read throws: a
 *  runner that guessed could take tweets that are another runner's. */
export async function readTweetNotewriter(account: XAccount): Promise<string> {
  const { data, error } = await getSupabaseClient().from("pipeline_state").select("value").eq("key", tweetNotewriterKey(account)).maybeSingle();
  if (error) throw new Error(`Could not read which runner takes the tweets of X account ${account}: ${error.message}`);
  return tweetNotewriterFrom(data?.value);
}

/** What a second runner (CN_POSTS_ONLY=1) takes, from its CN_X_TWEETS: unset,
 *  Common Notes posts; "1", posts and tweets; "only", tweets and no post, for
 *  a runner on a Claude plan that should pay for an X account and nothing else. */
export function secondRunnerTakes(xTweets: string | undefined): { tweets: boolean; posts: boolean } {
  return { tweets: xTweets === "1" || xTweets === "only", posts: xTweets !== "only" };
}

export const tweetApiShareKey = (account: XAccount) => `${account}:tweet_api_share`;

/** The share the stored value names: 0 without a value. Anything other than
 *  a number from 0 to 1 throws, because a mistyped share must not quietly
 *  send every tweet, or none, to the API. */
export function tweetApiShareFrom(stored: string | null | undefined): number {
  const text = stored?.trim();
  if (!text) return 0;
  const share = Number(text);
  if (!Number.isFinite(share) || share < 0 || share > 1) throw new Error(`${text} is not a share from 0 to 1 of the tweets that go to the X tweet API`);
  return share;
}

/** The share of the account's tweets that goes to the X tweet API. */
export async function readTweetApiShare(account: XAccount): Promise<number> {
  const { data, error } = await getSupabaseClient().from("pipeline_state").select("value").eq("key", tweetApiShareKey(account)).maybeSingle();
  if (error) throw new Error(`Could not read the X tweet API's share of X account ${account}: ${error.message}`);
  return tweetApiShareFrom(data?.value);
}

/** Whether the tweet goes to the X tweet API. Run ids are random UUIDs, so
 *  their first 8 hex digits, read as a fraction, are a fair draw that comes
 *  out the same on every round. */
export function drawsApi(runId: string, share: number): boolean {
  const HEX_DIGITS_DRAWN = 8;
  return parseInt(runId.replace(/-/g, "").slice(0, HEX_DIGITS_DRAWN), 16) / 16 ** HEX_DIGITS_DRAWN < share;
}

type OwnedTweet = { xAccount: XAccount; runId: string; returnedFromApi: boolean };
type Owner = (account: XAccount) => string;
type ApiShare = (account: XAccount) => number;

/** "take": this runner starts a Claude on it. "offer": this runner screens
 *  it and offers it to the X tweet API. "none": it is another runner's, or
 *  this host does not screen images. */
function tweetRoute(tweet: OwnedTweet, me: string, screens: boolean, owner: Owner, apiShare: ApiShare): "take" | "offer" | "none" {
  if (!screens || owner(tweet.xAccount) !== me) return "none";
  return !tweet.returnedFromApi && drawsApi(tweet.runId, apiShare(tweet.xAccount)) ? "offer" : "take";
}

/** The waiting tweets this runner may start: none without the image screen,
 *  and otherwise those of the accounts whose tweets are this notewriter's,
 *  except the ones that go to the X tweet API. */
export function tweetsToTake<T extends OwnedTweet>(waiting: T[], me: string, screens: boolean, owner: Owner, apiShare: ApiShare): T[] {
  return waiting.filter((tweet) => tweetRoute(tweet, me, screens, owner, apiShare) === "take");
}

/** The waiting tweets this runner offers to the X tweet API. */
export function tweetsToOffer<T extends OwnedTweet>(waiting: T[], me: string, screens: boolean, owner: Owner, apiShare: ApiShare): T[] {
  return waiting.filter((tweet) => tweetRoute(tweet, me, screens, owner, apiShare) === "offer");
}

/** Who owns each account of the waiting tweets, and its X tweet API share. */
export async function readTweetRoutes(waiting: OwnedTweet[]): Promise<{ owner: Owner; apiShare: ApiShare }> {
  const accounts = [...new Set(waiting.map((tweet) => tweet.xAccount))];
  const owners = new Map(await Promise.all(accounts.map(async (account) => [account, await readTweetNotewriter(account)] as const)));
  const shares = new Map(await Promise.all(accounts.map(async (account) => [account, await readTweetApiShare(account)] as const)));
  return { owner: (account) => owners.get(account)!, apiShare: (account) => shares.get(account)! };
}
