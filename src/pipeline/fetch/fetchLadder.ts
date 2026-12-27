import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
import { extractText, getDocumentProxy } from "unpdf";
import type { LadderAnswer } from "../../service/contract";
import { stripNullChars } from "../../utils/stripNullChars";
import { getBrowser } from "../utils/browserManager";
import { isWebUrl } from "../utils/webUrl";
import { openPastBotCheck } from "./botCheck";

/**
 * The fetch ladder: the free steps that read an outside page. On the services
 * machine only the sandboxed fetcher runs this (src/service/fetch/main.ts),
 * because it downloads and parses pages from strangers. readPage in
 * readPage.ts asks the fetcher for it, and runs it in its own process where
 * there is no fetcher.
 *
 * The tiered ladder that `fetchPageWithLadder` walks. It was measured against the 21
 * fetch failures from the iter-2 evaluation run. The earlier ladder tried a
 * desktop user agent, then a mobile one on a 4xx, then Wayback, and it recovered
 * 7 of those 21, which is 33 percent. The ladder below recovers 18 of the same
 * 21, which is 86 percent.
 *
 *   1. An HTTP fetch with the desktop user agent and a rich set of browser-like
 *      headers.
 *   2. If the answer is blocked, too short, or a login wall, retry with the
 *      mobile user agent. This defeats most of the 401 and 403 walls on news
 *      sites such as Reuters and AFP, because they fingerprint the user agent
 *      family.
 *   3. If it is still blocked, retry with the Googlebot user agent. Some sites
 *      let Googlebot through for the sake of their search ranking.
 *   4. If it is still blocked, read a Wayback Machine snapshot.
 *   5. If it is still blocked, read an archive.ph snapshot. That site has
 *      captures of paywalled pages Wayback is refused on.
 *   6. Render the page with headless Chromium through the shared
 *      browserManager. This catches single-page apps that only work with
 *      JavaScript, sites that answer 403 to a plain HTTP request but render
 *      fine for a real browser, and sites behind a bot check that lets a real
 *      browser through (botCheck.ts). It costs about 3 seconds, so it only
 *      runs when steps 1 to 5 have all failed.
 *
 * The HTML each step produces goes through `classifyContent`. That function
 * counts a 200 OK whose body is a login wall as a failure, so we never accept a
 * Facebook, Instagram or Reddit shell page as a valid source. Social media URLs
 * normally never reach the ladder at all. The media cascade in
 * `sourceVerifier.ts` handles them first with yt-dlp, gallery-dl and Gemini. This
 * fetcher only sees such a URL when that cascade fell through.
 */

// A header set that looks like a real browser. The Sec-Fetch-* headers together
// with Upgrade-Insecure-Requests get us past most anti-bot checks that ask
// whether this is a real browser, short of the ones that need JavaScript to run.
// We deliberately set no Accept-Encoding header here. That leaves the choice to
// fetch() and avoids the edge cases Bun has when it decodes brotli.
export const BROWSER_HEADERS = {
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
  DNT: "1",
} as const;

export const FETCH_UAS = {
  desktop:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  mobile:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  googlebot:
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
} as const;

const MIN_GOOD_CONTENT_CHARS = 300;
const FETCH_TIMEOUT_MS = 15_000;
const BROWSER_RENDER_TIMEOUT_MS = 20_000;
const FIRST_ERROR_STATUS = 400;

const turndown = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced" });

// Patterns that mark a login wall or an anti-bot interstitial page. A body that
// came back 200 OK and matches two or more of them counts as a wall. That is
// better than returning "Facebook\nLog In" as a successful source.
const WALL_PATTERNS = [
  "log in to facebook",
  "log in or sign up",
  "log into facebook",
  "please wait for verification",
  "facebook this browser isn",
  "javascript is not available",
  "you must log in to continue",
  "anmelden", // German
  "registrieren", // German
  "datadome",
  "captcha",
  // archive.ph's own CAPTCHA page, which it shows our servers instead of a
  // snapshot. Before these two, it matched only "captcha" and passed as the
  // article, so the ladder never reached headless Chromium.
  "one more step",
  "please complete the security check",
  "verifying you are human",
  "checking your browser",
  // Cloudflare's challenge page. Jina Reader can come back with it, padded out
  // with the challenge's script, when it could not pass the challenge either.
  "just a moment...",
  "are you a robot",
  "this browser isn't supported",
  // Cookie and consent gateways answer 200 with a privacy prompt instead of the
  // article we asked for. Yahoo's "guce" subdomain is the one we hit most often.
  // IAB Transparency is the standard framework these prompts are built on.
  "datenschutzeinstellungen", // German, on Yahoo and other guce.com consent walls
  "iab transparency",
  "guce.advertising",
  "consent.yahoo",
  "manage your privacy settings",
] as const;

function looksLikeWall(text: string): boolean {
  if (!text) return false;
  const head = text.toLowerCase().slice(0, 2000);
  let hits = 0;
  for (const p of WALL_PATTERNS) if (head.includes(p)) hits++;
  return hits >= 2;
}

