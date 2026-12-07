/* Quoted passages that are no longer in their post (GOO-911, migration 210).
 * The daily Spot Changed Quotes job finds them and stores the text around
 * each one, as we stored the post and as it reads now. The runner starts one
 * Claude per waiting passage (jobs/quoteChange.ts), which judges whether the
 * passage was reworded, corrected or removed. The database applies the
 * verdict to the claim. */

import { saysPhrase } from "../everything/changedQuote";
import { fetchAllRows } from "../everything-core/paging";
import { db } from "../serviceDb";

export interface QuoteChange {
  claimId: string;
  oldQuote: string;
  oldText: string;
  newText: string;
  foundAt: string;
  /** The visible notes on the claim. */
  notes: string[];
}

/** The judge's answer, in the shape of QUOTE_CHANGE_VERDICT_SCHEMA. */
export interface QuoteChangeVerdict {
  reasoning: string;
  verdict: "reworded" | "corrected" | "removed";
  now_reads: string;
}

type WaitingRow = {
  claim_id: string;
  old_quote: string;
  old_text: string;
  new_text: string;
  found_at: string;
  everything_claims: { everything_notes: { note: string; status: string }[] } | null;
};

/** The passages waiting for a verdict, the longest waiting first. */
export async function quoteChangesToJudge(): Promise<QuoteChange[]> {
  const rows = await fetchAllRows<WaitingRow>(
    () => db().from("everything_quote_changes").select("claim_id, old_quote, old_text, new_text, found_at, everything_claims(everything_notes(note, status))").is("verdict", null),
    "claim_id",
    { label: "quote changes to judge" },
  );
  return rows
    .map((row) => ({
      claimId: row.claim_id,
      oldQuote: row.old_quote,
      oldText: row.old_text,
      newText: row.new_text,
      foundAt: row.found_at,
      notes: (row.everything_claims?.everything_notes ?? []).filter((n) => n.status !== "hidden").map((n) => n.note),
    }))
    .sort((a, b) => a.foundAt.localeCompare(b.foundAt));
}

export async function quoteChangeJudged(claimId: string): Promise<boolean> {
  const { data, error } = await db().from("everything_quote_changes").select("verdict").eq("claim_id", claimId).single();
  if (error) throw new Error(error.message);
  return data.verdict !== null;
}

/** Whether the answer can be applied. A passage that was reworded or
 *  corrected must be quoted from the post as it reads now, because the
 *  extension finds a passage on the page by its words. */
export function usableVerdict(change: QuoteChange, verdict: QuoteChangeVerdict): boolean {
  if (verdict.verdict === "removed") return true;
  return verdict.now_reads.trim().length > 0 && saysPhrase(change.newText, verdict.now_reads);
}

export async function saveQuoteChangeVerdict(claimId: string, verdict: QuoteChangeVerdict): Promise<void> {
  const nowReads = verdict.verdict === "removed" ? null : verdict.now_reads.trim();
  // The database reads a missing text as a removed passage.
  const { error } = await db().rpc("everything_judge_quote_change", { p_claim_id: claimId, p_verdict: verdict.verdict, p_now_reads: nowReads as string, p_reasoning: verdict.reasoning });
  if (error) throw new Error(error.message);
}
