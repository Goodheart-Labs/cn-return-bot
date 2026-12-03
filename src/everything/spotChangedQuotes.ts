/**
 * Finds posts that changed where one of our notes quotes them, and records
 * what the post says there now in everything_claims.updated_quote (migrations
 * 056 and 200). The note's card then shows "the source has since been updated
 * and now reads", and the note is listed on commonnotes.net/corrections.
 *
 * It reads again every text post with a passage quoted by a visible note that
 * has a Helpful vote, and compares each passage with the post as it reads now
 * (changedQuote.ts). It writes only when the text around the passage is still
 * there and other words stand in its place. The author may also have reworded
 * the start of what follows. A passage that was removed, or rewritten with its
 * surroundings, is only counted in the log. The extension stops showing a note
 * once its passage is marked changed.
 *
 *   bun run src/everything/spotChangedQuotes.ts [--dry-run]
 *
 * From GitHub: the workflow "Spot Changed Quotes" runs this once a day.
 */
import "dotenv/config";
import { getSupabaseClient } from "../api/supabaseClient";
import { fetchAllRows } from "../everything-core/paging";
import { compareQuote, type QuoteVerdict } from "./changedQuote";
import { readPage } from "../pipeline/fetch/readPage";
import { parsePostUrl } from "../pipeline/fetch/sites/forum";
import { isSubstackPostUrl } from "../pipeline/fetch/sites/substack";
import type { PageRead } from "../service/contract";
import { fetchItem } from "./db";
import { articleText } from "./worker";

interface Candidate {
  claim_id: string;
  item_id: string;
  context_quote: string;
  url: string;
}

/** How often a post is read before we give up on reading it through its
 *  site's API. Substack's API sometimes refuses the services box for a moment,
 *  and readPage then falls back to the fetch ladder or Jina Reader. */
const API_ATTEMPTS = 3;
const API_RETRY_WAIT_MS = 10_000;

/** Whether the post's site has an API that gives its text. */
const hasSiteApi = (url: string): boolean => isSubstackPostUrl(url) || parsePostUrl(url) !== null;

/** The post as it reads now, or null when it cannot be read. A post whose
 *  site has an API is compared only as the API gives it. The fetch ladder and
 *  Jina Reader give markdown made from the rendered page, which differs from
 *  the stored text in small ways, so a passage could look changed when it is
 *  not. A page without such an API was stored from the ladder too, so the
 *  ladder's reading compares fine. */
async function readNow(url: string): Promise<string | null> {
  for (let attempt = 1; ; attempt++) {
    let read: PageRead;
    try {
      read = await readPage(url);
    } catch (err) {
      console.log(`unreadable: ${url}: ${(err as Error).message}`);
      return null;
    }
    if (read.type !== "page") {
      console.log(`unreadable: ${url}: ${read.type}`);
      return null;
    }
    const { kind } = read.page.source;
    if (kind === "substack" || kind === "forum" || !hasSiteApi(url)) return articleText(read.page);
    if (attempt === API_ATTEMPTS) {
      console.log(`unreadable: ${url}: read only through ${kind}`);
      return null;
    }
    await Bun.sleep(API_RETRY_WAIT_MS);
  }
}

async function recordChange(claimId: string, nowReads: string): Promise<void> {
  // Only a claim nobody marked in the meantime is written.
  const { error } = await getSupabaseClient().from("everything_claims").update({ updated_quote: nowReads }).eq("id", claimId).is("updated_quote", null).is("quote_updated_at", null);
  if (error) throw new Error(`Supabase: ${error.message}`);
}

async function checkPost(candidates: Candidate[], dryRun: boolean, counts: Record<string, number>): Promise<void> {
  const { item_id: itemId, url } = candidates[0]!;
  const stored = (await fetchItem(itemId)).full_text;
  const live = stored === null ? null : await readNow(url);
  for (const candidate of candidates) {
    const verdict: QuoteVerdict | { kind: "unreadable" } = live === null ? { kind: "unreadable" } : compareQuote(candidate.context_quote, stored!, live);
    counts[verdict.kind] = (counts[verdict.kind] ?? 0) + 1;
    if (verdict.kind === "still_there" || verdict.kind === "not_in_stored" || verdict.kind === "unreadable") continue;
    console.log(`${verdict.kind}: ${url}\n  was: ${candidate.context_quote}${verdict.kind === "changed" ? `\n  now: ${verdict.nowReads}` : ""}`);
    if (verdict.kind === "changed" && !dryRun) await recordChange(candidate.claim_id, verdict.nowReads);
  }
}

if (import.meta.main) {
  const dryRun = process.argv.includes("--dry-run");
  const candidates = await fetchAllRows<Candidate>(() => getSupabaseClient().rpc("everything_quote_check_candidates"), "claim_id", { label: "quote check candidates" });
  const byPost = Map.groupBy(candidates, (candidate) => candidate.item_id);
  const counts: Record<string, number> = {};
  // One post at a time. Substack refuses its API to the services box when
  // several reads come at once, and the job then gets only fallback reads.
  for (const post of byPost.values()) {
    try {
      await checkPost(post, dryRun, counts);
    } catch (err) {
      counts.failed_posts = (counts.failed_posts ?? 0) + 1;
      console.log(`failed: ${post[0]!.url}: ${(err as Error).message}`);
    }
  }
  console.log(`${candidates.length} passages on ${byPost.size} posts${dryRun ? " (dry run, nothing written)" : ""}: ${JSON.stringify(counts)}`);
  if (counts.failed_posts) process.exit(1);
}
