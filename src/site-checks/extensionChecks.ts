/** The site checks for what the extension reads out of pages. Most of them
 *  open the page in headless Chromium with the built extension loaded, the
 *  way the devbox's preview script does, and look at what the extension did
 *  there: the notes it anchored, the badges it placed, the menu rows it added,
 *  and the creator its page readers found. The page readers run in the page
 *  the same way the popup runs them, serialized into it. The extension's few
 *  plain API calls run here directly. */
import type { BrowserContext, Locator, Page } from "playwright";
import { declineCookieConsent, declinePhoneCookieConsent, openPage, waitForBadges } from "../everything-extension/scripts/browser";
import { forumPostAuthorTarget, readForumPostAuthorFromPage, readWatchPageChannel, youtubeVideoChannelTarget } from "../everything-extension/utils/creatorTarget";
import { readSubstackPreloads, resolveProfileCreatorTarget } from "../everything-extension/utils/substackCreator";
import {
  SUBSTACK_MENU_TRIGGER,
  YOUTUBE_CARD,
  YOUTUBE_MENU_TRIGGER,
  YOUTUBE_PHONE_CARD,
  YOUTUBE_PHONE_MENU_TRIGGER,
  YOUTUBE_PHONE_WATCH_MENU_TRIGGER,
  YOUTUBE_WATCH_MENU_TRIGGER,
} from "../everything-extension/utils/menuTriggers";
import { PLAYER_SELECTOR } from "../everything-extension/utils/youtubePlayer";
import { extractYoutubeVideoId } from "../everything-core/pageUrls";
import { fetchPagePublication, fetchReaderCanonical, publicationInPreloads } from "../everything-core/substack";
import { CannotRunError, must, type SiteCheck } from "./siteCheck";
import * as pages from "./pages";

const LOG_POLL_MS = 500;
/** A cold page with the extension's first sync can take this long before the
 *  notes are anchored. */
const LOG_WAIT_MS = 45_000;
/** YouTube and the forums render their pages after loading them. */
const PAGE_SETTLE_MS = 6000;
const MENU_ROWS_WAIT_MS = 5000;
/** The element that holds a video's note card. */
const OVERLAY_HOST = "common-notes-yt";
/** How soon after a tap YouTube's phone site has drawn the player's controls. */
const PHONE_CONTROLS_MS = 1500;
/** Badges move onto a card's picture once it has loaded, and the extension
 *  rescans 600 milliseconds after each change. A badge is measured only once
 *  that has had time to happen. */
const BADGE_SETTLE_MS = 3000;
/** coverageBadges.ts treats nothing taller than this as a card. Two badges
 *  for one page are in the same card when the nearest element that holds both
 *  is no taller. */
const CARD_MAX_HEIGHT_PX = 900;
/** A badge may touch text by this many pixels each way. That much is its
 *  shadow or a rounding, not a covered letter. */
const OVERLAP_TOLERANCE_PX = 2;
/** A badge may hide this share of a line of text. A badge sits in a card's
 *  corner, so a title long enough to fill its first line runs under it, as on
 *  LessWrong (GOO-1014). That costs a reader a few letters of a long line, and
 *  the line stays readable. A badge on a short text, such as a date or a
 *  title link of its own, hides far more of it and still fails. */
const MAX_HIDDEN_SHARE_OF_LINE = 0.1;
/** A post in a Substack feed or profile. Substack keys each feed item by its
 *  kind, and a post's key starts with "p-". */
const SUBSTACK_FEED_POST = '[data-entity-key^="p-"]';
/** What YouTube's player shows instead of the video when it wants the viewer
 *  to sign in and prove they are not a bot. */
const YOUTUBE_PLAYER_REFUSAL = "yt-playability-error-supported-renderers, #movie_player .ytp-error";
/** How Chromium reports a page load that the proxy refused. */
const PROXY_REFUSAL = /ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED|ERR_PROXY_AUTH/;

/** Opens `url`, as a phone would with `phone`, hands the page and the
 *  extension's console lines to `use`, and closes the page again. */
