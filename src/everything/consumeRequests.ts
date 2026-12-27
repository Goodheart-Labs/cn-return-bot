/**
 * Turns reader requests into pipeline work. The everything-priority-feeds
 * workflow runs this at the start of every cycle, before anything is enqueued
 * from the feeds. Both consumers are cheap and run even on a day whose spend
 * cap is already reached. The one exception to "no LLM here" is the small
 * Flash call that trims a captured page text down to its article. That call is
 * skipped once the day's reader budget is spent, and the item keeps the raw
 * capture.
 *
 * Note requests ("check this page") become requested posts, which go to the
 * top of the post list (GOO-791). A request for a page we already ingested
 * resolves against that item instead: a waiting post is marked requested, a
 * finished one marks the request done, and an errored one is put back in the
 * queue. A request on selected words
 * always puts its page in the queue, even when the page was already checked
 * in full, because the whole-page check can have passed over those words.
 *
 * A request that cannot be consumed is marked on its own row with the reason.
 * Nothing is retried silently; a human can set a row back to "pending" after
 * fixing the cause.
 *
 * What a reader's device sent (the page's title, its text, selected words) is
 * never written where the public can read it (CN-039). An item made from it is
 * marked `text_captured`, and the database keeps its title and text in the
 * closed table everything_item_captures (migration 230). A post on X is only
 * taken when X shows it to everyone.
 *
 * Usage:
 *   bun run src/everything/consumeRequests.ts
 */

import "dotenv/config";
import { canonicalizePageUrl, extractYoutubeVideoId } from "../everything-core/pageUrls";
import { canonicalFeed, substackFeedOfPage, type CanonicalFeed } from "./feedUrls";
import { WEB_PROJECT_SLUG } from "../everything-core/projects";
import { PASSAGE_CHECK } from "../everything-core/requestProgress";
import { isWholePageChecked } from "../everything-core/wholePageChecked";
import { group } from "./logFormat";
import { cleanCapturedPageText } from "./pipeline/cleanCapturedText";
import { requestBudgetExhausted } from "./spendCap";
import { isOnX, tweetAddress, tweetVisibility } from "./tweetVisibility";
import {
  fetchPendingNoteRequests,
  findItemForPageUrl,
  insertItemRun,
  insertQueuedItem,
  markItemRequested,
  promoteItemToWholePage,
  requeueItem,
  resolveNoteRequest,
  resolveProjectId,
  type NoteRequestRow,
} from "./db";
import type { ItemSource } from "./types";

/** A requested YouTube video is its own source kind, because the worker
 *  fetches its transcript and cues for timestamped claims. Every other page is
 *  a plain `web` item that the worker fetches through the X pipeline's
 *  web-fetch ladder, Substack posts included — no special-casing. */
export function classifyRequestSource(pageUrl: string): ItemSource {
  return extractYoutubeVideoId(pageUrl) ? "youtube" : "web";
}

/** The creator a requested page belongs to. The extension names the creator
 *  when it can tell, which covers custom-domain Substacks, YouTube videos and
 *  forum posts. That value comes from an anonymous client, so it counts only
 *  when it parses as a creator feed. A request that names no creator, such as
 *  one from an extension copy older than migration 110, still gets its
 *  creator when the page sits on a *.substack.com subdomain. */
function creatorOfRequest(request: Pick<NoteRequestRow, "feed_url" | "page_url">): CanonicalFeed | null {
  return (request.feed_url ? canonicalFeed(request.feed_url) : null) ?? substackFeedOfPage(request.page_url);
}

/** The project a newly requested page goes under: its creator's, created if we
 *  have never met them, or the catch-all "Around the web" for a page that has
 *  no creator we know how to follow. */
export async function projectForRequest(request: Pick<NoteRequestRow, "feed_url" | "page_url">): Promise<string> {
  const creator = creatorOfRequest(request);
  return creator
    ? resolveProjectId({ slug: creator.project_slug, feedUrl: creator.feed_url })
    : resolveProjectId({ slug: WEB_PROJECT_SLUG });
}

/** A Google Doc, the one kind of Google page the rule lets through. */
const isGoogleDoc = (pageUrl: string) => /^https?:\/\/docs\.google\.com\//i.test(pageUrl);

/** What became of one reader request. `queued` covers every way a page ends up
 *  waiting for the worker: enqueued fresh, promoted to a whole-page check, or
 *  bumped up the queue. `deferred` is a page a worker is holding right now, or
 *  a post on X that X could not vouch for just now, so the request stays
 *  pending for the next cycle. `refused` is a post on X that is not public. */
export type NoteRequestOutcome = {
  kind: "queued" | "already_checked" | "deferred" | "refused";
  detail: string;
};

/** The status_reason of a request for a post on X that not everyone can see. */
export const NOT_PUBLIC_POST_REASON = "this post is not public, so we do not check it";

/** The status_reason of a request that is this old while X still does not say
 *  whether its post is public. It fails then, so the reader gets an answer and
 *  a person sees the row. The age counts from when the request came in, so a
 *  request that was already old when intake first saw it, or one set back to
 *  "pending" by hand, gets only the two asks of one cycle. */
