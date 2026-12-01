import type { WrittenNote } from "../api/fetchNotesWritten";

/** The account's public notes that X rates Not Helpful. The rule is the same
 *  for every note, and no person picks among them: the WSDM Cup bans a person
 *  deleting individual notes (https://wsdmcup2027.github.io/faq.html). */
function notHelpfulNotes(written: WrittenNote[]): WrittenNote[] {
  return written.filter((note) => note.status === "currently_rated_not_helpful");
}

export type DeleteRuleDeps = {
  /** True only while pipeline_state `<account>:delete_not_helpful` is "on". */
  enabled: boolean;
  deleteNote: (noteId: string) => Promise<void>;
  /** Keeps the deleted note's row, marked, so its outcome stays on record. */
  markDeleted: (noteId: string) => Promise<void>;
};

/** Deletes every note X rates Not Helpful, or, while the rule is off, only
 *  says which it would delete. A note X refuses to delete is left for the
 *  next hour and does not stop the others. Returns the ids deleted. */
export async function applyDeleteRule(written: WrittenNote[], deps: DeleteRuleDeps): Promise<string[]> {
  const notes = notHelpfulNotes(written);
  if (!deps.enabled) {
    if (notes.length) console.log(`[x-watch] delete rule is off: it would delete ${notes.length} note(s) rated Not Helpful: ${notes.map((n) => n.id).join(", ")}`);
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
  if (deleted.length) console.log(`[x-watch] deleted ${deleted.length} note(s) rated Not Helpful: ${deleted.join(", ")}`);
  return deleted;
}
