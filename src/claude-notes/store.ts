/* The Claude note writer's data (GOO-507). A permanent Claude Code session
 * writes Common Notes with subagents instead of the pipeline. Its drafts, its
 * settings and the log of every step live in prod, in the tables of migration
 * 129, so the admins' review page on commonnotes.net and the Claude session
 * see the same state. Everything here runs with the service key on the
 * devbox, never in a browser. Posting, rewriting and removing a note happen in
 * the SQL functions of migration 130, which the review page calls too. */

import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import * as path from "path";
import { db } from "../serviceDb";
import type { Database, Json } from "../everything-core/database.types";
import { fetchAllRows, fetchInBatches } from "../everything-core/paging";
import { buildVideoLink, extractYoutubeVideoId } from "../everything-core/pageUrls";
import { contextTimeSpan } from "../everything/pipeline/extractClaims";
import { passagesOverlap } from "../everything/passageRequests";
import { withCapturedText } from "../everything/capturedText";
import type { SubtitleCue } from "../pipeline/media/youtubeCaptions";
import type { NoteTallyFields } from "../everything-core/noteBelief";
import { noteStatus } from "../everything-core/noteScore";
import { backgroundNoteRefusal } from "../pipeline/ab-testing/abTests";
import { CLAUDE_NOTEWRITER } from "../notewriters/ids";
import { shuffled, type JudgedNote, type JudgeExample, type Judgement } from "./judge";
import type { RunUsage } from "./runner/runUsage";
import type { ClaudeRunTag } from "./usageShare";
import type { UsageReading } from "./usage";

export type Actor = "jim" | "nathan" | "claude";

export interface DraftSource {
  url: string;
  quote: string;
  explanation: string;
}

export interface NewDraft {
  itemId: string;
  passage: string;
  claim: string;
  kind: "small_mistake" | "missing_context" | "wrong_or_misleading" | "background";
  outcome: "note" | "no_note_needed" | "too_hard";
  note: string;
  reasoning: string;
  sources: DraftSource[];
}

export type DraftRow = Database["public"]["Tables"]["everything_claude_drafts"]["Row"];
export type EventRow = Database["public"]["Tables"]["everything_claude_events"]["Row"];

/** NathanpmYoung's account, whose notes on a post make Claude skip the post. */
const NATHAN_ACCOUNT_ID = "963d0c31-33e5-47da-8aa1-386bc3289efb";

/** For a query that returns rows. */
function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> {
  if (error) throw new Error(JSON.stringify(error));
  if (data === null || data === undefined) throw new Error("The query returned no data");
  return data as NonNullable<T>;
}

/** For a write that returns nothing. */
function check({ error }: { error: unknown }) {
  if (error) throw new Error(JSON.stringify(error));
}

export async function logEvent(event: { actor: Actor; type: string; draftId?: string; itemId?: string; noteId?: string; data?: Record<string, unknown> }) {
  check(
    await db()
      .from("everything_claude_events")
      .insert({ actor: event.actor, type: event.type, draft_id: event.draftId, item_id: event.itemId, note_id: event.noteId, data: (event.data ?? {}) as Json }),
  );
}

// ---------------------------------------------------------------------------
// Where a passage sits in its post
// ---------------------------------------------------------------------------

/** Where `take` writes a post's text, and a video's caption cues, for the
 *  note-finding agents. */
const POSTS_DIR = path.join(homedir(), ".local/share/claude-note-finder/posts");

export function postDir(url: string): string {
  return path.join(POSTS_DIR, url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 80).replace(/-$/, ""));
}

/** Where a claim sits in a video: its seconds and a link that starts the
 *  video there. The extension pins a video's notes on the player by these.
 *  A draft stores it, and the database copies it onto the note's claim. */
interface VideoTiming {
  start_seconds: number | null;
  end_seconds: number | null;
  context_url: string;
}

/** Finds the passage in the video's caption cues, which `take` saved next to
 *  the post's text. Null when the item is no video or no cues are saved. */
function videoTiming(url: string, passage: string): VideoTiming | null {
  const videoId = extractYoutubeVideoId(url);
  const cuesPath = path.join(postDir(url), "cues.json");
  if (!videoId || !existsSync(cuesPath)) return null;
  const cues: SubtitleCue[] = JSON.parse(readFileSync(cuesPath, "utf8"));
  const { start, end } = contextTimeSpan(passage, cues);
  if (start === undefined) return null;
  return { start_seconds: Math.floor(start), end_seconds: end === undefined ? null : Math.ceil(end), context_url: buildVideoLink(videoId, start) };
}