export async function withPage<T>(
  context: BrowserContext,
  url: string,
  use: (page: Page, lines: string[]) => Promise<T>,
  options?: { phone: boolean },
): Promise<T> {
  const lines: string[] = [];
  const page = await openPage(context, url, (line) => lines.push(line), options);
  try {
    return await use(page, lines);
  } finally {
    await page.close();
  }
}

/** Waits until the extension logs a line that matches `pattern`. */
async function waitForLog(page: Page, lines: string[], pattern: RegExp): Promise<RegExpMatchArray> {
  for (let waited = 0; waited < LOG_WAIT_MS; waited += LOG_POLL_MS) {
    const match = lines.map((line) => line.match(pattern)).find(Boolean);
    if (match) return match;
    await page.waitForTimeout(LOG_POLL_MS);
  }
  throw new Error(`the extension never logged ${pattern}. It logged: ${lines.join(" | ") || "nothing"}`);
}

/** Clicks a site's three-dot menu button and returns the labels of our rows
 *  in the menu that opens. */
export async function ourMenuRows(page: Page, trigger: Locator): Promise<string[]> {
  await trigger.click();
  await page.locator(".cn-menu-row").first().waitFor({ timeout: MENU_ROWS_WAIT_MS }).catch(() => {});
  return page.locator(".cn-menu-row").allTextContents();
}

/** Opens a YouTube watch page and waits until the player has loaded. YouTube
 *  refuses to play videos to datacenter addresses, and then the player, the
 *  owner box and the menus never fill. Such a check cannot run, and neither
 *  can one whose connection the residential proxy refused, for example
 *  because its paid traffic ran out. A dead proxy fails the captions check
 *  already, so it does not fail these as well. */
async function withPlayingVideo<T>(
  context: BrowserContext,
  url: string,
  use: (page: Page, lines: string[]) => Promise<T>,
  options?: { phone: boolean },
): Promise<T> {
  try {
    return await withPage(context, url, async (page, lines) => {
      await page.waitForTimeout(PAGE_SETTLE_MS);
      if (options?.phone) await declinePhoneCookieConsent(page);
      const refusal = page.locator(YOUTUBE_PLAYER_REFUSAL).locator("visible=true");
      if ((await refusal.count()) > 0) {
        const reason = (await refusal.first().innerText()).trim().replace(/\s+/g, " ").slice(0, 120);
        throw new CannotRunError(`YouTube would not play the video to this machine: "${reason}"`);
      }
      return use(page, lines);
    }, options);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (PROXY_REFUSAL.test(message)) throw new CannotRunError(`the residential proxy refused the connection: ${message.split("\n")[0]}`);
    throw err;
  }
}

/** Waits for the pins on the open video's progress bar. */
async function checkPins(page: Page, lines: string[]): Promise<string> {
  const [, claims] = await waitForLog(page, lines, /(\d+) timestamped claims on this video/);
  await page.locator(".cn-scrub-pin").first().waitFor({ state: "attached", timeout: LOG_WAIT_MS }).catch(() => {});
  const pins = await page.locator(".cn-scrub-pin").count();
  must(pins > 0, `the video has ${claims} timestamped claims, but no pin was drawn on the progress bar`);
  return `${claims} timestamped claims, ${pins} pins`;
}

/** The address of a desktop YouTube page on YouTube's phone site. */
const onPhoneSite = (url: string) => url.replace("www.youtube.com", "m.youtube.com");

function anchoringCheck(context: BrowserContext, site: SiteCheck["site"], name: string, url: string): SiteCheck {
  return {
    site,
    name: `Every note on a ${name} is anchored to its passage`,
    code: "mountInlineNotes, findContainer and anchorGroups (src/everything-extension/utils/)",
    run: () => anchorEveryClaim(context, url),
  };
}

function badgeCheck(context: BrowserContext, site: SiteCheck["site"], name: string, url: string): SiteCheck {
  return {
    site,
    name: `Listing badges appear on ${name}, one per card and covering no text or button`,
    code: "mountCoverageBadges and its card rules (src/everything-extension/utils/coverageBadges.ts)",
    run: () => checkBadges(context, url),
  };
}

