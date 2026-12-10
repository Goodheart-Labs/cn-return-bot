import { supabase } from "./supabase";

/** Where a note on a tweet comes from: `x` is a note our X notewriter
 *  submitted to X, `commonnotes` a Common Notes note on the tweet's page. */
export type TweetNoteOrigin = "x" | "commonnotes";

/** One note on a tweet, as the extension's card on x.com shows it. `noteId`
 *  is the row of everything_notes that takes the votes: for an X note that is
 *  its twin. `xStatus` is X's own rating status of an X note, and null for a
 *  Common Notes note. */
export interface TweetNote {
  tweetId: string;
  noteId: string;
  note: string;
  origin: TweetNoteOrigin;
  xStatus: string | null;
  written: string;
}

/** What X itself does with a note we sent there, by its rating status. Only a
 *  note rated helpful there is shown by X. Every status other than the two
 *  final ones, such as NEEDS_MORE_RATINGS, means X does not show it yet. */
export type XStanding = "shown_on_x" | "needs_ratings_on_x" | "not_helpful_on_x";

export function xStanding(xStatus: string | null): XStanding {
  if (xStatus === "CURRENTLY_RATED_HELPFUL") return "shown_on_x";
  if (xStatus === "CURRENTLY_RATED_NOT_HELPFUL") return "not_helpful_on_x";
  return "needs_ratings_on_x";
}

/** How many tweets one call of x_tweet_notes answers (migration 214). */
const TWEET_NOTES_PER_CALL = 100;

/** The id of every tweet that got a note since `since` (an ISO time). The
 *  extension keeps this list on the device, so a tweet without a note is never
 *  sent to us. Null when the call failed, so a caller does not mistake an
 *  outage, or a backend from before migration 214, for "no tweet has a note". */
export async function fetchNotedTweetIds(since: string): Promise<string[] | null> {
  const { data, error } = await supabase.rpc("x_tweet_note_ids", { p_since: since });
  return error ? null : data;
}

/** The notes on these tweets, both kinds, oldest first within a tweet. */
export async function fetchTweetNotes(tweetIds: string[]): Promise<TweetNote[]> {
  const notes: TweetNote[] = [];
  for (let i = 0; i < tweetIds.length; i += TWEET_NOTES_PER_CALL) {
    const { data, error } = await supabase.rpc("x_tweet_notes", { p_tweet_ids: tweetIds.slice(i, i + TWEET_NOTES_PER_CALL) });
    if (error) throw new Error(`tweet notes lookup failed: ${error.message}`);
    for (const row of data) {
      notes.push({ tweetId: row.tweet_id, noteId: row.note_id, note: row.note, origin: row.origin as TweetNoteOrigin, xStatus: row.x_status, written: row.written });
    }
  }
  return notes;
}