/** A paragraph longer than this, such as a whole video transcript, is cut to a
 *  window of CONTEXT_WINDOW_CHARS around the passage. */
const MAX_PARAGRAPH_CHARS = 3_000;
const CONTEXT_WINDOW_CHARS = 1_500;
/** An agent's passage sometimes leaves out a footnote marker inside it, so a
 *  paragraph that holds only the passage's opening words counts too. */
const PASSAGE_OPENING_CHARS = 40;

/** The paragraph of the post that contains the passage, which the review page
 *  shows beside the note. */
export function contextParagraph(postText: string | null, passage: string): string | null {
  if (!postText) return null;
  const paragraphs = postText.split(/\n\s*\n/);
  const opening = passage.slice(0, PASSAGE_OPENING_CHARS);
  const paragraph = paragraphs.find((p) => p.includes(passage)) ?? paragraphs.find((p) => p.includes(opening));
  if (!paragraph || paragraph.length <= MAX_PARAGRAPH_CHARS) return paragraph ?? null;
  const passageStart = Math.max(0, paragraph.indexOf(opening));
  const start = paragraph.lastIndexOf(" ", Math.max(0, passageStart - CONTEXT_WINDOW_CHARS / 2)) + 1;
  const end = paragraph.indexOf(" ", passageStart + passage.length + CONTEXT_WINDOW_CHARS / 2);
  return `${start > 0 ? "… " : ""}${paragraph.slice(start, end < 0 ? undefined : end)}${end < 0 ? "" : " …"}`;
}

const MIN_PASSAGE_CHARS = 20;
const MAX_PASSAGE_CHARS = 3000;
/** Lowercased as Postgres lowercases: a capital sigma is always σ and a
 *  dotted capital I is a plain i, where JavaScript writes ς and i plus a dot. */
const squashed = (text: string) => text.toLowerCase().replace(/\u03c2/g, "\u03c3").replace(/i\u0307/g, "i").replace(/\s+/g, " ");

/** Why the database would refuse to post a note on this passage, in words the
 *  writer can act on, or null. The rule is everything_post_note's (migration
 *  230): 20 to 3,000 characters, found in the post's text with case and white
 *  space ignored. The title is not part of that text, though post.md shows
 *  it. This check is never stricter than the database's, which still decides. */
export function passageRefusal(postText: string | null, passage: string): string | null {
  if (!postText?.trim()) return "we hold no text of this post, so no note can be posted on it. Do not send this draft again";
  const trimmed = passage.replace(/^ +| +$/g, "");
  const length = [...trimmed].length;
  if (length < MIN_PASSAGE_CHARS || length > MAX_PASSAGE_CHARS) {
    return `its passage is ${length} characters and a note needs ${MIN_PASSAGE_CHARS} to ${MAX_PASSAGE_CHARS}. Copy a span of that length from post.md that holds the claim, and run the command again`;
  }
  if (!squashed(postText).includes(squashed(trimmed).trim())) {
    return "its passage is not in the post's text. The title and the lines above the text in post.md are not part of it. Copy the passage exactly from the text below them, and run the command again";
  }
  return null;
}