function forumPageAuthorCheck(context: BrowserContext, name: string, post: { url: string; author: string }): SiteCheck {
  return {
    site: "Forums",
    name: `The author of ${name} post is read out of the page`,
    code: "readForumPostAuthorFromPage (src/everything-extension/utils/creatorTarget.ts)",
    run: () =>
      withPage(context, post.url, async (page) => {
        await page.waitForTimeout(PAGE_SETTLE_MS);
        const author = await page.evaluate(readForumPostAuthorFromPage);
        must(author?.href === post.author, `the page reader found the author ${author?.href ?? "nobody"}, not ${post.author}`);
        return author.name;
      }),
  };
}

/** Waits until readWatchPageChannel finds a channel on the open watch page,
 *  and checks that it is the video's own. */
async function readChannelOutOfPage(page: Page, video: { url: string; channelPath: string }): Promise<string> {
  await page.waitForFunction(readWatchPageChannel, undefined, { timeout: LOG_WAIT_MS }).catch(() => {});
  const channel = await page.evaluate(readWatchPageChannel);
  must(channel && new URL(channel.href).pathname === video.channelPath, `the page reader found the channel ${channel?.href ?? "none"} on ${video.url}`);
  return channel.name.trim();
}

function anchorEveryClaim(context: BrowserContext, url: string): Promise<string> {
  return withPage(context, url, async (page, lines) => {
    const [, anchored, total] = (await waitForLog(page, lines, /anchored (\d+)\/(\d+) claims/)).map(Number);
    must(total! > 0, "the page has no claims with notes any more, so it needs replacing in src/site-checks/pages.ts");
    must(anchored === total, `only ${anchored} of ${total} claims were anchored`);
    return `${anchored} of ${total} claims anchored`;
  });
}

function checkBadges(context: BrowserContext, url: string): Promise<string> {
  return withPage(context, url, async (page, lines) => {
    const badges = await waitForBadges(page);
    const summary = lines.filter((line) => line.includes("listing badges")).at(-1) ?? "no summary logged";
    must(badges > 0, `no badge was placed. The extension said: ${summary}`);
    // Substack's cookie banner lies over the cards at the bottom of the
    // window, so the badges there would seem to cover its text.
    await declineCookieConsent(page);
    await page.waitForTimeout(BADGE_SETTLE_MS);
    const problems = await page.evaluate(badgeLayoutProblems, {
      cardMaxHeight: CARD_MAX_HEIGHT_PX,
      tolerance: OVERLAP_TOLERANCE_PX,
      maxHiddenShareOfLine: MAX_HIDDEN_SHARE_OF_LINE,
    });
    must(problems.length === 0, problems.join(". "));
    return `${badges} badges`;
  });
}

/** Runs in the page. Lists every badge that covers text or a button, and
 *  every page that got two badges in one card. Hidden text does not count,
 *  and neither does the part of a text that its box cuts off, such as the end
 *  of a title shortened with an ellipsis. A few letters of a long line do not
 *  count either (see MAX_HIDDEN_SHARE_OF_LINE). A button that holds the whole
 *  badge is a clickable card, not a control the badge hides. */
