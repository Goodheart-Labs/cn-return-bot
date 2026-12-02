/**
 * Opens every article link of the casebook in a real browser without a
 * subscription, and lists the links a reader may not get to read.
 *
 *   bun run src/scripts_jim/2026_12_01_epistemics_post_examples/paywall_check.ts [url...]
 *
 * With addresses as arguments it checks those instead of the casebook's links.
 *
 * Our page reader cannot do this check. It fetches a page from the server, and
 * many sites send the whole article and let a script in the browser cover it
 * with a subscription form. So the reader gets the text of a page that a
 * person cannot read. That is how a Boston.com link was passed on as free.
 *
 * The script only points at suspects. It saves a screenshot of each page in
 * ~/dev/data/goo-899/paywall, and a person has to look at the listed ones. A
 * site that shows a robot check to this browser cannot be judged at all. A
 * site that lets a reader open a few articles a month shows the whole article
 * on the first visit and a short one later, so run the check twice.
 */

import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, devices, type BrowserContext } from "playwright";
import { HIDE_AUTOMATION_FLAG } from "../../pipeline/utils/browserManager";

const SCREENSHOT_DIR = join(homedir(), "dev/data/goo-899/paywall");
const PAGES_AT_ONCE = 5;
const LOAD_TIMEOUT_MS = 45_000;
/** Paywalls and cookie dialogs are put on the page by scripts after it loads. */
const SETTLE_MS = 8_000;
/** A news article with its page furniture has more visible text than this. */
const MIN_ARTICLE_CHARACTERS = 4_000;
const VIDEO_AND_POST_SITES = ["youtube.com", "youtu.be", "x.com", "tiktok.com"];
const WALL_WORDS = /to keep reading|to continue reading|subscribe to (continue|read|keep)|already a .{0,40}subscriber|unlock unlimited|free articles? (left|remaining)|(sign in|register) to (continue|read)/i;
const ROBOT_CHECK_WORDS = /confirm you are human|verify you are human|unusual activity|you have been blocked|verification required|checking your browser/i;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

type CasebookLink = { url: string };
type Casebook = { examples: { claim_links?: CasebookLink[]; rebuttal_links?: CasebookLink[] }[] };
type Finding = { url: string; problem: string | null; screenshot: string };

function casebookArticleLinks(): string[] {
  const casebook: Casebook = JSON.parse(readFileSync(join(import.meta.dir, "examples.json"), "utf8"));
  const urls = casebook.examples.flatMap((example) => [...(example.claim_links ?? []), ...(example.rebuttal_links ?? [])]).map((link) => link.url);
  return [...new Set(urls)].filter((url) => !VIDEO_AND_POST_SITES.some((site) => new URL(url).hostname.endsWith(site)));
}

/** Says what may keep a reader from the article, or null when nothing does. */
function problemOnPage(status: number | null, visibleText: string, isPdf: boolean): string | null {
  if (status === HTTP_NOT_FOUND) return "the page does not exist any more";
  if (ROBOT_CHECK_WORDS.test(visibleText) || (status !== HTTP_OK && !isPdf)) return `robot check or refusal (status ${status}), so the page could not be judged`;
  const wallWords = visibleText.match(WALL_WORDS);
  if (wallWords) return `asks the reader to subscribe or sign in: "${wallWords[0]}"`;
  if (!isPdf && visibleText.length < MIN_ARTICLE_CHARACTERS) return `only ${visibleText.length} characters are visible`;
  return null;
}

async function checkLink(context: BrowserContext, url: string, number: number): Promise<Finding> {
  const screenshot = join(SCREENSHOT_DIR, `${String(number).padStart(3, "0")}.png`);
  const page = await context.newPage();
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: LOAD_TIMEOUT_MS });
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: screenshot });
    const isPdf = (response?.headers()["content-type"] ?? "").includes("pdf");
    return { url, screenshot, problem: problemOnPage(response?.status() ?? null, await page.innerText("body"), isPdf) };
  } catch (error) {
    return { url, screenshot, problem: `did not load: ${String(error).split("\n")[0]}` };
  } finally {
    await page.close();
  }
}

async function checkLinks(urls: string[]): Promise<Finding[]> {
  const browser = await chromium.launch({ channel: "chromium", args: [HIDE_AUTOMATION_FLAG] });
  const context = await browser.newContext({ ...devices["Desktop Chrome"], locale: "en-GB", timezoneId: "Europe/Berlin" });
  const findings: Finding[] = [];
  const waiting = urls.map((url, index) => ({ url, number: index + 1 }));
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) findings.push(await checkLink(context, next.url, next.number));
  };
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, worker));
  await browser.close();
  return findings;
}

const requested = process.argv.slice(2);
const urls = requested.length > 0 ? requested : casebookArticleLinks();
mkdirSync(SCREENSHOT_DIR, { recursive: true });
const findings = await checkLinks(urls);
const suspects = findings.filter((finding) => finding.problem);
console.log(`${urls.length} links opened, ${suspects.length} to look at. Screenshots are in ${SCREENSHOT_DIR}.`);
for (const suspect of suspects.sort((a, b) => a.screenshot.localeCompare(b.screenshot))) {
  console.log(`\n${suspect.url}\n  ${suspect.problem}\n  ${suspect.screenshot}`);
}
