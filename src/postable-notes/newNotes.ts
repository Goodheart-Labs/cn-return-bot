/**
 * Lists the Common Notes written on some creators since a given time, one JSON
 * line per note, oldest first. The devbox's zvi-note-alerts job sends each line's
 * message to Jim on Telegram, so he can review new notes on Zvi and ask Nathan to
 * post the good ones on X.
 *
 *   bun run new-notes --since 2026-12-17T12:00:00Z --feed https://thezvi.substack.com --feed https://www.lesswrong.com/users/zvi
 *
 * Each line is {"createdAt": "<ISO time>", "message": "<text>"}. A creator is
 * named by the feed URL of their project, because a project's slug is only a
 * name. It reads the production database through SUPABASE_URL and
 * SUPABASE_SERVICE_KEY.
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { noteShareUrl } from "../everything-core/pageUrls";

/** The next run picks up whatever this leaves out, because the caller moves
 *  its since time only past the notes it was given. */
const MAX_NOTES_PER_RUN = 50;
const MAX_PASSAGE_CHARS = 400;

type NoteRow = {
  id: string;
  note: string;
  created_at: string;
  author_name: string | null;
  everything_notewriters: { name: string } | null;
  everything_claims: {
    context_quote: string | null;
    everything_items: { title: string | null; url: string; everything_projects: { slug: string } | null } | null;
  } | null;
};

function readFlags(name: string): string[] {
  return process.argv.flatMap((arg, index) => (arg === name && process.argv[index + 1] ? [process.argv[index + 1]] : []));
}

function truncate(text: string, maxChars: number): string {
  const oneLine = text.replace(/\s*\n+\s*/g, " ");
  return oneLine.length <= maxChars ? oneLine : `${oneLine.slice(0, maxChars - 1)}…`;
}

function formatMessage(row: NoteRow): string {
  const claim = row.everything_claims;
  const item = claim?.everything_items;
  const writer = row.everything_notewriters?.name ?? row.author_name ?? "unknown writer";
  return [
    `New note on ${item?.title ?? item?.url ?? "an unknown post"}`,
    claim?.context_quote ? `Passage: "${truncate(claim.context_quote, MAX_PASSAGE_CHARS)}"` : "Passage: (an image)",
    "",
    row.note,
    "",
    `Written by ${writer}`,
    noteShareUrl(item?.everything_projects?.slug ?? null, row.id),
  ].join("\n");
}

const since = readFlags("--since")[0];
const feeds = readFlags("--feed");
if (!since || feeds.length === 0) throw new Error("usage: new-notes --since <ISO time> --feed <feed URL> [--feed ...]");

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);

const { data: projects, error: projectError } = await db.from("everything_projects").select("id").in("feed_url", feeds);
if (projectError) throw projectError;
if (projects.length === 0) throw new Error(`No project has any of these feed URLs: ${feeds.join(", ")}`);

const { data: notes, error: noteError } = await db
  .from("everything_notes")
  .select(
    "id, note, created_at, author_name, everything_notewriters(name), everything_claims(context_quote, everything_items(title, url, everything_projects(slug)))",
  )
  .in(
    "feed_project_id",
    projects.map((project) => project.id),
  )
  .gt("created_at", since)
  .order("created_at")
  .limit(MAX_NOTES_PER_RUN)
  .returns<NoteRow[]>();
if (noteError) throw noteError;

for (const note of notes) console.log(JSON.stringify({ createdAt: note.created_at, message: formatMessage(note) }));
