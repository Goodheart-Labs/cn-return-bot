// Writes every X note of ours that is currently rated helpful, from both
// accounts, with the text of the tweet it is on, to helpful_notes.json in this folder.
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fetchAllRows, fetchByIds } from "../../everything-core/paging";

const HELPFUL_STATUS = "CURRENTLY_RATED_HELPFUL";
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);

type NoteRow = { note_id: string; tweet_id: string; note_text: string; x_account: string; submitted_at: string };
type TweetRow = { tweet_id: string; text: string | null; author_name: string | null; author_handle: string | null };

const notes = await fetchAllRows<NoteRow>(
  () => db.from("notes").select("note_id, tweet_id, note_text, x_account, submitted_at").eq("cn_status", HELPFUL_STATUS),
  "note_id",
);
const tweets = await fetchByIds<TweetRow>(
  (chunk) => db.from("tweets").select("tweet_id, text, author_name, author_handle").in("tweet_id", chunk),
  [...new Set(notes.map((note) => note.tweet_id))],
);
const tweetById = new Map(tweets.map((tweet) => [tweet.tweet_id, tweet]));
const rows = notes.map((note) => ({ ...note, tweet: tweetById.get(note.tweet_id) ?? null }));

console.log(`${rows.length} helpful notes, ${rows.filter((row) => row.tweet?.text).length} with tweet text`);
writeFileSync(join(import.meta.dir, "helpful_notes.json"), JSON.stringify(rows, null, 2));
