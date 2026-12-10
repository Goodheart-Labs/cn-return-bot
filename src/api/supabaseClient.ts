import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows as fetchAllRowsShared } from "../everything-core/paging";
import type { Post } from "./fetchEligiblePosts";
import type { FeedSize } from "../pipeline/orchestration/utils/feedSizeStrategy";
import { stripNullChars } from "../utils/stripNullChars";
import { currentXAccount } from "./xAccount";

import { parseSubmissionAdmission, parseSubmissionCapacity, type SubmissionAdmission, type SubmissionCapacity, type SubmissionClaimOutcome, type SubmissionLane } from "../pipeline/capacity/submissionReserve";

// How often an --incremental scrape may scroll past a note without capturing it
// before we give up on that note. A note we have given up on no longer anchors
// the scrape window, so a permanently deleted note cannot pin the daily scrape
// to its date. The staged updates in markIncrementalMisses only work for the
// value 2.
const MISS_LIMIT = 2;

// Migration 034 merged the old tables into `notes`, so one row is now the
// master record for one note. The submission metadata notewriter_id and
// submitted_at are null on rows that predate submission tracking. The rating
// and status fields are filled in from X's public data. Run, bot and score data
// live elsewhere. Join notes.note_id to pipeline_runs.note_id to reach it.
export interface Note {
  id: string;
  note_id: string;
  tweet_id: string;
  note_text?: string;
  source_url?: string;
  notewriter_id?: string;
  submitted_at?: string;
  cn_status?: string;
  view_count?: number;
  rating_count: number;
  helpful_count: number;
  somewhat_helpful_count: number;
  not_helpful_count: number;
  data_tier?: "platinum" | "gold" | "silver" | "junk" | "impossible";
  last_reconciled_at?: string;
  first_seen_at: string;
}

// The insert payload for logNoteSubmission. It carries only the columns the
// submission pipeline knows at submit time. The status, the rating counts and
// the view count are filled in later by the updateNoteFeedback cron job and by
// the scraper.
export type NoteInsert = {
  note_id: string;
  tweet_id: string;
  note_text?: string;
  source_url?: string;
  notewriter_id?: string;
  submitted_at?: string;
};

let supabaseInstance: SupabaseClient | null = null;

/**
 * Returns the singleton supabase-js client.
 *
 * Heads-up for callers writing new queries. PostgREST silently caps the
 * response of a single `.select()` at 1000 rows. You get no error when your
 * result is larger. It is simply truncated. To fetch everything that matches a
 * query, use `fetchAllRows` from ./paging. That helper walks the result with a
 * keyset, so it handles any size. A bounded query with `.limit(N)` or
 * `.single()` is fine to call directly on this client.
 */
export function getSupabaseClient(): SupabaseClient {
  if (supabaseInstance) {
    return supabaseInstance;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Missing required environment variables: SUPABASE_URL, SUPABASE_SERVICE_KEY"
    );
  }

  supabaseInstance = createClient(supabaseUrl, supabaseKey);
  return supabaseInstance;
}

// Rows that carry a raw_tweet blob are large. Keep write batches small enough
// that a single PostgREST request stays well under the body size limit and the
// time limit.
const FEED_TWEETS_WRITE_CHUNK = 500;
// An existence check sends only ids, and they travel in the URL as
// `tweet_id=in.(...)`. So this chunk size is bounded by the length of the URL
// rather than by the size of a payload.
const FEED_TWEETS_ID_CHUNK = 200;

function chunked<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/**
 * Maps a Post from the eligibility endpoint onto the columns that the `tweets`
 * and `feed_tweets` tables have in common. It derives has_video, has_photo,
 * media_count and video_duration_ms from post.media. It stores the complete raw
 * X API object in raw_tweet. Each caller adds the timestamps that only its own
 * table has.
 */