interface RawFetchResult {
  ok: boolean;
  status?: number;
  contentType?: string;
  body?: string;
  error?: string;
  /** The URL the body came from, after redirects. Differs from the requested
   *  URL on the archive steps, where it is the snapshot's own address. */
  finalUrl?: string;
}

async function rawFetch(url: string, ua: string): Promise<RawFetchResult> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": ua, ...BROWSER_HEADERS },
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const contentType = response.headers.get("content-type") ?? "";
    const finalUrl = response.url || url;
    if (!response.ok) return { ok: false, status: response.status, contentType, finalUrl };
    if (contentType.includes("application/pdf") || contentType.includes("application/x-pdf")) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      const text = await pdfBytesToText(bytes);
      if (!text) return { ok: false, status: response.status, contentType, finalUrl, error: "PDF parse produced no text" };
      // Everything downstream treats the body as HTML, because Readability runs
      // on it. So we wrap the extracted text in a minimal piece of HTML. When
      // Readability finds nothing in that wrapper, classifyContent falls back to
      // stripping the tags as raw text.
      return { ok: true, status: response.status, contentType, finalUrl, body: `<pre>${escapeHtml(text)}</pre>` };
    }
    if (!contentType.includes("text/") && !contentType.includes("json") && !contentType.includes("xml")) {
      return { ok: false, status: response.status, contentType, finalUrl };
    }
    const body = await response.text();
    return { ok: true, status: response.status, contentType, finalUrl, body };
  } catch (err: any) {
    return { ok: false, error: err?.message?.slice(0, 200) ?? "unknown" };
  }
}

async function pdfBytesToText(bytes: Uint8Array): Promise<string> {
  // We use unpdf because it is an ESM package and works well under Bun. We do not
  // need the page structure, so we join the text of every page into one string.
  // The Readability and markdown code downstream treats it as raw text inside a
  // <pre> element.
  try {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: true });
    return pdfPagesToText(text);
  } catch {
    return "";
  }
}

/** Joins a PDF's pages into one text. Some PDFs carry U+0000 inside their text
 *  (Cyrillic lecture slides did on 2026-12-23), and Postgres refuses to store it,
 *  so the post failed on every try with `unsupported Unicode escape sequence`. */
