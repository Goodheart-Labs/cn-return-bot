import type { WrittenNote } from "../api/fetchNotesWritten";

/** A note's ratings so far, from X's public data. */
export type RatingCounts = { helpful: number; somewhatHelpful: number; notHelpful: number };

/** A note with at least this many ratings, at least this share of them Not
 *  Helpful, and no status from X yet counts as likely to be rated Not Helpful.
 *  On the first account's notes of this shape (2,350, final counts on
 *  2026-12-03) 340 were rated Not Helpful and 2 Helpful. */
export const LIKELY_MIN_RATINGS = 5;
export const LIKELY_NOT_HELPFUL_SHARE = 0.5;

/** The account's public notes that X rates Not Helpful. Both rules here are
 *  the same for every note, and no person picks among them: the WSDM Cup bans
 *  a person deleting individual notes (https://wsdmcup2027.github.io/faq.html). */
export function notHelpfulNotes(written: WrittenNote[]): WrittenNote[] {
  return written.filter((note) => note.status === "currently_rated_not_helpful");
}

/** The account's public notes X has given no status yet whose ratings so far
 *  are mostly Not Helpful. A note without counts is never one. */
export function likelyNotHelpfulNotes(written: WrittenNote[], counts: Map<string, RatingCounts>): WrittenNote[] {
  return written.filter((note) => {
    const c = counts.get(note.id);
    if (note.status !== "needs_more_ratings" || !c) return false;
    const total = c.helpful + c.somewhatHelpful + c.notHelpful;
    return total >= LIKELY_MIN_RATINGS && c.notHelpful / total >= LIKELY_NOT_HELPFUL_SHARE;
  });
}

export type DeleteRuleDeps = {
  /** True only while the rule's pipeline_state key is "on". */
  enabled: boolean;
  deleteNote: (noteId: string) => Promise<void>;
  /** Lists the deleted note, so its outcome stays on record. */
  markDeleted: (noteId: string) => Promise<void>;
};

/** Deletes the notes a rule picked, or, while the rule is off, only says
 *  which it would delete. `what` names the rule in the log, such as "rated
 *  Not Helpful". A note X refuses to delete is left for the next hour and
 *  does not stop the others. Returns the ids deleted. */
export async function applyDeleteRule(notes: WrittenNote[], what: string, deps: DeleteRuleDeps): Promise<string[]> {
  if (!deps.enabled) {
    if (notes.length) console.log(`[x-watch] delete rule is off: it would delete ${notes.length} note(s) ${what}: ${notes.map((n) => n.id).join(", ")}`);
    return [];
  }
  const deleted: string[] = [];
  for (const note of notes) {
    try {
      await deps.deleteNote(note.id);
      await deps.markDeleted(note.id);
      deleted.push(note.id);
    } catch (err) {
      console.error(`[x-watch] could not delete note ${note.id}:`, err instanceof Error ? err.message : err);
    }
  }
  if (deleted.length) console.log(`[x-watch] deleted ${deleted.length} note(s) ${what}: ${deleted.join(", ")}`);
  return deleted;
}
