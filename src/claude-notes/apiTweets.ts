/* The runner's side of the X tweet API (GOO-922, migration 212).
 *
 * A notewriter with its own key, such as Nathan's Claude Code on hq, can
 * answer some of an X account's tweets over the API (docs/notewriter-api.md,
 * "X tweets"). The runner that owns the account (tweetRunner.ts) decides
 * which: the account's share in pipeline_state, drawn per tweet. On every
 * round it
 *   1. tidies the API: a reservation whose deadline passed ends as expired,
 *      and an offer nobody reserved within 20 minutes is given back. Both
 *      tweets come back to this runner, whose own Claude answers them.
 *   2. screens the images of each tweet that draws the API, exactly as it
 *      does before it starts a Claude, and offers the tweet to the API.
 *
 * Screening here, on the host that has the Arachnid Shield login, is what
 * lets a host without it answer tweets: the API lists only tweets whose images
 * were screened. A flagged image fails the tweet as it does for the runner's
 * own Claudes, so no notewriter ever sees it. */

import { CLAUDE_CODE_BOT } from "../pipeline/orchestration/claudeTweets";
import { imageScreenOn } from "./imageScreen";
import { screenTweet } from "./jobs/tweet";
import { CLAUDE_NOTEWRITER } from "../notewriters/ids";
import { readTweetRoutes, tweetsToOffer } from "./tweetRunner";
import { offerXTweetToApi, tidyApiTweets, waitingXTweets, type XTweet } from "./xTweets";

export async function offerTweetsToApi(): Promise<void> {
  if (!imageScreenOn()) return;
  const tidied = await tidyApiTweets();
  if (tidied.expired + tidied.returned > 0) console.log(`The X tweet API gave back ${tidied.expired} tweet(s) whose reservation expired and ${tidied.returned} that nobody reserved`);
  const waiting = await waitingXTweets(CLAUDE_CODE_BOT);
  const { owner, apiShare } = await readTweetRoutes(waiting);
  for (const tweet of tweetsToOffer(waiting, CLAUDE_NOTEWRITER, true, owner, apiShare)) {
    try {
      await offerTweet(tweet);
    } catch (err) {
      // A screen that could not run has already failed the tweet, as it does
      // for the runner's own Claudes, and a tweet swept in the meantime is
      // closed. Either way the next tweet still gets its turn.
      console.error(`X tweet run ${tweet.runId} was not offered to the X tweet API: ${(err as Error).message}`);
    }
  }
}

async function offerTweet(tweet: XTweet): Promise<void> {
  const screen = await screenTweet(tweet);
  if (screen === null) return;
  await offerXTweetToApi(tweet.runId, screen);
  console.log(`Offered tweet ${tweet.tweetId} to the X tweet API`);
}