export function pdfPagesToText(text: string | string[]): string {
  return stripNullChars(Array.isArray(text) ? text.join("\n") : text).trim();
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function htmlToMarkdown(html: string): string {
  // We try Readability first because it gives the best result. When it returns
  // nothing meaningful, which happens on single-page apps and login walls, we
  // fall back to stripping the tags ourselves. This function only renders the
  // page. The caller's classifier decides whether the result is good enough.
  try {
    const { document } = parseHTML(html);
    const article = new Readability(document).parse();
    if (article?.content) {
      const titleLine = article.title ? `# ${article.title}\n\n` : "";
      return titleLine + turndown.turndown(article.content);
    }
  } catch {}
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

type ContentClass = "good" | "wall" | "thin";

function classifyContent(html: string | undefined): { cls: ContentClass; markdown: string } {
  if (!html) return { cls: "thin", markdown: "" };
  const markdown = htmlToMarkdown(html);
  return { cls: looksLikeWall(html) ? "wall" : classifyMarkdown(markdown), markdown };
}

export function classifyMarkdown(markdown: string): ContentClass {
  if (looksLikeWall(markdown)) return "wall";
  if (markdown.length < MIN_GOOD_CONTENT_CHARS) return "thin";
  return "good";
}

/** Exported for the daily site checks. */
export async function tryWayback(originalUrl: string): Promise<RawFetchResult> {
  try {
    const availabilityResp = await fetch(
      `https://archive.org/wayback/available?url=${encodeURIComponent(originalUrl)}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    if (!availabilityResp.ok) return { ok: false, status: availabilityResp.status, error: "wayback availability lookup failed" };
    const data: any = await availabilityResp.json();
    const snapshotUrl: string | undefined = data?.archived_snapshots?.closest?.url;
    if (!snapshotUrl) return { ok: false, error: "no wayback snapshot available" };
    return rawFetch(snapshotUrl, FETCH_UAS.desktop);
  } catch (err: any) {
    return { ok: false, error: err?.message?.slice(0, 200) ?? "wayback error" };
  }
}

async function tryArchiveIs(originalUrl: string): Promise<RawFetchResult> {
  // The `/newest/<url>` path on archive.ph redirects to the most recent snapshot.
  // That site often has captures of paywalled pages that Wayback does not have.
  try {
    return await rawFetch(`https://archive.ph/newest/${originalUrl}`, FETCH_UAS.desktop);
  } catch (err: any) {
    return { ok: false, error: err?.message?.slice(0, 200) ?? "archive.is error" };
  }
}

async function tryBrowserRender(url: string): Promise<RawFetchResult> {
  // Render the page in a real Chromium through the shared browser. This defeats
  // the client-side anti-bot walls, such as the one on TrueAchievements, that
  // answer 403 to a plain HTTP request. Each call gets its own browser context,
  // so cookies and other state from one fetch cannot leak into the next. The
  // browser sends its own headers. BROWSER_HEADERS are those of a page load,
  // and forced onto every request they also went out with the requests of a
  // bot check's script, which Vercel's check then refused (GOO-832).
  let context: import("playwright").BrowserContext | null = null;
  try {
    const browser = await getBrowser();
    context = await browser.newContext({
      userAgent: FETCH_UAS.desktop,
      viewport: { width: 1280, height: 800 },
      locale: "en-US",
    });
    const page = await context.newPage();
    const status = (await openPastBotCheck(page, url)).status();
    await page.waitForLoadState("domcontentloaded", { timeout: BROWSER_RENDER_TIMEOUT_MS });
    // Wait a moment so that content rendered by JavaScript can appear. Sites like
    // TrueAchievements hydrate quickly.
    await page.waitForTimeout(1_500);
    const body = await page.content();
    return { ok: status < FIRST_ERROR_STATUS, status, contentType: "text/html", body };
  } catch (err: any) {
    return { ok: false, error: err?.message?.slice(0, 200) ?? "browser render error" };
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

/** Walks the ladder for one page. The fetcher runs this, and so does a
 *  process that has no fetcher. */
export async function fetchPageWithLadder(url: string): Promise<LadderAnswer> {
  if (!isWebUrl(url)) return { ok: false, diagnostic: "only http and https addresses are fetched" };
  return runFetchLadder(url);
}

async function runFetchLadder(url: string): Promise<LadderAnswer> {
  const attempts: Array<{ label: string; cls: ContentClass | "fail"; status?: number; chars: number }> = [];

  // Steps 1 to 3 are the HTTP ladder with three user agents. We stop as soon as
  // one of them yields content that classifies as good.
  const httpLadder: Array<[string, string]> = [
    ["desktop", FETCH_UAS.desktop],
    ["mobile", FETCH_UAS.mobile],
    ["googlebot", FETCH_UAS.googlebot],
  ];
  for (const [label, ua] of httpLadder) {
    const r = await rawFetch(url, ua);
    if (r.ok && r.body) {
      const { cls, markdown } = classifyContent(r.body);
      attempts.push({ label, cls, status: r.status, chars: markdown.length });
      if (cls === "good") return { ok: true, html: r.body, markdown, fetchedUrl: url, via: null };
    } else {
      attempts.push({ label, cls: "fail", status: r.status, chars: 0 });
    }
  }

  // Steps 4 and 5 are the archive fallbacks. Wayback comes first because it has
  // the widest coverage. archive.ph comes second and covers the sites Wayback
  // cannot capture, which are often paywalled.
  for (const archive of [["wayback", tryWayback] as const, ["archive.ph", tryArchiveIs] as const]) {
    const [archiveLabel, fn] = archive;
    const r = await fn(url);
    if (r.ok && r.body) {
      const { cls, markdown } = classifyContent(r.body);
      attempts.push({ label: archiveLabel, cls, status: r.status, chars: markdown.length });
      if (cls === "good") {
        // The requested URL is dead or blocked. We read the snapshot instead, so
        // the snapshot is the URL a note may cite, not the original.
        return { ok: true, html: r.body, markdown, fetchedUrl: r.finalUrl ?? url, via: `${archiveLabel} snapshot` };
      }
    } else {
      attempts.push({ label: archiveLabel, cls: "fail", status: r.status, chars: 0 });
    }
  }

  // Step 6 renders the page in a real browser. It is slow, about 3 seconds plus
  // the wait for JavaScript to settle, so it only runs once every HTTP path and
  // archive path has failed.
  const browser = await tryBrowserRender(url);
  if (browser.ok && browser.body) {
    const { cls, markdown } = classifyContent(browser.body);
    attempts.push({ label: "browser", cls, status: browser.status, chars: markdown.length });
    if (cls === "good") return { ok: true, html: browser.body, markdown, fetchedUrl: url, via: "headless browser" };
  } else {
    attempts.push({ label: "browser", cls: "fail", status: browser.status, chars: 0 });
  }

  // Nothing produced good content. We return the most informative diagnostic we
  // have. A wall or a thin result says more than a ladder of plain failures, so
  // we prefer it. The verifier uses this to decide whether to reject the source.
  const best = attempts.find((a) => a.cls === "wall" || a.cls === "thin");
  if (best) {
    const tag = best.cls === "wall" ? "login wall / anti-bot block" : "thin content";
    return { ok: false, diagnostic: `${tag} (${best.label}, ${best.chars} chars)` };
  }
  const last = attempts[attempts.length - 1];
  const failure = last?.status
    ? `HTTP ${last.status} (last attempt: ${last.label})`
    : `all ${attempts.length} attempts failed`;
  return { ok: false, diagnostic: failure };
}

