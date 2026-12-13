/* The tags of a Claude run (GOO-612).
 *
 * Every Claude that a runner starts writes one row to everything_claude_runs
 * when it ends (recordClaudeRun in store.ts), with the notewriter whose plan
 * paid for it (GOO-787). The row has tags that say what the run was for.
 *
 * This file once also estimated each tag's share of the plan's week, for the
 * X account's share of the plan. That estimate moved to the wsdm-notewriter
 * repository with the rest of the X notewriter. The X tags stay here, because
 * the database still holds runs that carry them. */

/** A run has one product tag and one tag for its kind. */
export const CLAUDE_RUN_TAGS = {
  commonNotes: "common-notes",
  x: "x",
  /** The WSDM Cup account's tweets (GOO-851). The first account's are `x`. */
  xWsdm: "x-wsdm",
  post: "post",
  tweet: "tweet",
  /** The Pangram judge's runs (GOO-880). They also carry their account's tag. */
  pangram: "pangram",
  judge: "judge",
  reviewAnswer: "review-answer",
  xAccount: "x-account",
  /** The judge of passages that left their post (GOO-911). */
  quoteChange: "quote-change",
} as const;
export type ClaudeRunTag = (typeof CLAUDE_RUN_TAGS)[keyof typeof CLAUDE_RUN_TAGS];
