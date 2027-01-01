// The shared launch used by the devbox inspection scripts (preview.ts,
// inspect.ts) and the daily site checks (src/site-checks/): headless Chromium
// with the freshly built extension loaded. See preview.ts for the background
// on the kept profile.
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { chromium, devices, type BrowserContext, type Page } from "playwright";
import { isBotCheckPage, openPastBotCheck } from "../../pipeline/fetch/botCheck";
import { HIDE_AUTOMATION_FLAG } from "../../pipeline/utils/browserManager";

/** Chromium in the new headless mode calls itself "HeadlessChrome" in its
 *  user agent, and Vercel's bot check in front of the EA Forum refuses that
 *  name. Playwright's description of a desktop Chrome carries the version of
 *  the Chromium it bundles, so this is the same browser under the name a
 *  person's Chrome sends. Together with HIDE_AUTOMATION_FLAG the check lets
 *  the browser through, as it lets the fetcher's through (GOO-832). */
const CHROME_USER_AGENT = devices["Desktop Chrome"].userAgent;

const BADGE_WAIT_ROUNDS = 6;
const BADGE_WAIT_PER_ROUND_MS = 4000;

/** Launches headless Chromium with the built extension, through `proxy` when
 *  one is given. The caller closes the returned context when done. */
export async function launchWithExtension(proxy?: { server: string; username: string; password: string }): Promise<BrowserContext> {
  const extensionDir = path.resolve(import.meta.dir, "../.output/chrome-mv3-prod-backend");
  if (!fs.existsSync(path.join(extensionDir, "manifest.json"))) {
    throw new Error(`no build at ${extensionDir}. Run bun run build-ext-dev first.`);
  }

  // Chromium caches the background service worker's script in the profile and
  // keeps running that copy when a new build has the same manifest version. A
  // preview then ran last month's background, whose sync wrote storage keys
  // the current content scripts no longer read, so no badge ever showed
  // (GOO-365). Removing the cache makes every launch start the current build.
  const profileDir = path.join(os.homedir(), ".cache/cn-preview-profile");
  fs.rmSync(path.join(profileDir, "Default/Service Worker"), { recursive: true, force: true });

  return chromium.launchPersistentContext(profileDir, {
    // Extensions need the real Chromium in its new headless mode. The default
    // headless shell silently ignores --load-extension.
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    userAgent: CHROME_USER_AGENT,
    proxy,
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`, HIDE_AUTOMATION_FLAG],
  });
}

/** Declines the cookie consent that the page shows right now, if any. A
 *  browser in Europe gets YouTube's consent page, which replaces the whole
 *  page and is there as soon as it loads. Substack shows a cookie banner
 *  instead, fixed to the bottom of the window over the page. Substack draws
 *  it only some seconds after the page loads, so a caller that looks at the
 *  page later calls this again then. This does not wait for a banner that is
 *  not there yet. */
export async function declineCookieConsent(page: Page): Promise<void> {
  const youtubeConsent = page.getByRole("button", { name: /alle ablehnen|reject all/i });
  const substackBanner = page.locator(".cookie-consent-banner").getByRole("button", { name: "Reject", exact: true });
  const decline = youtubeConsent.or(substackBanner).first();
  if (!(await decline.isVisible())) return;
  await decline.click();
  await decline.waitFor({ state: "hidden" });
}

/** Makes one tab look like a phone's browser to the sites it opens, so they
 *  answer with their phone pages. Playwright can only do that for a whole
 *  browser, so this asks Chromium itself. */
async function emulatePhone(page: Page): Promise<void> {
  const { userAgent, viewport } = devices["Pixel 7"];
  await page.setViewportSize(viewport);
  const chromium = await page.context().newCDPSession(page);
  await chromium.send("Emulation.setUserAgentOverride", { userAgent });
  await chromium.send("Emulation.setTouchEmulationEnabled", { enabled: true });
}

/** Declines the cookie dialog that YouTube's phone site draws over a page some
 *  seconds after it loaded. Its button is covered until the dialog was
 *  scrolled to the end, so the press goes to the button directly. */
export async function declinePhoneCookieConsent(page: Page): Promise<void> {
  const decline = page.locator("ytm-consent-bump-v2-renderer button", { hasText: /alle ablehnen|reject all/i }).first();
  if ((await decline.count()) === 0) return;
  await decline.dispatchEvent("click");
  await decline.waitFor({ state: "hidden" });
}

/** Opens `url` in a new tab, as a phone would with `phone`, and declines a
 *  cookie consent that shows up at once. The choice sticks in the kept
 *  profile. Every console line of the extension goes to `onLog`. A page behind
 *  a bot check is waited for until the check lets the browser through, and
 *  when it never does, this throws. */
export async function openPage(context: BrowserContext, url: string, onLog: (line: string) => void, { phone = false } = {}): Promise<Page> {
  const page = await context.newPage();
  if (phone) await emulatePhone(page);
  page.on("console", (message) => {
    const text = message.text();
    if (text.includes("[common-notes]")) onLog(text);
  });
  if (isBotCheckPage(await openPastBotCheck(page, url))) {
    await page.close();
    throw new Error(`the site's bot check never let the browser through to ${url}`);
  }
  await page.waitForLoadState("domcontentloaded");
  await declineCookieConsent(page);
  await page.waitForLoadState("domcontentloaded");
  return page;
}

/** Launches the browser and opens `url`, logging the extension's console. */
export async function openPageWithExtension(url: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await launchWithExtension();
  const page = await openPage(context, url, (line) => console.log(`console: ${line}`));
  return { context, page };
}

/** Waits until the page shows listing badges and returns how many. On a cold
 *  profile the badges cannot render before the background has synced the note
 *  counts, so the page gets a few reload rounds to get there. */
export async function waitForBadges(page: Page): Promise<number> {
  for (let round = 0; round < BADGE_WAIT_ROUNDS; round++) {
    await page.waitForTimeout(BADGE_WAIT_PER_ROUND_MS);
    const badges = await page.locator(".cn-coverage-badge").count();
    if (badges > 0 || round === BADGE_WAIT_ROUNDS - 1) return badges;
    await page.reload({ waitUntil: "domcontentloaded" });
  }
  return 0;
}
