/* An X tweet the X run handed to Claude (GOO-527, see
 * src/pipeline/orchestration/claudeTweets.ts). The X run leaves the tweet's
 * pipeline_runs row waiting at claude_waiting. The runner screens the tweet's
 * images, starts one Claude, and the Claude answers with `claude-notes x-note`
 * or `x-no-note`. The next X run rates a queued note and submits it.
 *
 * A runner takes a tweet only if its host screens images and the tweet's X
 * account is its notewriter's (tweetRunner.ts). */

import { readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { CLAUDE_CODE_BOT, CLAUDE_TWEET_MAX_WAIT_MINUTES } from "../../pipeline/orchestration/claudeTweets";
import { tellSlack } from "../alerts";
import { CLAUDE_NOTEWRITER } from "../../notewriters/ids";
import { type ImageScreen, imageScreenOn, screenImages } from "../imageScreen";
import { tweetPrompt, tweetSystemFiles } from "../prompts";
import { tweetModel } from "../tweetArms";
import { readTweetNotewriter, tweetsStartedBy, tweetsToTake } from "../tweetRunner";
import { CLAUDE_RUN_TAGS } from "../usageShare";
import { X_SHARES } from "../xShare";
import { failXTweet, markXTweetRunning, openXTweets, xTweetIsOpen, type XTweet } from "../xTweets";
import { type JobKind, mayRetry, STOP_BEFORE_DEADLINE_MS } from "./kind";

/** Tweets in progress at once. The X share of the week (xShare.ts) decides
 *  how many tweets come; this only stops a burst from one X run from starting
 *  all its tweets at the same moment. A tweet's Claude takes about a minute,
 *  so 6 at a time finish the dozen tweets of one X run in a few minutes. */
const MAX_TWEETS_RUNNING = 6;
/** A tweet with less time than this before the X run sweeps it is not
 *  started: its Claude would be stopped before it could answer. */
const MIN_TIME_TO_START_MS = 20 * 60_000;

/** A tweet's Claude must stop before the X run sweeps the tweet as failed. */
export const sweptAt = (tweet: XTweet) => Date.parse(tweet.createdAt) + CLAUDE_TWEET_MAX_WAIT_MINUTES * 60_000;

/** What the image screen said of the tweet's images (GOO-815), or null when
 *  it flagged one: the tweet then fails, and Slack hears of it. When the
 *  screen itself fails, the tweet fails too and the error goes on to the
 *  scheduler. A host without a screen never gets here (waiting), and if it
 *  did, the start throws and the tweet stays for a runner that screens. */
async function screenTweet(tweet: XTweet): Promise<Extract<ImageScreen, { kind: "clear" }> | null> {
  let screen;
  try {
    screen = await screenImages(tweet.input);
  } catch (err) {
    await failXTweet(tweet.runId, `The image screen could not run: ${(err as Error).message}`, "image_screen_failed");
    throw err;
  }
  if (screen.kind === "off") throw new Error("This host has no image screen (ARACHNID_SHIELD_USERNAME), so it starts no Claude on a tweet");
  if (screen.kind === "clear") return screen;
  await failXTweet(tweet.runId, `The image screen flagged an image (${screen.reason}), so no Claude saw this tweet`, "image_flagged");
  await tellSlack(`The image screen stopped X tweet run ${tweet.runId}: ${screen.reason}. No Claude saw it.`);
  return null;
}

/** Claude Code appends one file to the system prompt, so two files are joined
 *  in the run folder. Their text is the same on every run, so the prompt cache
 *  still holds. */
export function systemFile(files: string[], runDir: string): { appendSystemPromptFile?: string } {
  if (files.length === 0) return {};
  if (files.length === 1) return { appendSystemPromptFile: files[0] };
  const joined = path.join(runDir, "system-examples.md");
  writeFileSync(joined, files.map((file) => readFileSync(file, "utf8").trimEnd()).join("\n\n") + "\n");
  return { appendSystemPromptFile: joined };
}

export const tweetJob: JobKind<XTweet> = {
  name: "tweet",
  sessionPrefix: "cn-x-",
  maxRunning: MAX_TWEETS_RUNNING,
  tags: (tweet) => [X_SHARES[tweet.xAccount].tag, CLAUDE_RUN_TAGS.tweet],
  key: (tweet) => tweet.runId,

  /** X tweets are not part of Claude's pace, because the X run already decided
   *  that they go to Claude. */
  async waiting() {
    if (!imageScreenOn()) return [];
    const { waiting } = await openXTweets(CLAUDE_CODE_BOT);
    const owners = new Map<XTweet["xAccount"], string>();
    for (const account of new Set(waiting.map((tweet) => tweet.xAccount))) owners.set(account, await readTweetNotewriter(account));
    return tweetsToTake(waiting, CLAUDE_NOTEWRITER, true, (account) => owners.get(account)!)
      .filter((tweet) => sweptAt(tweet) - STOP_BEFORE_DEADLINE_MS - Date.now() >= MIN_TIME_TO_START_MS);
  },

  async held() {
    return tweetsStartedBy((await openXTweets(CLAUDE_CODE_BOT)).running, CLAUDE_NOTEWRITER);
  },

  async prepare(tweet, runDir, attempt) {
    // The screen's answer is saved on the run, so the database shows whether
    // the host that took a tweet screened its images.
    const screen = attempt === 1 ? await screenTweet(tweet) : undefined;
    if (screen === null) return null;
    await markXTweetRunning(tweet.runId, attempt, screen);
    return {
      prompt: tweetPrompt({ tweet, runDir }),
      command: {
        ...tweetModel(tweet.picks),
        ...systemFile(tweetSystemFiles(tweet.picks), runDir),
      },
    };
  },

  stopAt: (tweet) => sweptAt(tweet) - STOP_BEFORE_DEADLINE_MS,
  ref: (tweet) => ({ pipeline_run_id: tweet.runId }),

  /** A Claude that ended without a note or a no-note gets one more try. The
   *  stage guards in xTweets.ts make sure an answer is never saved twice. */
  async close(tweet, run) {
    console.log(`The Claude on tweet ${tweet.tweetId} ended after ${Math.round((Date.now() - run.startedAt) / 60_000)} minutes`);
    if (!(await xTweetIsOpen(tweet.runId))) return "closed";
    if (mayRetry(run)) return "retry";
    await failXTweet(
      tweet.runId,
      run.timedOut ? `The ${CLAUDE_CODE_BOT} note writer was stopped before the X run's sweep without an answer; see ${run.runDir}` : `The ${CLAUDE_CODE_BOT} note writer exited twice without an answer; see ${run.runDir}`,
    );
    return "closed";
  },
};
