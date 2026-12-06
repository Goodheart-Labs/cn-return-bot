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
 * host without the Arachnid Shield login takes none, whatever the row says. */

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

type OwnedTweet ={ xAccount: XAccount; startedBy: string | null };

/** The waiting tweets this runner may start: none without the image screen,
 *  and otherwise those of the accounts whose tweets are this notewriter's. */
export function tweetsToTake<T extends OwnedTweet>(waiting: T[], me: string, screens: boolean, owner: (account: XAccount) => string): T[] {
  if (!screens) return [];
  return waiting.filter((tweet) => owner(tweet.xAccount) === me);
}

/** The running tweets this runner started. A tweet from before runs recorded
 *  their runner was started by RUNNER_NOTEWRITER. */
export function tweetsStartedBy<T extends OwnedTweet>(running: T[], me: string): T[] {
  return running.filter((tweet) => (tweet.startedBy ?? RUNNER_NOTEWRITER) === me);
}