function badgeLayoutProblems({ cardMaxHeight, tolerance, maxHiddenShareOfLine }: { cardMaxHeight: number; tolerance: number; maxHiddenShareOfLine: number }): string[] {
  const badges = [...document.querySelectorAll<HTMLElement>(".cn-coverage-badge")];
  const overlaps = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerance && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerance;
  const isShown = (element: Element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  // The part of a line of text that its clipping boxes leave visible, or null
  // when they hide all of it.
  const visiblePart = (node: Node, rect: DOMRect): DOMRect | null => {
    let { left, top, right, bottom } = rect;
    for (let box = node.parentElement; box; box = box.parentElement) {
      if (getComputedStyle(box).overflow === "visible") continue;
      const clip = box.getBoundingClientRect();
      left = Math.max(left, clip.left);
      top = Math.max(top, clip.top);
      right = Math.min(right, clip.right);
      bottom = Math.min(bottom, clip.bottom);
    }
    return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : null;
  };

  const obstacles: { kind: "text" | "button"; what: string; rect: DOMRect }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim();
    const parent = node.parentElement;
    if (!text || !parent || parent.closest(".cn-coverage-badge") || !isShown(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const line of range.getClientRects()) {
      const rect = visiblePart(node, line);
      if (rect) obstacles.push({ kind: "text", what: `the text "${text.slice(0, 40)}"`, rect });
    }
  }
  for (const control of document.querySelectorAll<HTMLElement>('button, [role="button"]')) {
    if (control.classList.contains("cn-coverage-badge") || !isShown(control)) continue;
    const label = control.getAttribute("aria-label") ?? control.textContent?.trim() ?? "";
    obstacles.push({ kind: "button", what: `the button "${label.slice(0, 40)}"`, rect: control.getBoundingClientRect() });
  }

  const problems: string[] = [];
  for (const badge of badges) {
    const box = badge.getBoundingClientRect();
    const contains = (rect: DOMRect) => rect.left <= box.left && rect.right >= box.right && rect.top <= box.top && rect.bottom >= box.bottom;
    const hidesFewLetters = (rect: DOMRect) => Math.min(box.right, rect.right) - Math.max(box.left, rect.left) <= rect.width * maxHiddenShareOfLine;
    const isTolerated = ({ kind, rect }: (typeof obstacles)[number]) => (kind === "button" ? contains(rect) : hidesFewLetters(rect));
    const hidden = obstacles.find((obstacle) => overlaps(box, obstacle.rect) && !isTolerated(obstacle));
    if (hidden) problems.push(`the badge for ${badge.dataset.cnPage} covers ${hidden.what}`);
  }
  const seen = new Set<string>();
  for (const [i, badge] of badges.entries()) {
    for (const other of badges.slice(i + 1)) {
      if (badge.dataset.cnPage !== other.dataset.cnPage || seen.has(badge.dataset.cnPage!)) continue;
      let shared = badge.parentElement;
      while (shared && !shared.contains(other)) shared = shared.parentElement;
      if (shared && shared.offsetHeight <= cardMaxHeight) {
        seen.add(badge.dataset.cnPage!);
        problems.push(`${badge.dataset.cnPage} has two badges in one card`);
      }
    }
  }
  return problems;
}

/** The checks that open pages run in `context`, one headless Chromium with
 *  the built extension that all of them share. */
export const extensionChecks = (context: BrowserContext): SiteCheck[] => [
  {
    site: "Substack",
    name: "A newsletter on its own domain is recognised as a Substack publication",
    code: "readSubstackPreloads (src/everything-extension/utils/substackCreator.ts) and publicationInPreloads (src/everything-core/substack.ts)",
    run: () =>
      withPage(context, pages.CUSTOM_DOMAIN_SUBSTACK_POST, async (page) => {
        const publication = publicationInPreloads(await page.evaluate(readSubstackPreloads));
        must(
          publication?.subdomain === pages.CUSTOM_DOMAIN_SUBSTACK.subdomain,
          `the page reader found the publication ${publication?.subdomain ?? "none"}`,
        );
        return `${publication.subdomain}, "${publication.name}"`;
      }),
  },
  {
    site: "Substack",
    name: "The extension runs on a newsletter on its own domain that has no notes",
    code: "the detector in src/everything-extension/entrypoints/substack-domain.content.ts and injectIntoSubstackDomain (background.ts)",
    // Without its script on the page, the extension records no visit there,
    // so the newsletter's readers never count towards its creator.
    run: () =>
      withPage(context, pages.UNCOVERED_CUSTOM_DOMAIN_SUBSTACK_POST, async (page, lines) => {
        const [, found] = await waitForLog(page, lines, /→ (not in the covered list|no ingested item|item ")/);
        must(found !== 'item "', "the page has notes now, so it no longer tests the detector. Replace it in src/site-checks/pages.ts");
        return `the extension's script ran and found the page ${found}`;
      }),
  },
  anchoringCheck(context, "Substack", "newsletter on its own domain", pages.CUSTOM_DOMAIN_SUBSTACK_POST),
  anchoringCheck(context, "Substack", "*.substack.com post", pages.SUBSTACK_POST),
  badgeCheck(context, "Substack", "a newsletter's front page on its own domain", pages.CUSTOM_DOMAIN_SUBSTACK_HOME),
  badgeCheck(context, "Substack", "a newsletter's archive on its own domain", pages.CUSTOM_DOMAIN_SUBSTACK_ARCHIVE),
  badgeCheck(context, "Substack", "a *.substack.com archive", pages.SUBSTACK_ARCHIVE),
  {
    site: "Substack",
    name: "Our rows appear in the three-dot menu of a post in a writer's Substack profile",
    code: "substackMenuSite (src/everything-extension/utils/substackMenuRows.ts) and installMenuRows",
    // Substack shows a logged-out reader no three-dot menu on an open post
    // (docs/extension-behaviour.md), and this browser is not logged in. The
    // posts listed on a profile have one for every reader.
    run: () =>
      withPage(context, pages.SUBSTACK_PROFILE, async (page) => {
        await page.waitForTimeout(PAGE_SETTLE_MS);
        const rows = await ourMenuRows(page, page.locator(`${SUBSTACK_FEED_POST} ${SUBSTACK_MENU_TRIGGER}`).locator("visible=true").first());
        // The newest posts are checked, so their only row is the author's. A
        // week of priority for the author removes that row too.
        must(rows.length > 0, "the menu got no rows. Either Substack's menu changed, or someone gave Don't Worry About the Vase priority this week");
        return rows.join(" · ");
      }),
  },
  {
    site: "Substack",
    name: "The profile API names a writer's publication for the extension",
    code: "resolveProfileCreatorTarget (src/everything-extension/utils/creatorTarget.ts)",
    run: async () => {
      const target = await resolveProfileCreatorTarget(pages.SUBSTACK_PROFILE_HANDLE);
      must(target?.feedUrl === pages.SUBSTACK_PUBLICATION, `the profile resolved to ${target?.feedUrl ?? "nothing"}`);
      return target.title;
    },
  },
  {
    site: "Substack",
    name: "A post link in Substack's reader app leads to the post's own address and its publication",
    code: "fetchReaderCanonical and fetchPagePublication (src/everything-core/substack.ts), as fetchSubstackPostCreator chains them",
    // A visit to a post read in the reader app counts for its creator only
    // when both steps work.
    run: async () => {
      const canonical = await fetchReaderCanonical(pages.SUBSTACK_READER_LINK);
      must(canonical === pages.CUSTOM_DOMAIN_SUBSTACK_POST, `the reader link led to ${canonical ?? "nothing"}`);
      const publication = await fetchPagePublication(canonical);
      must(publication?.subdomain === pages.CUSTOM_DOMAIN_SUBSTACK.subdomain, `the post's page named the publication ${publication?.subdomain ?? "none"}`);
      return `${canonical}, ${publication.subdomain}`;
    },
  },
  badgeCheck(context, "YouTube", "a channel's videos page", pages.YOUTUBE_CHANNEL_VIDEOS),
  {
    site: "YouTube",
    name: "Our rows appear in a video card's three-dot menu",
    code: "youtubeMenuSite (src/everything-extension/utils/youtubeMenuRows.ts) and installMenuRows",
    run: () =>
      withPage(context, pages.YOUTUBE_UNFOLLOWED_CHANNEL_VIDEOS, async (page) => {
        await page.waitForTimeout(PAGE_SETTLE_MS);
        // A card's buttons appear when the pointer is over it.
        const card = page.locator(YOUTUBE_CARD).locator("visible=true").first();
        await card.hover();
        const rows = await ourMenuRows(page, card.locator(YOUTUBE_MENU_TRIGGER).locator("visible=true").last());
        // A card on a channel's own page does not link the channel, so the
        // only row is "Check this video", which stays until someone asks us
        // to check the video.
        must(rows.length > 0, "the card's menu got no rows. Either YouTube's menu changed, or someone asked us to check Me at the zoo");
        return rows.join(" · ");
      }),
  },
  {
    site: "YouTube",
    name: "Our rows appear in a video card's three-dot menu on the phone site",
    code: "youtubePhoneMenuSite (src/everything-extension/utils/youtubeMenuRows.ts) and installMenuRows",
    run: () =>
      withPage(context, onPhoneSite(pages.YOUTUBE_UNFOLLOWED_CHANNEL_VIDEOS), async (page) => {
        await page.waitForTimeout(PAGE_SETTLE_MS);
        await declinePhoneCookieConsent(page);
        const card = page.locator(YOUTUBE_PHONE_CARD).locator("visible=true").first();
        const rows = await ourMenuRows(page, card.locator(YOUTUBE_PHONE_MENU_TRIGGER));
        must(rows.length > 0, "the card's menu got no rows. Either YouTube's menu changed, or someone asked us to check Me at the zoo");
        return rows.join(" · ");
      }, { phone: true }),
  },
  {
    site: "YouTube",
    name: "YouTube's oEmbed endpoint names the channel that uploaded a collaboration video",
    code: "youtubeVideoChannelTarget (src/everything-extension/utils/creatorTarget.ts)",
    run: async () => {
      const target = await youtubeVideoChannelTarget(extractYoutubeVideoId(pages.YOUTUBE_VIDEO.url)!);
      must(target && new URL(target.feedUrl).pathname === pages.YOUTUBE_VIDEO.channelPath, `oEmbed named ${target?.feedUrl ?? "no channel"}`);
      return target.title;
    },
  },
  forumPageAuthorCheck(context, "a LessWrong", pages.LESSWRONG_POST),
  forumPageAuthorCheck(context, "an Alignment Forum", pages.ALIGNMENT_FORUM_POST),
  forumPageAuthorCheck(context, "an EA Forum", pages.EA_FORUM_POST),
  {
    site: "Forums",
    name: "The extension asks LessWrong's and the Alignment Forum's API for a post's author",
    code: "forumPostAuthorTarget (src/everything-extension/utils/creatorTarget.ts)",
    run: async () => {
      const found = [];
      for (const post of [pages.LESSWRONG_POST, pages.ALIGNMENT_FORUM_POST]) {
        const target = await forumPostAuthorTarget(post.url);
        must(target?.feedUrl === post.author, `the API named ${target?.feedUrl ?? "nobody"} as the author of ${post.url}`);
        found.push(target.title);
      }
      return found.join(" · ");
    },
  },
  anchoringCheck(context, "Forums", "LessWrong post", pages.LESSWRONG_POST.url),
  anchoringCheck(context, "Forums", "EA Forum post", pages.EA_FORUM_POST_WITH_NOTES),
  badgeCheck(context, "Forums", "a LessWrong author's page", pages.LESSWRONG_AUTHOR),
  badgeCheck(context, "Forums", "an EA Forum author's post list", pages.EA_FORUM_AUTHOR_WITH_NOTED_POST),
];

/** The checks on a YouTube watch page. YouTube will not play a video to a
 *  datacenter address, so run.ts opens these pages in a second browser that
 *  goes through the residential proxy. */
export const watchPageChecks = (context: BrowserContext): SiteCheck[] => [
  {
    site: "YouTube",
    name: "A watch page's channel is read out of the page, on an ordinary video and on a collaboration video",
    code: "readWatchPageChannel (src/everything-extension/utils/creatorTarget.ts)",
    run: async () => {
      const names = [];
      for (const video of [pages.YOUTUBE_UNFOLLOWED_VIDEO, pages.YOUTUBE_VIDEO]) {
        names.push(await withPlayingVideo(context, video.url, (page) => readChannelOutOfPage(page, video)));
      }
      return names.join(" · ");
    },
  },
  {
    site: "YouTube",
    name: "A video's notes show as pins on the player's progress bar",
    code: "youtube.content.tsx, youtubePlayer.ts and ScrubberPins.tsx (src/everything-extension/)",
    run: () => withPlayingVideo(context, pages.YOUTUBE_VIDEO.url, checkPins),
  },
  {
    site: "YouTube",
    name: "Our rows appear in the three-dot menu under a playing video",
    code: "youtubeMenuSite (src/everything-extension/utils/youtubeMenuRows.ts) and installMenuRows",
    run: () =>
      withPlayingVideo(context, pages.YOUTUBE_UNFOLLOWED_VIDEO.url, async (page) => {
        const rows = await ourMenuRows(page, page.locator(YOUTUBE_WATCH_MENU_TRIGGER).locator("visible=true").first());
        must(rows.length > 0, "the menu under the video got no rows");
        return rows.join(" · ");
      }),
  },
  {
    site: "YouTube",
    name: "A video's notes show as pins on the phone site too",
    code: "PHONE_PROGRESS_BAR_SELECTOR and playerWithControls (src/everything-extension/utils/youtubePlayer.ts) and ScrubberPins.tsx",
    run: () =>
      withPlayingVideo(context, onPhoneSite(pages.YOUTUBE_VIDEO.url), async (page, lines) => {
        // The phone site draws its progress bar only while the controls show,
        // and never during an ad. A tap on the video shows the controls. They
        // lie over the player, so Playwright has to be told to click anyway.
        for (let waited = 0; waited < LOG_WAIT_MS && !(await page.locator(".cn-scrub-pin").count()); waited += PHONE_CONTROLS_MS) {
          await page.locator(PLAYER_SELECTOR).click({ position: { x: 60, y: 100 }, force: true });
          await page.waitForTimeout(PHONE_CONTROLS_MS);
        }
        return checkPins(page, lines);
      }, { phone: true }),
  },
  {
    site: "YouTube",
    name: "Our rows appear in the three-dot menu under a video on the phone site",
    code: "youtubePhoneMenuSite (src/everything-extension/utils/youtubeMenuRows.ts) and installMenuRows",
    run: () =>
      withPlayingVideo(context, onPhoneSite(pages.YOUTUBE_UNFOLLOWED_VIDEO.url), async (page) => {
        const rows = await ourMenuRows(page, page.locator(YOUTUBE_PHONE_WATCH_MENU_TRIGGER).locator("visible=true").first());
        must(rows.length > 0, "the menu under the video got no rows");
        return rows.join(" · ");
      }, { phone: true }),
  },
  {
    site: "YouTube",
    name: "On the phone site, a video's notes go away when the reader taps another video",
    code: "NAVIGATION_EVENTS (src/everything-extension/utils/youtubePlayer.ts) and youtube.content.tsx",
    run: () =>
      withPlayingVideo(context, onPhoneSite(pages.YOUTUBE_VIDEO.url), async (page, lines) => {
        await waitForLog(page, lines, /(\d+) timestamped claims on this video/);
        // The next video may have notes of its own. The mark tells this
        // video's overlay from that one's, and is also lost when YouTube
        // reloads the page, which would prove nothing about its event.
        const overlay = page.locator(OVERLAY_HOST);
        await overlay.waitFor({ state: "attached", timeout: LOG_WAIT_MS });
        await overlay.evaluate((host) => host.setAttribute("data-first-video", ""));
        await page.evaluate(() => document.documentElement.setAttribute("data-same-page", ""));
        const firstAddress = page.url();
        await page.locator(YOUTUBE_PHONE_CARD).locator('a[href*="/watch?"]').locator("visible=true").first().click();
        await page.waitForURL((url) => url.href !== firstAddress && url.pathname === "/watch");
        await page.locator(`${OVERLAY_HOST}[data-first-video]`).waitFor({ state: "detached", timeout: LOG_WAIT_MS });
        must((await page.locator("html[data-same-page]").count()) > 0, "YouTube loaded the next video as a new page, so this check saw no navigation event");
        return `from ${firstAddress} to ${page.url()}`;
      }, { phone: true }),
  },
];