/** Where a passage sits in its post: its paragraph and, in a video, its time. */
async function placeOfPassage(itemId: string, passage: string) {
  const item = unwrap(await db().from("everything_items").select("url, full_text").eq("id", itemId).single());
  return { context_paragraph: contextParagraph(item.full_text, passage), video_timing: videoTiming(item.url, passage) as Json | null };
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

/** A note a person wrote on the same passage of this post, if there is one.
 *  Claude never posts a second note where Jim, Nathan or a reader already
 *  wrote one. */
async function personNoteOnPassage(itemId: string, passage: string): Promise<{ note: string; author_name: string | null } | null> {
  const claims = unwrap(
    await db().from("everything_claims").select("context_quote, claim, everything_notes(note, author_id, author_name)").eq("item_id", itemId),
  );
  for (const c of claims) {
    const personNote = (c.everything_notes ?? []).find((n) => n.author_id !== null);
    if (personNote && passagesOverlap(c.context_quote ?? c.claim, passage)) return personNote;
  }
  return null;
}

/** The passages of this post that already have a Claude draft, oldest first. */
export async function draftedPassages(itemId: string): Promise<string[]> {
  const rows = unwrap(await db().from("everything_claude_drafts").select("passage").eq("item_id", itemId).order("created_at"));
  return [...new Set(rows.map((r) => r.passage).filter(Boolean))];
}

/** When the post was listed for an update recheck that no check has finished
 *  yet (migration 221), or null. Finishing a post overwrites processed_at, so
 *  any later check of the post is an ordinary one again. */
export function openUpdateRecheck(item: { update_recheck_at: string | null; processed_at: string | null }): string | null {
  const { update_recheck_at: marked, processed_at: finished } = item;
  return marked && (!finished || Date.parse(finished) < Date.parse(marked)) ? marked : null;
}

/** The texts of the notes Claude already posted on this post, oldest first. */
export async function postedNoteTexts(itemId: string): Promise<string[]> {
  const rows = unwrap(await db().from("everything_claude_drafts").select("note").eq("item_id", itemId).eq("outcome", "note").order("created_at"));
  return rows.map((r) => r.note).filter((note): note is string => Boolean(note));
}

/** The draft the post already has with this passage, outcome and note text,
 *  if any. An agent that saves the same file twice would otherwise post the
 *  same note twice. */
async function sameDraft(draft: NewDraft): Promise<DraftRow | null> {
  const { data, error } = await db()
    .from("everything_claude_drafts")
    .select("*")
    .eq("item_id", draft.itemId)
    .eq("passage", draft.passage)
    .eq("outcome", draft.outcome)
    .eq("note", draft.note)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(JSON.stringify(error));
  return data;
}

/** How many background notes of Claude's the post has. During an update
 *  recheck only that recheck's own count, so it may add its two to a post
 *  whose first check already left two. */
async function backgroundNotesOnPost(itemId: string): Promise<number> {
  const item = unwrap(await db().from("everything_items").select("update_recheck_at, processed_at").eq("id", itemId).single());
  const since = openUpdateRecheck(item);
  let query = db()
    .from("everything_claude_drafts")
    .select("id", { count: "exact", head: true })
    .eq("item_id", itemId)
    .eq("kind", "background")
    .eq("outcome", "note");
  if (since) query = query.gte("created_at", since);
  const { count, error } = await query;
  if (error) throw new Error(JSON.stringify(error));
  return count ?? 0;
}

/** Saves what a note-finding agent found on one passage. A note is posted as
 *  an AI note at once. A draft saved before is not saved again. */
export async function addDraft(draft: NewDraft): Promise<DraftRow> {
  const existing = await sameDraft(draft);
  if (existing) {
    console.warn(`This draft is already saved as ${existing.id}, so it was not saved again.`);
    return existing;
  }
  const covering = draft.outcome === "note" ? await personNoteOnPassage(draft.itemId, draft.passage) : null;
  if (covering) {
    draft = {
      ...draft,
      outcome: "no_note_needed",
      reasoning: `Not posted, because ${covering.author_name ?? "a person"} already wrote a note on this passage: "${covering.note}" ${draft.reasoning}`,
    };
  }
  const refusal = draft.outcome === "note" && draft.kind === "background" ? backgroundNoteRefusal(draft.itemId, await backgroundNotesOnPost(draft.itemId)) : null;
  if (refusal) {
    console.warn(`This background note was saved but not posted, because ${refusal}.`);
    draft = { ...draft, outcome: "no_note_needed", reasoning: `Not posted, because ${refusal}. ${draft.reasoning}` };
  }
  // Before the insert, so a note that cannot be posted leaves no draft stuck
  // in posting and the writer can send it again with a passage that holds.
  const unpostable = draft.outcome === "note" ? passageRefusal((await readItem(draft.itemId)).full_text, draft.passage) : null;
  if (unpostable) throw new Error(`This draft was not saved, because ${unpostable}.`);
  const row = unwrap(
    await db()
      .from("everything_claude_drafts")
      .insert({
        item_id: draft.itemId,
        passage: draft.passage,
        claim: draft.claim,
        kind: draft.kind,
        outcome: draft.outcome,
        note: draft.note,
        reasoning: draft.reasoning,
        sources: draft.sources as unknown as Json,
        // A note is saved as posting, and posting it marks it posted. If
        // posting fails, the draft stays visible under Not reviewed instead
        // of looking posted.
        status: draft.outcome === "note" ? "posting" : "not_a_note",
        run_id: process.env[RUN_ID_ENV] ?? null,
        ...(await placeOfPassage(draft.itemId, draft.passage)),
      })
      .select("*")
      .single(),
  );
  await logEvent({ actor: "claude", type: "draft_written", draftId: row.id, itemId: row.item_id, data: { outcome: row.outcome, note: row.note } });
  if (draft.outcome !== "note") return row;
  await publishAsAi(row.id, "claude");
  return readDraft(row.id);
}

/** Posts a draft's note on commonnotes.net as an AI note. */
export async function publishAsAi(draftId: string, actor: Actor) {
  check(await db().rpc("everything_claude_publish", { p_draft: draftId, p_posted_as: "ai", p_actor: actor }));
}

export async function readDraft(draftId: string): Promise<DraftRow> {
  return unwrap(await db().from("everything_claude_drafts").select("*").eq("id", draftId).single());
}

/** Claude proposes a better text of a draft's note after a reviewer's
 *  message. The review page shows it, and a reviewer posts it in place of the
 *  note (migration 143). Without new sources the note's own are kept. */
export async function propose(draftId: string, change: { note: string; sources?: DraftSource[]; reason: string }) {
  const sources = change.sources ?? (await readDraft(draftId)).sources;
  check(
    await db().rpc("everything_claude_propose", {
      p_draft: draftId,
      p_note: change.note,
      p_sources: sources as unknown as Json,
      p_reason: change.reason,
      p_actor: "claude",
    }),
  );
}

/** Claude takes back a note it no longer stands behind. */
export async function withdraw(draftId: string, reason: string): Promise<DraftRow> {
  check(await db().rpc("everything_claude_withdraw", { p_draft: draftId, p_reason: reason, p_actor: "claude" }));
  return readDraft(draftId);
}

/** Claude's answer to a reviewer's chat message. */
export async function answerMessage(draftId: string, text: string) {
  check(await db().rpc("everything_claude_message", { p_draft: draftId, p_text: text, p_actor: "claude" }));
}

/** Reviewer messages Claude has not answered yet, oldest first. A message is
 *  answered once an answer to the same draft was logged after it. */
export async function unansweredMessages(): Promise<EventRow[]> {
  const rows = (
    await fetchAllRows<EventRow>(() => db().from("everything_claude_events").select("*").in("type", ["message", "answer"]), "id", { label: "claude chat events" })
  ).sort((a, b) => a.id - b.id);
  const lastAnswer = new Map<string, number>();
  for (const r of rows) if (r.type === "answer" && r.draft_id) lastAnswer.set(r.draft_id, r.id);
  return rows.filter((r) => r.type === "message" && r.draft_id && r.id > (lastAnswer.get(r.draft_id) ?? 0));
}

// ---------------------------------------------------------------------------
// Items: the posts the note writer reserves through the notewriter API
// ---------------------------------------------------------------------------

export interface QueueItem {
  id: string;
  url: string;
  title: string | null;
  status: string;
  published_at: string | null;
  created_at: string;
}

export async function readItem(itemId: string): Promise<QueueItem & {
  full_text: string | null;
  checked_scope: "page" | "paragraph" | null;
  first_checked_at: string | null;
  processed_at: string | null;
  update_recheck_at: string | null;
  caption_cues: SubtitleCue[] | null;
  project: { name: string; slug: string } | null;
}> {
  const item = unwrap(
    await db()
      .from("everything_items")
      .select("id, url, title, status, full_text, text_captured, checked_scope, first_checked_at, processed_at, update_recheck_at, caption_cues, published_at, created_at, project:everything_projects(name, slug)")
      .eq("id", itemId)
      .single(),
  );
  // A page a reader's device sent us has its title and text in the closed
  // table (migration 230); the note writer reads them from there.
  return (await withCapturedText(db(), item)) as never;
}

/** Whether Nathan already wrote notes on this post. Jim asked that such posts
 *  be skipped as a whole: Nathan fact-checked them by hand. */
export async function nathanNotedItem(itemId: string): Promise<boolean> {
  const claims = unwrap(await db().from("everything_claims").select("everything_notes(author_id)").eq("item_id", itemId));
  return claims.some((c) => (c.everything_notes ?? []).some((n) => n.author_id === NATHAN_ACCOUNT_ID));
}

export type PostRunOutcome = "done" | "skipped" | "incomplete" | "failed";

/** Writes one everything_claude_runs row for a Claude run that ended, with
 *  what it used and would have cost on the API. usageShare.ts splits the
 *  plan's usage by these costs. `ref` names what the run was for. */
export async function recordClaudeRun(run: {
  tags: ClaudeRunTag[];
  startedAt: number;
  runDir: string;
  usage: RunUsage;
  ref: { pipeline_run_id: string } | { everything_pipeline_run_id: string } | { draft_id: string } | null;
}) {
  const { usage } = run;
  check(
    await db()
      .from("everything_claude_runs")
      .insert({
        tags: run.tags,
        started_at: new Date(run.startedAt).toISOString(),
        run_dir: run.runDir,
        api_cost_usd: usage.apiCostUsd,
        model: usage.model,
        turns: usage.turns,
        tool_calls: usage.toolCalls,
        subagent_calls: usage.subagentCalls,
        model_usage: usage.modelUsage as Json,
        notewriter: CLAUDE_NOTEWRITER,
        ...run.ref,
      }),
  );
}

/** Marks a post as flagged by the image screen (GOO-815, migration 188): it
 *  leaves the post list for every notewriter, and its open reader requests
 *  fail. Returns how many requests failed. */
export async function flagItem(itemId: string, reason: string): Promise<number> {
  const { data, error } = await db().rpc("everything_flag_item", { p_item: itemId, p_reason: reason });
  if (error) throw new Error(JSON.stringify(error));
  return data;
}

/** The environment variable through which a post's Claude, and every command
 *  it runs, knows its run row. The draft command stores it on each draft. */
export const RUN_ID_ENV = "CN_RUN_ID";

/** The bot name on the pipeline runs of the Claude note writer. It is the
 *  name of its arm in the X bot A/B test, from when the same writer also
 *  checked X tweets (GOO-527). */
export const CLAUDE_CODE_BOT = "claude-code";

/** Writes the everything_pipeline_runs row of one post's Claude run, with the
 *  post's A/B picks, the way the pipeline writes one per claim. So the same
 *  readouts can compare the arms. It is written when the Claude starts, so
 *  its drafts can point at it. The cost column stays empty, because the daily
 *  spend cap adds it up in dollars, and Claude spends plan usage, not money.
 *  What each attempt would have cost on the API is in everything_claude_runs. */
export async function startPostRun(itemId: string, picks: Record<string, string>): Promise<string> {
  const row = unwrap(
    await db()
      .from("everything_pipeline_runs")
      .insert({ kind: "claude", item_id: itemId, bot_name: CLAUDE_CODE_BOT, outcome: "running", ab_test_picks: picks })
      .select("id")
      .single(),
  );
  return row.id;
}

export async function endPostRun(runId: string, outcome: PostRunOutcome, logs: Record<string, unknown>) {
  check(await db().from("everything_pipeline_runs").update({ outcome, logs: logs as Json }).eq("id", runId));
}

/** Stores one reading of the plan's usage, for the admin dashboard's chart. */
export async function recordUsage(reading: UsageReading) {
  check(
    await db().from("everything_claude_usage").insert({
      notewriter: CLAUDE_NOTEWRITER,
      weekly: reading.weekly,
      weekly_resets_at: reading.weeklyResetsAt,
    }),
  );
}

/** How many drafts Claude saved on an item since a time. */
export async function claudeDraftsSince(itemId: string, since: string): Promise<number> {
  const { count, error } = await db().from("everything_claude_drafts").select("id", { count: "exact", head: true }).eq("item_id", itemId).gte("created_at", since);
  if (error) throw new Error(JSON.stringify(error));
  return count ?? 0;
}

/** The notes Claude posted since a time, newest first, for the daily review. Withdrawn and rejected notes are not posted, so they
 *  are left out. */
export async function postedSince(since: string) {
  return fetchAllRows<{ id: string; note_id: string | null; created_at: string; passage: string; note: string; item: { url: string; title: string | null; project: { slug: string } | null } | null }>(
    () =>
      db()
        .from("everything_claude_drafts")
        .select("id, note_id, created_at, passage, note, item:everything_items(url, title, project:everything_projects(slug))")
        .eq("status", "posted")
        .gte("created_at", since),
    "id",
    { label: "posted drafts" },
  ).then((rows) => rows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)));
}

