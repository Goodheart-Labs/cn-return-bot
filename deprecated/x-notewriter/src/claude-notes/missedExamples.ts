/* The examples of the claude_x_missed test (2026-12-06): posts of the WSDM Cup
 * feed that our Claude read and declined, where another writer's note on the
 * same post was rated Helpful. Of the 827 posts the account declined before
 * 2026-12-01, 62 (7.5%) carry such a note, about the rate of the posts we did
 * note (5 Helpful of 77); about half of our declines called the post opinion
 * or a joke, and the Helpful notes there add the missing context. The arm on
 * appends this file to the system prompt, after docs/x-note-examples.md.
 *
 * Built by script only, from what the database already holds: the run's saved
 * input and decline reason, and the note Update Note Feedback saved from X's
 * public data in competing_notes. Rebuild it weekly:
 *
 *   CN_SUPABASE_READONLY_DB_URL=postgres://... bun run claude-notes x-missed-examples */

import { writeFileSync } from "node:fs";
import * as path from "node:path";

export const MISSED_EXAMPLES_PATH = path.resolve(import.meta.dir, "../../docs/x-missed-examples.md");
/** Video descriptions can run to 7,000 characters; the post itself comes first. */
const MAX_INPUT_CHARS = 3000;

export interface MissedExample {
  tweetId: string;
  readAt: Date;
  input: string;
  ourReason: string;
  helpfulNote: string;
}

const ENTITIES: Record<string, string> = { "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&apos;": "'" };
const decodeEntities = (text: string) => text.replace(/&(quot|amp|lt|gt|#39|apos);/g, (e) => ENTITIES[e]!);

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}\n\n[cut here: the rest of what the writer saw is left out]`;
}

const shiftHeadings = (text: string) => text.replace(/^(#+ )/gm, "###$1");
const quote = (text: string) => text.trim().split("\n").map((line) => `> ${line}`).join("\n");

export function renderMissedExamples(examples: MissedExample[]): string {
  const head = `# Posts we passed over that needed a note

These ${examples.length} posts come from the same feed as the post you are checking. A note writer like you read each one and decided it needed no note. Another contributor then wrote a note on it, and raters rated that note Helpful. Many of these posts looked like opinion, a joke, or a claim the writer could not check; the Helpful note added a fact readers were missing. Learn from where the writer went wrong, not from the topics: a new post needs its own research and its own sources.

Each example has three parts: what the writer saw, why it declined, and the note raters found Helpful.`;
  const body = examples.map(
    (e, i) => `## Example ${i + 1} (read ${e.readAt.toISOString().slice(0, 10)})

### What the writer saw

${shiftHeadings(clip(e.input.trim(), MAX_INPUT_CHARS))}

### Why the writer declined

${quote(e.ourReason)}

### The note raters rated Helpful

${quote(decodeEntities(e.helpfulNote))}`,
  );
  return [head, ...body].join("\n\n") + "\n";
}

/** One example per post: the post's earliest Helpful note from another writer,
 *  on the account's last run on the post, which declined it. */
const QUERY = `
select distinct on (r.tweet_id) r.tweet_id, r.created_at, r.logs->'claude'->>'input' as input, r.logs->'claude'->>'reason' as reason, c.note_text
from competing_notes c join pipeline_runs r on r.id = c.pipeline_run_id
where r.x_account = 'wsdm' and c.our_note_id is null and c.current_status = 'CURRENTLY_RATED_HELPFUL'
  and r.outcome_reason = 'no_correction_needed'
  and r.logs->'claude'->>'input' is not null and r.logs->'claude'->>'reason' is not null and c.note_text is not null
order by r.tweet_id, r.created_at desc, c.created_at_millis`;

export async function buildMissedExamples(): Promise<number> {
  const url = process.env.CN_SUPABASE_READONLY_DB_URL;
  if (!url) throw new Error("Set CN_SUPABASE_READONLY_DB_URL to a read-only Postgres URL of the production database");
  const db = new Bun.SQL(url);
  try {
    const rows: { tweet_id: string; created_at: Date; input: string; reason: string; note_text: string }[] = await db.unsafe(QUERY);
    const examples = rows
      .map((r) => ({ tweetId: r.tweet_id, readAt: new Date(r.created_at), input: r.input, ourReason: r.reason, helpfulNote: r.note_text }))
      .sort((a, b) => a.readAt.getTime() - b.readAt.getTime());
    writeFileSync(MISSED_EXAMPLES_PATH, renderMissedExamples(examples));
    return examples.length;
  } finally {
    await db.close();
  }
}
