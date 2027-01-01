/* Posts prepared notes on scientific papers whose published data a research
 * integrity group has questioned. The notes are written and checked elsewhere;
 * this puts an approved file of them on the papers' own pages.
 *
 * Usage: bun run src/notewriters/paperNotes.ts <notes.json> [--live]
 *
 * notes.json is an array of PaperNote. Without --live nothing is written: the
 * run only checks every note. The database also refuses a passage that is not in
 * a page it already holds. Running the same file again
 * is safe: a passage that already has a note is left alone.
 *
 * The notes go up as the notewriter `paper-data`, so their votes can be read
 * apart from the others'. It has no program that calls in, so its row is
 * created switched off: that keeps the silence watch from reporting it, and
 * posting through everything_post_note does not need it switched on. */

import { readFileSync } from "fs";
import { canonicalizePageUrl } from "../everything-core/pageUrls";
import { findItemForPageUrl, resolveProjectId } from "../everything/db";
import { db } from "../serviceDb";
import type { NewNote } from "./client";

const NOTEWRITER = "paper-data";
const PROJECT = { slug: "research-papers", displayName: "Research papers" };

export interface PaperNote extends NewNote {
  url: string;
  title: string;
  /** The day the paper came out, as YYYY-MM-DD. It keeps the page off the post
   *  list, which holds what was published in the last days, so the other
   *  notewriters do not check the whole paper. */
  published_at: string;
  /** The page's text, which must hold the passage. */
  text: string;
  /** True once a person has said this note may go up. */
  approved: boolean;
}

/** Words that accuse someone. The groups that found the matches make no claim
 *  about how they came about, so our notes may not either. */
const ACCUSES = /\b(fraud\w*|fabricat\w*|fak(e|ed|es|ing)|falsif\w*|misconduct|made[- ]up|invented|cheat\w*|dishonest\w*|forge|forged|forgery|forging|doctored|fudg\w+|manipulat\w+|plagiari\w+|lied|lying)\b/i;

const squeeze = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** Why the note may not go up, or null. The length rules are the database's
 *  (everything_post_note, migration 184). */
export function refusal(note: PaperNote): string | null {
  if (note.approved !== true) return "not approved";
  if (squeeze(note.passage).length < 20 || note.passage.length > 3000) return "the passage is not 20 to 3000 characters";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(note.published_at) || Date.parse(note.published_at) > Date.now() - 7 * 86_400_000) return "the publication day is missing or within the last week";
  if (!squeeze(note.text).includes(squeeze(note.passage))) return "the passage is not in the page's text";
  if (!note.note.trim() || note.note.length > 1000) return "the note is empty or over 1000 characters";
  const word = [note.note, ...note.sources.map((source) => source.explanation ?? "")].join(" ").match(ACCUSES)?.[0];
  if (word) return `the note says "${word}"`;
  if (!note.sources.length || note.sources.some((source) => !/^https?:\/\/\S+$/.test(source.url))) return "a source is missing or has no web address";
  return null;
}

async function ensureNotewriter(): Promise<void> {
  const row = { id: NOTEWRITER, name: "Paper data check", owner: "Nathan Young", disabled_at: new Date().toISOString(), disabled_reason: "Posts from a file; nothing calls in" };
  const { error } = await db().from("everything_notewriters").upsert(row, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

async function post(note: PaperNote): Promise<string> {
  const url = canonicalizePageUrl(note.url, null);
  let itemId = (await findItemForPageUrl(url))?.id;
  if (!itemId) {
    // "paragraph" keeps the page from counting as checked in full: we looked at
    // one finding, not at the paper.
    const row = { project_id: await resolveProjectId(PROJECT), source: "web", url, title: note.title, full_text: note.text, published_at: note.published_at, checked_scope: "paragraph", status: "done" };
    const inserted = await db().from("everything_items").insert(row).select("id").single();
    if (inserted.error) throw new Error(inserted.error.message);
    itemId = inserted.data.id;
  }
  const { passage, note: text, sources } = note;
  const { data, error } = await db().rpc("everything_post_note", { p_notewriter: NOTEWRITER, p_item: itemId, p_note: { passage, note: text, sources } });
  if (error) throw new Error(error.message);
  return JSON.stringify(data);
}

if (import.meta.main) {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag && flag !== "--live")) throw new Error("Usage: bun run src/notewriters/paperNotes.ts <notes.json> [--live]");
  const live = flag === "--live";
  if (live) await ensureNotewriter();
  for (const note of JSON.parse(readFileSync(file, "utf8")) as PaperNote[]) {
    try {
      const why = refusal(note);
      console.log(`${why ? `LEFT OUT, ${why}` : live ? await post(note) : "passes the checks"} ${note.url}`);
    } catch (error) {
      console.log(`FAILED ${note.url}: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  }
}