// ---------------------------------------------------------------------------
// The note judge's answers (GOO-591)
// ---------------------------------------------------------------------------

/** The notes of the last 14 days whose current text the judge has not
 *  answered for and whose post a reader has opened, newest first (migration
 *  226). A rewritten note is judged again. */
export async function draftsToJudge(): Promise<string[]> {
  const { data, error } = await db().rpc("everything_drafts_to_judge");
  if (error) throw new Error(JSON.stringify(error));
  return data.map((row) => row.draft_id);
}

/** The seed of the examples' fixed shuffled order. In the order they were
 *  written, labels come in runs, and a run of one label right before the note
 *  to judge pulls the judge towards it. */
const JUDGE_EXAMPLE_ORDER_SEED = 563;

interface ExampleDraft {
  id: string;
  passage: string;
  context_paragraph: string | null;
  note: string;
  sources: DraftSource[];
  verdict: string | null;
  review_note: string | null;
  note_id: string | null;
  created_at: string;
  item: { url: string; title: string | null; project: { name: string } | null };
}

/** A note's label for the judge's examples: the notes of the review page's
 *  Approved and Disapproved sections. Jim's or Nathan's verdict decides, and
 *  without one the overall rating does. Any other note has no label. */
function exampleOutcome(draft: ExampleDraft, tally: NoteTallyFields | undefined): JudgeExample["outcome"] | null {
  if (draft.verdict === "approved") return "helpful";
  if (draft.verdict === "disapproved") return "not_helpful";
  const status = tally && noteStatus(tally);
  return status === "helpful" || status === "not_helpful" ? status : null;
}

