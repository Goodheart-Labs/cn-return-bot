/**
 * Submits a note that someone approved in Signal to X.
 *
 * Before each attempt the bot asks X how many notes the account may still
 * submit (fetchWritingQuota.ts). While the answer is 0, the approved note stays
 * queued in the bot's own store, and the engine tries again every 30 seconds.
 * X counts every note of the account, whichever program submitted it, so the
 * bot needs no coordination with other writers of the same account.
 */

import { fetchWritingQuota } from "../api/fetchWritingQuota";
import { submitNote } from "../api/submitNote";
import type { SupabaseLogger } from "../api/supabaseClient";
import type { Post } from "../api/fetchEligiblePosts";
import { joinNoteWithSources } from "../pipeline/utils/noteLength";
import { validateSignalDraft } from "./drafting";
import type { Conversation } from "./store";

export type SubmissionResult =
  | { status: "submitted"; noteId: string }
  /** X's quota had no room, or X refused the note for its daily limit. */
  | { status: "quota_used_up" }
  | { status: "expired"; reason: string }
  | { status: "uncertain"; message: string }
  | { status: "deferred"; message: string }
  | { status: "error"; message: string };

interface SubmissionCallbacks {
  onPrepared?(runId: string): void;
  onSubmitting(): boolean | void;
}

/** How the bot files every note. */
const NOTE_FILING = { classification: "misinformed_or_potentially_misleading", misleading_tags: ["disputed_claim_as_fact"], trustworthy_sources: true };

function approvedNote(conversation: Conversation) {
  const { draft, approval } = conversation;
  const post = conversation.inspection?.post;
  validateSignalDraft(draft);
  if (!post || post.id !== conversation.tweetId || !approval || approval.version !== draft.version
      || approval.text !== joinNoteWithSources(draft.text, draft.sources)) {
    throw new Error("The saved approval does not match this draft.");
  }
  return { draft, approval, post };
}

const warnRecordFailed = (err: unknown) => console.warn("[signal] Could not record the outcome:", err);

/** Timeouts, transport failures and server errors may hide an accepted note. */
function isUncertainSubmissionError(error: unknown): boolean {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status !== "number" || status < 400 || status >= 500 || status === 408;
}

async function quotaHasRoom(): Promise<boolean> {
  const quota = await fetchWritingQuota();
  return quota.can_write_notes && quota.remaining_quota > 0;
}

/** Sends the note to X and records the outcome on its run. A database write
 *  that fails after X accepted the note is only logged, because the note is
 *  on X either way. */
async function sendToX(post: Post, noteText: string, sourceUrl: string, runId: string, logger: SupabaseLogger): Promise<SubmissionResult> {
  let noteId: string | undefined;
  try {
    noteId = (await submitNote(post.id, { ...NOTE_FILING, text: noteText }))?.data?.id;
  } catch (err) {
    return recordRefusal(err, runId, logger);
  }
  if (!noteId) {
    await logger.completePipelineRun(runId, { outcome: "rejected", outcome_reason: "submit_uncertain", final_stage: "submission" }).catch(warnRecordFailed);
    return { status: "uncertain", message: "X returned no note ID; check X before retrying" };
  }
  try {
    // The notes row must exist before pipeline_runs.note_id points at it
    // (migration 035).
    await logger.logNoteSubmission({ note_id: noteId, tweet_id: post.id, note_text: noteText, source_url: sourceUrl, submitted_at: new Date().toISOString() });
    await logger.markCandidateSubmitted(runId, noteId);
  } catch (err) {
    console.error(`[signal] X accepted note ${noteId}, but recording it failed:`, err);
  }
  return { status: "submitted", noteId };
}

async function recordRefusal(err: unknown, runId: string, logger: SupabaseLogger): Promise<SubmissionResult> {
  const response = (err as { response?: { status?: number; data?: unknown } }).response;
  const errorText = (response?.data ? JSON.stringify(response.data) : String((err as Error)?.message ?? err)).slice(0, 500);
  if (isUncertainSubmissionError(err)) {
    await logger.completePipelineRun(runId, { outcome: "rejected", outcome_reason: "submit_uncertain", final_stage: "submission", error_message: errorText }).catch(warnRecordFailed);
    return { status: "uncertain", message: "X submission outcome is uncertain; check X before retrying" };
  }
  if (errorText.toLowerCase().includes("daily limit")) return { status: "quota_used_up" };
  if (response?.status === 404 || errorText.includes("ineligible")) {
    const reason = response?.status === 404 ? "tweet_deleted" : "ineligible";
    await logger.markCandidateExpired(runId, reason).catch(warnRecordFailed);
    return { status: "expired", reason };
  }
  await logger.completePipelineRun(runId, { outcome: "rejected", outcome_reason: "submit_error", final_stage: "submission", error_message: errorText }).catch(warnRecordFailed);
  return { status: "error", message: errorText.slice(0, 200) };
}

/** Retries use the saved approval; no model runs or edits the note here. */
export function createSignalSubmitter(logger: SupabaseLogger) {
  return async (conversation: Conversation, callbacks?: SubmissionCallbacks): Promise<SubmissionResult> => {
    let approved: ReturnType<typeof approvedNote>;
    try { approved = approvedNote(conversation); }
    catch { return { status: "error", message: "The saved approval does not match a valid draft. Nothing was submitted." }; }
    const { draft, approval, post } = approved;

    try {
      if (!(await quotaHasRoom())) return { status: "quota_used_up" };
    } catch {
      return { status: "deferred", message: "Could not read X's writing quota. The approved note will retry." };
    }

    let runId = conversation.submissionRunId;
    const sourceUrl = draft.sources.join(" ");
    try {
      if (!runId) {
        await logger.bulkInsertNewTweets([post]);
        runId = await logger.createPipelineRun({
          tweet_id: conversation.tweetId,
          bot_name: "signal",
          bot_config: { source: "signal", human_approved: true, draft_version: draft.version },
        });
        callbacks?.onPrepared?.(runId);
      }
      await logger.completePipelineRun(runId, {
        outcome: "candidate",
        final_stage: "signal_approved",
        note_text: approval.text,
        source_url: sourceUrl,
        logs: { signal: { draft_version: draft.version, approved_at: new Date(approval.timestamp).toISOString() } },
      });
    } catch {
      return { status: "deferred", message: "Could not save the approved note to the database. It will retry; nothing was submitted." };
    }

    if (callbacks?.onSubmitting() === false) {
      return { status: "deferred", message: "A received message will be handled before this queued submission." };
    }
    return sendToX(post, approval.text, sourceUrl, runId, logger);
  };
}