export const VISIBILITY_UNKNOWN_REASON = "X did not say whether this post is public";
const VISIBILITY_WAIT_MS = 30 * 60_000;
const VISIBILITY_SECOND_ASK_MS = 2_000;

/** Consumes one note request. Exported for the tests, which mock the db module
 *  underneath it and pass their own answer for whether a post on X is public. */
export async function consumeNoteRequest(
  rawRequest: NoteRequestRow,
  isPublicTweet: typeof tweetVisibility = tweetVisibility,
  now: Date = new Date(),
  pause: (ms: number) => Promise<unknown> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<NoteRequestOutcome> {
  // Older extension versions and other clients may send an address that still
  // carries tracking parameters, such as The New Yorker's _sp. Stored that
  // way, the page is never found under its plain address (GOO-507).
  const request = { ...rawRequest, page_url: canonicalizePageUrl(rawRequest.page_url, null) };
  // A reader who follows a protected account sees its posts, and so does the
  // extension. Such a post is refused, with whatever the request carried, and
  // while X does not answer the request waits: an unknown is never public.
  if (tweetAddress(request.page_url)) {
    let visibility = await isPublicTweet(request.page_url);
    if (visibility === "unknown") {
      // One hiccup must not decide it, least of all for a request that is
      // already past the age limit.
      await pause(VISIBILITY_SECOND_ASK_MS);
      visibility = await isPublicTweet(request.page_url);
    }
    if (visibility === "not_public") {
      await resolveNoteRequest(request.id, "skipped", NOT_PUBLIC_POST_REASON, null);
      return { kind: "refused", detail: `not a public post, refused: ${request.page_url}` };
    }
    if (visibility === "unknown") {
      const waitedMs = request.created_at ? now.getTime() - new Date(request.created_at).getTime() : 0;
      if (waitedMs < VISIBILITY_WAIT_MS) {
        return { kind: "deferred", detail: `X did not say whether the post is public, request stays pending: ${request.page_url}` };
      }
      await resolveNoteRequest(request.id, "error", VISIBILITY_UNKNOWN_REASON, null);
      return { kind: "refused", detail: `the request is over 30 minutes old and X still does not say whether the post is public, failed: ${request.page_url}` };
    }
  } else if (isOnX(request.page_url) || isGoogleDoc(request.page_url)) {
    // Any other page on X the rule lets through is a long-form article, and a
    // Google Doc is as often private as shared. Nothing vouches for either,
    // so the words the reader's session showed are dropped and the worker
    // reads the page itself, which only works for one everyone can open.
    request.page_text = null;
    request.selection = null;
  }
  const existing = await findItemForPageUrl(request.page_url);
  // The note writer finds the passages readers asked about by this reason,
  // reads their own words on why, and resolves each request once it is done.
  const passageReason = request.selection ? PASSAGE_CHECK.running : null;
  if (existing) {
    // A worker is holding this item right now. Taking the row away mid-run
    // would race it, so the request stays pending and the next cycle retries.
    if (existing.status === "processing") {
      return { kind: "deferred", detail: `a worker is on it now, request stays pending: ${request.page_url}` };
    }
    // Only a page that was read in full refuses the request. An item that
    // exists because a reader wrote a note on the page, or because one
    // paragraph was checked, is promoted to a whole-page check instead.
    if (isWholePageChecked(existing)) {
      if (!request.selection) {
        await resolveNoteRequest(request.id, "done", "page was already checked", existing.id);
        return { kind: "already_checked", detail: `already checked: ${request.page_url}` };
      }
      // The whole-page check may have found no claim in the selected passage,
      // or rated it true and skipped it. So the page goes back in the queue,
      // and the note writer checks only the passages readers asked about.
      await requeueItem(existing.id);
      await markItemRequested(existing.id);
      await resolveNoteRequest(request.id, "enqueued", passageReason, existing.id);
      return { kind: "queued", detail: `requeued a checked page for a selected passage: ${request.page_url}` };
    }
    if (existing.checked_scope !== "page") {
      // The promotion overwrites full_text. A paragraph item's old text would
      // make the worker re-check the same paragraph and then record it as a
      // whole-page check. The fresh capture is used when the request carries
      // one; without it the worker fetches the page itself.
      const source = classifyRequestSource(request.page_url);
      let fullText = source === "youtube" ? null : (request.page_text ?? null);
      if (fullText) {
        const cleaned = await cleanCaptureWithinBudget(fullText);
        fullText = cleaned.text;
        await recordCaptureCost(existing.id, cleaned.costUsd);
      }
      await promoteItemToWholePage(existing.id, fullText, { requested: true });
      // A paragraph request on an existing item cannot be honoured as a
      // paragraph check, because one item holds one body text. The whole page
      // contains the paragraph, so it is checked instead, and the note writer
      // still sees which passage the reader asked about.
      await resolveNoteRequest(request.id, "enqueued", passageReason, existing.id);
      return { kind: "queued", detail: `promoted existing item to a whole-page check: ${request.page_url}` };
    }
    // A whole-page item that is queued or errored goes back in the queue as
    // requested. Its full_text stays as it is. A Substack item's RSS body
    // must survive, because CI cannot fetch Substack pages itself.
    if (existing.status === "error") await requeueItem(existing.id);
    await markItemRequested(existing.id);
    await resolveNoteRequest(request.id, "enqueued", passageReason, existing.id);
    return { kind: "queued", detail: `marked existing item as requested: ${request.page_url}` };
  }

  const source = classifyRequestSource(request.page_url);
  // A request on a highlighted paragraph checks exactly that paragraph, never
  // the whole page: the selection becomes the item's text. A whole-page
  // request uses the page text the extension captured, run through the
  // article-only cleanup, because the raw capture drags in comments and
  // sidebars. Without either, the worker fetches the page itself — through
  // the web-fetch ladder for a text page, or as transcript and cues for a
  // YouTube video.
  let fullText = request.selection ?? (source === "youtube" ? undefined : request.page_text ?? undefined);
  let captureCostUsd = 0;
  if (fullText && fullText === request.page_text) {
    const cleaned = await cleanCaptureWithinBudget(fullText);
    fullText = cleaned.text;
    captureCostUsd = cleaned.costUsd;
  }

  // A text here came from the reader's device, so the item is marked and the
  // database closes its title and text. Without one the worker reads the page
  // itself and takes the title from that read: the reader's own tab title
  // never goes into the public row.
  const captured = fullText !== undefined;
  const itemId = await insertQueuedItem({
    project_id: await projectForRequest(request),
    source,
    url: request.page_url,
    title: captured ? request.page_title || undefined : undefined,
    full_text: fullText,
    text_captured: captured,
    requested_since: new Date().toISOString(),
    checked_scope: request.selection ? "paragraph" : "page",
  });
  await recordCaptureCost(itemId, captureCostUsd);
  await resolveNoteRequest(request.id, "enqueued", passageReason, itemId);
  return { kind: "queued", detail: `enqueued [${source}]: ${request.page_url}` };
}

/** The capture cleanup is reader spend, so it waits for the reader budget like
 *  every other paid step of a request. A day without budget left keeps the raw
 *  capture instead. */
async function cleanCaptureWithinBudget(pageText: string): Promise<{ text: string; costUsd: number }> {
  if (await requestBudgetExhausted()) return { text: pageText, costUsd: 0 };
  return cleanCapturedPageText(pageText);
}

/** Writes what the capture cleanup cost against the item, so the daily spend cap
 *  counts it. Nothing is written when no cleanup call was made. */
async function recordCaptureCost(itemId: string, costUsd: number): Promise<void> {
  if (costUsd > 0) await insertItemRun(itemId, "capture_cleanup", costUsd, "reader");
}

export async function consumeNoteRequests(): Promise<void> {
  const pending = await fetchPendingNoteRequests();
  // Every count in the run log says what period it covers. These are the
  // requests that arrived since the last cycle drained the inbox, which is not
  // the same as "today" and not the same as "ever".
  console.log("\nREADER REQUESTS · new since the last cycle");
  if (pending.length === 0) {
    console.log("  none");
    return;
  }
  const counts = { queued: 0, already_checked: 0, deferred: 0, refused: 0 };
  let failed = 0;
  const detail: string[] = [];
  for (const request of pending) {
    try {
      const outcome = await consumeNoteRequest(request);
      counts[outcome.kind]++;
      detail.push(`     ${outcome.detail}`);
    } catch (err: any) {
      // A broken request must not block the rest of the inbox. The failure is
      // recorded on the request row, where a human sees it and can set the row
      // back to pending after fixing the cause.
      await resolveNoteRequest(request.id, "error", err?.message ?? "unknown", null);
      failed++;
      detail.push(`     could not read ${request.page_url}: ${err?.message}`);
    }
  }
  const { queued, already_checked, deferred, refused } = counts;
  console.log(`  ${queued} page${queued === 1 ? "" : "s"} readers asked for ${queued === 1 ? "is" : "are"} now in the queue`);
  if (already_checked > 0) {
    console.log(`  ${already_checked} pointed at a page we had already checked, so we answered without redoing it`);
  }
  if (deferred > 0) {
    console.log(`  ${deferred} pointed at a page a worker is checking right now, or at a post X did not answer for, so ${deferred === 1 ? "it waits" : "they wait"} for the next cycle`);
  }
  if (refused > 0) {
    console.log(`  ${refused} pointed at a post on X that is not public, or that X would not answer for, so we refused ${refused === 1 ? "it" : "them"}`);
  }
  console.log(`  ${failed} could not be read`);
  const detailLog = group(`each of the ${pending.length}`, detail);
  if (detailLog) console.log(detailLog);
}

export async function consumeRequests(): Promise<void> {
  await consumeNoteRequests();
}

if (import.meta.main) {
  consumeRequests().catch((err) => {
    console.error("[consumeRequests] Fatal error:", err);
    process.exit(1);
  });
}