/** The judge's examples: every approved and disapproved note, in a fixed
 *  shuffled order, each with the reviewers' note as its reason. */
export async function judgeExamples(): Promise<JudgeExample[]> {
  const drafts = await fetchAllRows<ExampleDraft>(
    () =>
      db()
        .from("everything_claude_drafts")
        .select("id, passage, context_paragraph, note, sources, verdict, review_note, note_id, created_at, item:everything_items(url, title, project:everything_projects(name))")
        .eq("outcome", "note")
        .in("status", ["posted", "removed"]),
    "id",
    { label: "judge example drafts" },
  );
  const tallies = await fetchInBatches<NoteTallyFields & { id: string }>(
    (chunk) => db().from("everything_notes").select("id, helpful_count, somewhat_helpful_count, not_helpful_count, author_id").in("id", chunk),
    drafts.flatMap((d) => (d.note_id ? [d.note_id] : [])),
    "id",
  );
  const tallyById = new Map(tallies.map((t) => [t.id, t]));
  const labelled = drafts
    .flatMap((d) => {
      const outcome = exampleOutcome(d, d.note_id ? tallyById.get(d.note_id) : undefined);
      return outcome ? [{ draft: d, outcome }] : [];
    })
    .sort((a, b) => (a.draft.created_at < b.draft.created_at ? 1 : -1))
    .map(({ draft: d, outcome }) => ({
      draftId: d.id,
      outcome,
      reason: d.review_note,
      post: { title: d.item.title, url: d.item.url, creator: d.item.project?.name ?? null },
      passage: d.passage,
      contextParagraph: d.context_paragraph,
      note: d.note,
      sources: d.sources,
    }));
  return shuffled(labelled, JUDGE_EXAMPLE_ORDER_SEED);
}

/** A draft as the judge reads it. */
export async function readJudgedNote(draftId: string): Promise<JudgedNote> {
  const d = unwrap(
    await db()
      .from("everything_claude_drafts")
      .select("passage, context_paragraph, note, sources, item:everything_items(url, title, project:everything_projects(name))")
      .eq("id", draftId)
      .single(),
  );
  const item = d.item as unknown as { url: string; title: string | null; project: { name: string } | null };
  return {
    post: { title: item.title, url: item.url, creator: item.project?.name ?? null },
    passage: d.passage,
    contextParagraph: d.context_paragraph,
    note: d.note,
    sources: d.sources as unknown as DraftSource[],
  };
}

/** Stores the judge's answer for the text it judged. */
export async function saveJudgement(draftId: string, note: string, judgement: Judgement) {
  check(
    await db()
      .from("everything_claude_judgements")
      .upsert({ draft_id: draftId, note, p_helpful: judgement.pHelpful, p_impactful: judgement.pImpactful, reasoning: judgement.reasoning, judged_at: new Date().toISOString() }),
  );
}