function postToTweetRow(post: Post) {
  const videoMedia = post.media?.find((m) => m.type === "video");
  return {
    tweet_id: post.id,
    author_id: post.author_id,
    author_name: post.author_name,
    author_description: post.author_description,
    author_followers: post.author_followers,
    author_tweet_count: post.author_tweet_count,
    text: post.text,
    posted_at: post.created_at,
    impressions: post.public_metrics?.impression_count,
    likes: post.public_metrics?.like_count,
    retweets: post.public_metrics?.retweet_count,
    replies: post.public_metrics?.reply_count,
    quotes: post.public_metrics?.quote_count,
    bookmarks: post.public_metrics?.bookmark_count,
    media: post.media ?? null,
    referenced_tweets: post.referenced_tweets ?? null,
    referenced_tweet_data: post.referenced_tweet_data ?? null,
    raw_tweet: post.raw ?? null,
    has_video: !!videoMedia,
    has_photo: post.media?.some((m) => m.type === "photo") ?? false,
    media_count: post.media?.length ?? 0,
    video_duration_ms: videoMedia?.duration_ms,
  };
}

export class SupabaseLogger {
  private client: SupabaseClient;

  constructor() {
    this.client = getSupabaseClient();
  }

  /**
   * Fetches every row that matches `buildQuery()`. The paging itself is done by
   * the shared keyset paginator in src/everything-core/paging.ts. The caller must supply a
   * `keyCol` that is unique and indexed. That is usually the table's primary
   * key.
   */
  async fetchAllRows<T extends Record<string, any>>(
    buildQuery: (from: SupabaseClient) => any,
    keyCol: string,
    label?: string,
  ): Promise<T[]> {
    return fetchAllRowsShared<T>(() => buildQuery(this.client), keyCol, { label });
  }

  /**
   * Writes the notes row after a successful submission. This is an upsert
   * rather than an insert because the scraper may have created the row already,
   * with a cn_status and a view_count, before our API response landed. In that
   * case we want to add the submission metadata to the existing row instead of
   * failing on the unique constraint.
   */
  async logNoteSubmission(note: NoteInsert): Promise<Note | null> {
    const { data, error } = await this.client
      .from("notes")
      .upsert({ ...note, x_account: currentXAccount() }, { onConflict: "note_id" })
      .select()
      .single();

    if (error) {
      console.error("[SupabaseLogger] Error logging note:", error);
      throw error;
    }

    console.log(`[SupabaseLogger] Successfully logged note: ${note.note_id}`);
    return data;
  }

  /** Notes any pipeline submitted at or after a time, oldest first; feeds the Signal notes group. */
  async listNotesSubmittedSince(since: string, limit = 20): Promise<Array<{
    note_id: string; tweet_id: string; note_text: string; submitted_at: string;
  }>> {
    const { data, error } = await this.client
      .from("notes")
      .select("note_id, tweet_id, note_text, submitted_at")
      .eq("x_account", currentXAccount())
      .gte("submitted_at", since)
      .order("submitted_at", { ascending: true })
      .limit(limit);
    // PostgrestError is a plain object; wrap it so callers see a message.
    if (error) throw new Error(`notes query failed: ${error.message}`);
    return (data ?? []) as Array<{ note_id: string; tweet_id: string; note_text: string; submitted_at: string }>;
  }

