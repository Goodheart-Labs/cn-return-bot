/* A quoted passage that is no longer in its post (GOO-911, see
 * src/everything/spotChangedQuotes.ts). The runner starts one isolated Claude
 * without any tools. It reads the notes and the post around the passage, as
 * we stored it and as it reads now, and answers whether the passage was
 * reworded, corrected or removed. The database applies the answer to the
 * claim (migration 210).
 *
 * The judge opens no image or link, so the image screen is not needed. */

import { QUOTE_CHANGE_VERDICT_SCHEMA, quoteChangePrompt } from "../prompts";
import { type QuoteChange, quoteChangeJudged, quoteChangesToJudge, type QuoteChangeVerdict, saveQuoteChangeVerdict, usableVerdict } from "../quoteChanges";
import { resultEvent } from "../runner/session";
import { CLAUDE_RUN_TAGS } from "../usageShare";
import { type JobKind, mayRetry } from "./kind";

/** Edits are rare and each judge is short, so one at a time is plenty. */
const MAX_JUDGES_RUNNING = 1;
/** A judge has no deadline of its own. One still at work after this long is
 *  stuck. */
const JUDGE_MAX_MS = 20 * 60_000;

export const quoteChangeJob: JobKind<QuoteChange> = {
  name: "quote-change",
  sessionPrefix: "cn-qc-",
  maxRunning: MAX_JUDGES_RUNNING,
  tags: () => [CLAUDE_RUN_TAGS.commonNotes, CLAUDE_RUN_TAGS.quoteChange],
  key: (change) => change.claimId,
  waiting: () => quoteChangesToJudge(),

  async prepare(change) {
    return {
      prompt: quoteChangePrompt(change),
      command: { model: "opus", effort: "high", isolated: { jsonSchema: QUOTE_CHANGE_VERDICT_SCHEMA, tools: { kind: "none" } } },
    };
  },

  stopAt: (_change, startedAt) => startedAt + JUDGE_MAX_MS,
  // The ledger has no column for a claim, and the run folder names it.
  ref: () => null,

  /** Saves the judge's answer. A judge without a usable answer gets one more
   *  try. After that the passage waits for a person or a restart. */
  async close(change, run) {
    if (await quoteChangeJudged(change.claimId)) return "closed";
    const verdict = resultEvent(run.runDir)?.structured_output as QuoteChangeVerdict | undefined;
    if (verdict && usableVerdict(change, verdict)) {
      await saveQuoteChangeVerdict(change.claimId, verdict);
      console.log(`The quote change judge called the passage of claim ${change.claimId} ${verdict.verdict}`);
      return "closed";
    }
    if (mayRetry(run)) return "retry";
    console.error(`Gave up on the quote change of claim ${change.claimId}: no usable answer; see ${run.runDir}`);
    return "gave_up";
  },
};