  /** Per-tweet pipeline rows after a time, oldest first; feeds the Signal run summaries. */
  async listPipelineRunsSince(since: string, limit = 500): Promise<Array<{
    tweet_id: string; created_at: string; outcome: string; outcome_reason: string | null; final_stage: string | null;
  }>> {
    const { data, error } = await this.client
      .from("pipeline_runs")
      .select("tweet_id, created_at, outcome, outcome_reason, final_stage")
      .eq("x_account", currentXAccount())
      .gt("created_at", since)
      .order("created_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(`pipeline_runs query failed: ${error.message}`);
    return (data ?? []) as Array<{ tweet_id: string; created_at: string; outcome: string; outcome_reason: string | null; final_stage: string | null }>;
  }

  // ============================================
  // Scraped Notewriter Data Methods
  // ============================================

  async upsertScrapedNotewriterNote(data: {
    note_id: string;
    tweet_id: string;
    note_text?: string;
    source_url?: string;
  }): Promise<void> {
    const { error } = await this.client
      .from("notes")
      .upsert(
        {
          note_id: data.note_id,
          tweet_id: data.tweet_id,
          note_text: data.note_text,
          source_url: data.source_url,
        },
        {
          onConflict: "note_id",
          ignoreDuplicates: true,
        }
      );

    if (error) {
      console.error("[SupabaseLogger] Error upserting scraped notewriter note:", error);
      throw error;
    }
  }

  async insertScrapedNotewriterSnapshot(data: {
    note_id: string;
    tweet_id?: string;
    note_text?: string;
    cn_status?: string;
    view_count?: number;
    shown_on_x?: boolean | null;
    rater_tags?: string[];
    tweet_handle?: string;
    tweet_text?: string;
    tweet_time?: string;
  }): Promise<void> {
    const { error } = await this.client
      .from("scraped_notewriter_snapshots")
      .insert({
        note_id: data.note_id,
        tweet_id: data.tweet_id,
        note_text: data.note_text,
        cn_status: data.cn_status,
        view_count: data.view_count,
        shown_on_x: data.shown_on_x,
        rater_tags: data.rater_tags,
        tweet_handle: data.tweet_handle,
        tweet_text: data.tweet_text,
        tweet_time: data.tweet_time,
      });

    if (error) {
      console.error("[SupabaseLogger] Error inserting scraped notewriter snapshot:", error);
      throw error;
    }
  }

  async scrapedNotewriterNoteExists(noteId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("notes")
      .select("note_id")
      .eq("note_id", noteId)
      .single();

    if (error && error.code !== "PGRST116") {
      console.error("[SupabaseLogger] Error checking scraped notewriter note:", error);
      throw error;
    }

    return !!data;
  }

  /**
   * Changes a scraped note's note_id. The scraper stores a placeholder id of
   * the form tweet_XXXX until it can read the real id out of the note's modal.
   */
  async updateScrapedNoteId(oldNoteId: string, newNoteId: string): Promise<void> {
    // This is a single update on notes. The foreign key on
    // scraped_notewriter_snapshots.note_id is ON UPDATE CASCADE since migration
    // 036, so the snapshot rows that point at the old id are renamed in the
    // same transaction.
    const { error } = await this.client
      .from("notes")
      .update({ note_id: newNoteId })
      .eq("note_id", oldNoteId);

    if (error) {
      console.error("[SupabaseLogger] Error updating note_id:", error);
      throw error;
    }
  }

  /**
   * Returns the ids of the scraped notes that fall in the given id range.
   * Placeholder ids are left out. The scraper uses this to check its coverage.
   */
  async getScrapedNoteIdsInRange(minId: string, maxId: string): Promise<string[]> {
    const notes = await this.fetchAllRows<{ note_id: string }>(
      (client) => client.from("notes").select("note_id").gte("note_id", minId).lte("note_id", maxId).not("note_id", "like", "tweet_%"),
      "note_id",
      "scrapedNoteIdsInRange",
    );
    return notes.map((n) => n.note_id);
  }

  /**
   * Reads in one query whether a note row exists and whether it already has a
   * first snapshot. The scraper needs both facts to decide whether to create the
   * row and whether to stamp `first_snapshot_at`, and this saves it a second
   * round trip.
   */
  async getNoteSnapshotState(noteId: string): Promise<{ exists: boolean; hasFirstSnapshot: boolean }> {
    const { data, error } = await this.client
      .from("notes")
      .select("note_id, first_snapshot_at")
      .eq("note_id", noteId)
      .single();

    if (error && error.code !== "PGRST116") {
      console.error("[SupabaseLogger] Error reading note snapshot state:", error);
      throw error;
    }

    return { exists: !!data, hasFirstSnapshot: !!data?.first_snapshot_at };
  }

  /**
   * Records when a note first received a scraper snapshot. The update only
   * touches rows where the value is still null, so calling it again changes
   * nothing. This column is what makes getOldestUnscrapedNoteId a cheap indexed
   * lookup instead of a scan over the whole snapshots time series.
   */
  async markFirstSnapshot(noteId: string): Promise<void> {
    const { error } = await this.client
      .from("notes")
      .update({ first_snapshot_at: new Date().toISOString() })
      .eq("note_id", noteId)
      .is("first_snapshot_at", null);

    if (error) {
      console.error("[SupabaseLogger] Error stamping first_snapshot_at:", error);
      throw error;
    }
  }

  /**
   * Returns the oldest note that may still anchor an --incremental scrape. A
   * note qualifies when it has no snapshot yet, so `first_snapshot_at` is null,
   * and when it has not been given up after repeated misses, so `scrape_misses`
   * is still below MISS_LIMIT. markFirstSnapshot stamps `first_snapshot_at` on a
   * note's first snapshot, see migration 048. The partial index
   * `idx_notes_incremental_anchor` covers exactly this predicate, so the read is
   * cheap and never scans the snapshots time series. Returns null when every
   * known note either has a snapshot or has been given up.
   */
  async getOldestUnscrapedNoteId(): Promise<string | null> {
    // note_id is a text column, so .order() sorts it as text. We take a small
    // window of the smallest ids in that order and then pick the true minimum by
    // comparing them as BigInts. That guards against ids of different lengths.
    const TOP_CANDIDATES = 50;
    const { data, error } = await this.client
      .from("notes")
      .select("note_id")
      .is("first_snapshot_at", null)
      .lt("scrape_misses", MISS_LIMIT)
      .not("note_id", "like", "tweet_%")
      .not("note_id", "like", "unavailable_%")
      .order("note_id", { ascending: true })
      .limit(TOP_CANDIDATES);

    if (error) {
      console.error("[SupabaseLogger] Error fetching oldest unscraped note id:", error);
      throw error;
    }

    const numericIds = (data || [])
      .map((n: { note_id: string }) => n.note_id)
      .filter((id: string) => /^\d+$/.test(id));
    if (numericIds.length === 0) return null;

    return numericIds.reduce((min, id) => (BigInt(id) < BigInt(min) ? id : min));
  }

  /**
   * Accounts for the notes an --incremental run scrolled past but failed to
   * capture. Those are the notes that still have no snapshot and whose note_id
   * is at or above the lowest id the run did capture. A note is given up once it
   * has been missed MISS_LIMIT times.
   *
   * The counting uses two updates that each write a literal value. That way it
   * needs no arithmetic on a column and therefore no RPC. The first update
   * promotes the already-missed notes to MISS_LIMIT, which gives up on them. The
   * second records a first miss for the rest. The order matters. It stops a note
   * from being given up in the same run in which it was first missed.
   *
   * A captured note gets first_snapshot_at set and therefore leaves this set, so
   * the misses it counts are effectively consecutive. Returns both counts for
   * logging.
   */
  async markIncrementalMisses(minCoveredNoteId: string): Promise<{ givenUp: number; firstMisses: number }> {
    const coveredUnscraped = (q: any) =>
      q.is("first_snapshot_at", null)
        .gte("note_id", minCoveredNoteId)
        .not("note_id", "like", "tweet_%")
        .not("note_id", "like", "unavailable_%");

    // Step 1. A note that was missed before and is missed again is given up.
    const { data: givenUp, error: giveUpErr } = await coveredUnscraped(
      this.client.from("notes").update({ scrape_misses: MISS_LIMIT }),
    )
      .eq("scrape_misses", MISS_LIMIT - 1)
      .select("note_id");
    if (giveUpErr) {
      console.error("[SupabaseLogger] Error giving up on unscrapable notes:", giveUpErr);
      throw giveUpErr;
    }

    // Step 2. Record a first miss for the notes that were never missed before.
    const { data: firstMissed, error: firstMissErr } = await coveredUnscraped(
      this.client.from("notes").update({ scrape_misses: 1 }),
    )
      .eq("scrape_misses", 0)
      .select("note_id");
    if (firstMissErr) {
      console.error("[SupabaseLogger] Error recording first scrape misses:", firstMissErr);
      throw firstMissErr;
    }

    return { givenUp: (givenUp || []).length, firstMisses: (firstMissed || []).length };
  }

  // ============================================
  // Tweets
  // ============================================

  /**
   * Inserts the tweets we fetched from the eligibility endpoint. It only ever
   * inserts. A row whose tweet_id already exists is skipped, so its engagement
   * metrics stay frozen at the values we saw the first time.
   */
  async bulkInsertNewTweets(posts: Post[]): Promise<void> {
    if (!posts.length) return;
    const now = new Date().toISOString();
    const rows = posts.map((post) => ({ ...postToTweetRow(post), last_updated_at: now }));
    const { error } = await this.client.from("tweets").upsert(rows, { onConflict: "tweet_id", ignoreDuplicates: true });
    if (error) {
      console.error(`[SupabaseLogger] Error bulk-inserting ${rows.length} tweets:`, error);
      throw error;
    }
  }

  /**
   * Inserts a feed_tweets row for every post we are seeing for the first time.
   * Such a row freezes first_seen_impressions and first_seen_feed_size. Floor
   * analyses need both values to reconstruct how fast a post was growing when
   * the feed first surfaced it. The plain `impressions` column cannot serve that
   * purpose, because it is refreshed every time we see the post again.
   *
   * Tweet ids we already know are filtered out with cheap id-only reads before
   * anything is sent. The feed ladder re-surfaces the same below-floor posts on
   * every 15-minute run. Re-sending their raw_tweet blobs only for the server to
   * skip them would dwarf the payload of the genuinely new posts.
   *
   * Returns the ids that were actually inserted.
   */
  async insertNewFeedTweets(sightings: { post: Post; feedSize: FeedSize }[]): Promise<Set<string>> {
    if (!sightings.length) return new Set();

    const known = new Set<string>();
    for (const chunk of chunked(sightings.map((s) => s.post.id), FEED_TWEETS_ID_CHUNK)) {
      const { data, error } = await this.client.from("feed_tweets").select("tweet_id").in("tweet_id", chunk);
      if (error) {
        console.error(`[SupabaseLogger] Error checking ${chunk.length} feed tweet ids:`, error);
        throw error;
      }
      for (const row of data ?? []) known.add(row.tweet_id);
    }

    const now = new Date().toISOString();
    const fullRows = sightings
      .filter((s) => !known.has(s.post.id))
      .map(({ post, feedSize }) => ({
        ...postToTweetRow(post),
        first_seen_at: now,
        last_seen_at: now,
        first_seen_impressions: post.public_metrics?.impression_count,
        first_seen_feed_size: feedSize,
      }));

    // Do nothing on conflict, because a concurrent writer may have won the race.
    // The .select() then returns only the rows this call actually inserted.
    const insertedIds = new Set<string>();
    for (const chunk of chunked(fullRows, FEED_TWEETS_WRITE_CHUNK)) {
      const { data, error } = await this.client
        .from("feed_tweets")
        .upsert(chunk, { onConflict: "tweet_id", ignoreDuplicates: true })
        .select("tweet_id");
      if (error) {
        console.error(`[SupabaseLogger] Error inserting ${chunk.length} feed tweets:`, error);
        throw error;
      }
      for (const row of data ?? []) insertedIds.add(row.tweet_id);
    }
    return insertedIds;
  }

  // ============================================
  // Pipeline Tracking
  // ============================================

  /**
   * Creates the pipeline run row for a tweet that is starting to process.
   * Returns the run id, which the caller uses later to attach scores to the run.
   */
  async createPipelineRun(data: {
    tweet_id: string;
    bot_name?: string;
    ab_test_picks?: Record<string, string>;
    bot_config?: Record<string, unknown>;
    commit_sha?: string;
  }): Promise<string> {
    const { data: result, error } = await this.client
      .from("pipeline_runs")
      .insert({
        tweet_id: data.tweet_id,
        x_account: currentXAccount(),
        bot_name: data.bot_name,
        ab_test_picks: data.ab_test_picks,
        bot_config: data.bot_config,
        commit_sha: data.commit_sha,
        outcome: "in_progress", // The pipeline overwrites this when it finishes.
        final_stage: "started",
      })
      .select("id")
      .single();

    if (error) {
      console.error("[SupabaseLogger] Error creating pipeline run:", error);
      throw error;
    }

    return result.id;
  }

  async completePipelineRun(
    runId: string,
    data: {
      outcome: "submitted" | "filtered" | "failed" | "rejected" | "candidate";
      outcome_reason?: string;
      error_message?: string;
      warnings?: string[];
      final_stage: string;
      note_id?: string;
      bot_name?: string;
      ab_test_picks?: Record<string, string>;
      bot_config?: Record<string, unknown>;
      note_text?: string;
      source_url?: string;
      note_status?: string;
      search_results?: string;
      check_reasoning?: string;
      logs?: Record<string, unknown>;
      cost?: number;
    }
  ): Promise<void> {
    const { error } = await this.client
      .from("pipeline_runs")
      // Strip NUL characters from every free-text and JSONB field. Model output
      // can contain U+0000, for example when Gemini reads text out of an image.
      // Postgres rejects such a string with error 22P05, and that would lose the
      // whole run's row, including its logs and its outcome.
      .update(stripNullChars({
        outcome: data.outcome,
        outcome_reason: data.outcome_reason,
        error_message: data.error_message,
        warnings: data.warnings,
        final_stage: data.final_stage,
        note_id: data.note_id,
        bot_name: data.bot_name,
        ab_test_picks: data.ab_test_picks,
        bot_config: data.bot_config,
        note_text: data.note_text,
        source_url: data.source_url,
        note_status: data.note_status,
        search_results: data.search_results,
        check_reasoning: data.check_reasoning,
        logs: data.logs,
        cost: data.cost,
      }))
      .eq("id", runId);

    if (error) {
      console.error("[SupabaseLogger] Error completing pipeline run:", error);
      throw error;
    }
  }

  async addPipelineScore(
    runId: string,
    data: {
      score_type: string;
      score_value?: number;
      score_label?: string;
      score_metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    const { error } = await this.client.from("pipeline_scores").insert({
      pipeline_run_id: runId,
      score_type: data.score_type,
      score_value: data.score_value,
      score_label: data.score_label,
      score_metadata: data.score_metadata,
    });

    if (error) {
      console.error("[SupabaseLogger] Error adding pipeline score:", error);
      throw error;
    }
  }

  async markCandidateSubmitted(runId: string, noteId: string): Promise<void> {
    const { error } = await this.client
      .from("pipeline_runs")
      .update({
        outcome: "submitted",
        final_stage: "submission",
        note_id: noteId,
      })
      .eq("id", runId);

    if (error) {
      console.error("[SupabaseLogger] Error marking candidate submitted:", error);
      throw error;
    }
  }

  /**
   * Marks a pipeline run as expired. That happens when the tweet was deleted or
   * became ineligible while we were submitting the note.
   */
  async markCandidateExpired(runId: string, reason: string): Promise<void> {
    const { error } = await this.client
      .from("pipeline_runs")
      .update({
        outcome: "rejected",
        outcome_reason: reason,
        final_stage: "submission",
      })
      .eq("id", runId);

    if (error) {
      console.error("[SupabaseLogger] Error marking candidate expired:", error);
      throw error;
    }
  }

  // ============================================
  // Feed view recorder readings (GOO-863)
  // ============================================

  // ============================================
  // Misinfo monitoring sightings (XXL-feed pre-pass)
  // ============================================

  // ---------------------------------------------------------------------------
  // Pipeline state (key-value store for persistent state across runs)
  // ---------------------------------------------------------------------------

  async getPipelineState(key: string): Promise<string | null> {
    const { data, error } = await this.client
      .from("pipeline_state")
      .select("value")
      .eq("key", key)
      .single();
    if (error || !data) return null;
    return data.value;
  }

  async setPipelineState(key: string, value: string): Promise<void> {
    const { error } = await this.client
      .from("pipeline_state")
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) {
      console.warn(`[SupabaseLogger] Failed to set pipeline state ${key}:`, error.message);
    }
  }

  async fetchRankingSubmitScores(scorer: string, windowDays: number): Promise<{ scores: number[]; spanDays: number; distinctDays: number }> {
    const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
    const rows = await this.fetchAllRows<{ id: number; submit_score: number; decided_at: string }>(
      (client) => client
        .from("ranking_decisions")
        .select("id, submit_score, decided_at")
        .eq("scorer", scorer)
        // Rows logged while the note queue was on had no bar, and queued notes'
        // scores are computed late, so they stay out of the bar's history.
        .or("bar_state.is.null,bar_state.neq.queue")
        .gte("decided_at", since),
      "id",
      "rankingSubmitScores",
    );
    const scores = rows.map((r) => Number(r.submit_score));
    const seenDays = new Set(rows.map((r) => String(r.decided_at).slice(0, 10)));
    const earliest = rows.reduce((min, r) => Math.min(min, Date.parse(r.decided_at)), Infinity);
    return { scores, spanDays: scores.length ? Math.min(windowDays, (Date.now() - earliest) / 86_400_000) : 0, distinctDays: seenDays.size };
  }

  /** What the X bot's checks have cost since `since`, in USD (migration 166). */
  async fetchCostSinceUsd(since: Date): Promise<number> {
    const { data, error } = await this.client.rpc("x_cost_since", { since: since.toISOString() });
    if (error) throw error;
    return Number(data ?? 0);
  }

  async getNoteSubmissionCapacity(): Promise<SubmissionCapacity> {
    const { data, error } = await this.client.rpc("get_note_submission_capacity");
    if (error) throw error;
    return parseSubmissionCapacity(data);
  }

  async claimNoteSubmission(tweetId: string, lane: SubmissionLane = "automatic"): Promise<SubmissionAdmission> {
    const { data, error } = await this.client.rpc("claim_note_submission", { p_tweet_id: tweetId, p_lane: lane });
    if (error) throw error;
    return parseSubmissionAdmission(data);
  }

  async queueSignalSubmission(tweetId: string): Promise<Extract<SubmissionAdmission, { status: "submission_busy" }> | null> {
    const { data, error } = await this.client.rpc("queue_signal_submission", { p_tweet_id: tweetId });
    if (error) throw error;
    if (data?.status === "queued") return null;
    const admission = parseSubmissionAdmission(data);
    if (admission.status !== "submission_busy") throw new Error("Invalid Signal queue response");
    return admission;
  }

  async cancelSignalSubmission(tweetId: string): Promise<void> {
    const { error } = await this.client.rpc("cancel_signal_submission", { p_tweet_id: tweetId });
    if (error) throw error;
  }

  async finishNoteSubmissionClaim(claimId: string, status: SubmissionClaimOutcome, noteId: string | null = null, reason: string | null = null): Promise<void> {
    const { error } = await this.client.rpc("finish_note_submission_claim", {
      p_claim_id: claimId, p_status: status, p_note_id: noteId, p_reason: reason,
    });
    if (error) throw error;
  }

}
