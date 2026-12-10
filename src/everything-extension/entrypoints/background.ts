import { defineBackground } from "#imports";
import { browser } from "#imports";
import { fetchCoveredPageUrls, fetchCoveredPageUrlsSince, fetchItemForUrl, fetchNotedPageCounts } from "@cn/core/items";
import { isWholePageChecked } from "@cn/core/wholePageChecked";
import { fetchPrioritizedCreatorUrls } from "@cn/core/creators";
import { submitNoteRequest } from "@cn/core/noteRequests";
import { canonicalizePageUrl } from "@cn/core/pageUrls";
import { signInWithTwitterInPopup } from "@cn/core/auth";
import { answerRelayMessage } from "@cn/core/sessionRelayHost";
import { track } from "@cn/core/analytics";
import { initBackgroundAnalytics, trackDailyActivity } from "../utils/analytics";
import { authorFeedForTab, TAB_CREATOR_MESSAGE_TYPE } from "../utils/authorFeed";
import { CHECKED_PAGE_URLS_KEY, COVERED_PAGE_URLS_KEY, getCoveredPageUrls, NOTED_PAGE_STATUS_COUNTS_KEY } from "../utils/coveredPages";
import { mergeCoveredUrls, parseSyncState, planSync } from "../utils/notedSitesSync";
import { syncNotedTweets, X_OPENED_MESSAGE_TYPE } from "../utils/notedTweets";
import { fetchNotedTweetIds } from "@cn/core/tweetNotes";
import { PRIORITIZED_CREATOR_URLS_KEY } from "../utils/prioritizedCreators";
import { GENERIC_SCRIPT_PREFIX, SUBSTACK_DOMAIN_MESSAGE_TYPE, hostnamePattern, registerGenericScripts, genericScriptId } from "../utils/genericScript";
import { CHECK_PAGE_MESSAGE_TYPE, saveLiveRequest, type CheckPageMessage } from "../utils/liveRequests";
import { capturePageFromTab } from "../utils/pageCapture";
import { VISIT_MESSAGE_TYPE, writeVisit, type VisitMessage } from "../utils/linkVisits";
import { READER_CANONICAL_MESSAGE_TYPE, readerCanonical } from "../utils/readerCanonical";
import { fetchSubstackPostCreator, SUBSTACK_CREATOR_MESSAGE_TYPE } from "../utils/substackPostCreator";
import { addRequestedPage, getSettingsOnboardingDone, getWelcomeSeen, markWelcomeSeen } from "../utils/settings";
import { STATIC_SITE_HOSTNAME } from "../utils/staticSites";

const WRITE_MENU_ID = "cn-write-note";
const REQUEST_MENU_ID = "cn-request-note";
const REQUEST_PAGE_MENU_ID = "cn-request-page";
const WRITE_VIDEO_MENU_ID = "cn-write-video-note";
// The document URL of a YouTube watch page. YouTube switches pages without
// reloading, and the browser matches the address the page has now.
const YOUTUBE_WATCH_PATTERNS = ["https://www.youtube.com/watch*"];
const BADGE_FEEDBACK_MS = 3000;
const INJECT_RETRY_DELAY_MS = 150;
// An injected script answers a write only once its notes view or its
// write-anywhere shell is up. That takes the page's item lookup, which may
// spend several seconds retrying a failed read.
const INJECT_WAIT_MS = 15_000;
const INJECT_RETRY_ATTEMPTS = INJECT_WAIT_MS / INJECT_RETRY_DELAY_MS;
const SYNC_ALARM = "cn-sync-noted-sites";
const SYNC_PERIOD_MINUTES = 5;
const SYNC_STATE_KEY = "cn:notedSitesSyncState";

/** The hostnames of covered pages that are not static sites. These are the
 *  hostnames the generic content script belongs on. */
function genericHostnames(urls: string[]): string[] {
  const hostnames = new Set<string>();
  for (const url of urls) {
    try {
      const { protocol, hostname } = new URL(url);
      if (!/^https?:$/.test(protocol) || STATIC_SITE_HOSTNAME.test(hostname)) continue;
      hostnames.add(hostname);
    } catch {
      // The entry is not a parseable URL, so it covers no website.
    }
  }
  return [...hostnames];
}

async function registeredGenericHostnames(): Promise<string[]> {
  const scripts = await browser.scripting.getRegisteredContentScripts();
  return scripts
    .map((s) => s.id)
    .filter((id) => id.startsWith(GENERIC_SCRIPT_PREFIX))
    .map((id) => id.slice(GENERIC_SCRIPT_PREFIX.length));
}

/** Registering a script only affects future page loads. So tabs that are
 *  already open on a newly covered host get the script injected directly, and
 *  a sync triggered from the popup shows notes in the current tab without a
 *  reload. A tab may already run a copy of the script. The new copy then takes
 *  over, and WXT retires the old one. */
async function injectIntoOpenTabs(hostnames: string[]) {
  for (const hostname of hostnames) {
    const tabs = await browser.tabs.query({ url: hostnamePattern(hostname) }).catch(() => []);
    await Promise.all(tabs.map((tab) => tab.id != null
      ? browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["/content-scripts/generic.js"] }).catch(() => {})
      : undefined));
  }
}

/** Runs the generic content script in a tab on a custom-domain Substack that
 *  the detector found. A host with a covered page already has the script
 *  registered, and it runs there by itself. */
async function injectIntoSubstackDomain(tabId: number, pageUrl: string) {
  if ((await registeredGenericHostnames()).includes(new URL(pageUrl).hostname)) return;
  await browser.scripting.executeScript({ target: { tabId }, files: ["/content-scripts/generic.js"] }).catch(() => {});
}

/** Registers the generic content script on every covered host that lacks it,
 *  and returns the hosts that were registered before. */
async function addGenericHosts(urls: string[]): Promise<string[]> {
  const existing = await registeredGenericHostnames();
  const have = new Set(existing);
  const toAdd = genericHostnames(urls).filter((hostname) => !have.has(hostname));
  if (toAdd.length) {
    await registerGenericScripts(toAdd);
    await injectIntoOpenTabs(toAdd);
  }
  return existing;
}

/** Keep the generic content-script registrations in step with the covered
 *  sites. A newly covered site goes live on existing installs on the next
 *  sync, straight from the database, without a store update. This also caches
 *  the list of covered pages and the note counts behind the listing badges.
 *  The content scripts use both for their on-device checks. Between hourly
 *  full syncs a tick fetches only newly ingested pages (utils/notedSitesSync.ts). */
async function syncNotedSites() {
  try {
    const startedAt = Date.now();
    const cached = await getCoveredPageUrls();
    const state = parseSyncState((await browser.storage.local.get(SYNC_STATE_KEY))[SYNC_STATE_KEY]);
    const plan = planSync(state, cached !== null, startedAt);
    if (plan.kind === "delta" && state && cached) {
      const added = await fetchCoveredPageUrlsSince(plan.since);
      if (!added) return;
      const merged = mergeCoveredUrls(cached, added);
      // The cache first, so a tab the new script is injected into finds its page covered. Hosts are
      // checked on every tick, so one whose registration failed is retried next time.
      if (merged) await browser.storage.local.set({ [COVERED_PAGE_URLS_KEY]: merged });
      await addGenericHosts(merged ?? cached);
      await browser.storage.local.set({ [SYNC_STATE_KEY]: { fullAt: state.fullAt, lastAt: startedAt } });
      return;
    }
    const [covered, counts, prioritized] = await Promise.all([
      fetchCoveredPageUrls(),
      fetchNotedPageCounts(),
      fetchPrioritizedCreatorUrls(),
    ]);
    // The listing badges draw their per-page note counts from this cache.
    if (counts) await browser.storage.local.set({ [NOTED_PAGE_STATUS_COUNTS_KEY]: counts });
    // The follow-button surfaces hide the button for feeds on this list.
    if (prioritized) await browser.storage.local.set({ [PRIORITIZED_CREATOR_URLS_KEY]: prioritized });
    if (covered) {
      const urls = covered.all;
      await browser.storage.local.set({
        [COVERED_PAGE_URLS_KEY]: urls,
        // The listing badges mark these as "checked, nothing to note" when
        // the page has no notes.
        [CHECKED_PAGE_URLS_KEY]: covered.wholePageChecked,
      });
      const wanted = new Set(genericHostnames(urls));
      const existing = await addGenericHosts(urls);
      const toRemove = existing.filter((hostname) => !wanted.has(hostname));
      if (toRemove.length) {
        await browser.scripting.unregisterContentScripts({ ids: toRemove.map(genericScriptId) });
      }
      // Only a sync that got both whole lists counts as full; otherwise the next tick is full again.
      if (counts) await browser.storage.local.set({ [SYNC_STATE_KEY]: { fullAt: startedAt, lastAt: startedAt } });
    }
  } catch (err) {
    console.warn("[common-notes] noted-sites sync failed:", err);
  }
}

let tweetListSync: Promise<void> | null = null;

/** Keeps the list of noted tweets current for a device that uses x.com
 *  (utils/notedTweets.ts). One sync runs at a time: a second one started
 *  meanwhile would merge into the list as it was before the first finished,
 *  and write over it. The five-minute tick catches up on what it skipped. */
function syncTweetList(xOpenedNow: boolean, now = false) {
  tweetListSync ??= syncNotedTweets(fetchNotedTweetIds, { xOpenedNow, force: now })
    .catch((err) => console.warn("[common-notes] noted-tweets sync failed:", err))
    .finally(() => {
      tweetListSync = null;
    });
}

/** There is one selection menu and it sits on every page, because writing a
 *  note works anywhere. On a covered page the content script is already
 *  mounted and opens the overlay directly. On an uncovered page the menu click
 *  grants activeTab, which lets us inject the script on demand, and posting
 *  creates the page's item at that point. */
async function createMenus() {
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({
    id: WRITE_MENU_ID,
    title: "Write a Common Note on this",
    contexts: ["selection"],
  });
  browser.contextMenus.create({
    id: REQUEST_MENU_ID,
    title: "Check these words",
    contexts: ["selection"],
  });
  // The page-context item is the always-available request path, now that the
  // in-page request overlay is off by default. Browsers show page items on a
  // plain right-click and selection items only over a selection, so the two
  // request entries never appear together.
  browser.contextMenus.create({
    id: REQUEST_PAGE_MENU_ID,
    title: "Check this page",
    contexts: ["page"],
  });
  // A note on a video is about a stretch of time, not about selected words,
  // so on a watch page a plain right-click offers it too. The "video" context
  // covers the browser's own menu over the player, which YouTube shows on a
  // second right-click.
  browser.contextMenus.create({
    id: WRITE_VIDEO_MENU_ID,
    title: "Write a note on this video",
    contexts: ["page", "video"],
    documentUrlPatterns: YOUTUBE_WATCH_PATTERNS,
  });
}

/** A context-menu click has no page of its own to answer on, so the action
 *  badge is the feedback: a tick when the request was saved, an exclamation
 *  mark when it failed. */
function flashBadge(tabId: number | undefined, text: string) {
  const action = browser.action ?? (browser as unknown as { browserAction?: typeof browser.action }).browserAction;
  action?.setBadgeText({ text, tabId }).catch(() => {});
  setTimeout(() => action?.setBadgeText({ text: "", tabId }).catch(() => {}), BADGE_FEEDBACK_MS);
}

/** Delivers a message to the tab's content script and returns whether a part
 *  of it took the message. Every listener for these messages answers true when
 *  it acts. A script can run on the page and still have no part that takes
 *  the message, for example a YouTube page without a video when the reader
 *  asks to write a note. Then the answer is empty and we return false.
 *  On a page where no script runs yet, the click's activeTab grant lets us
 *  inject the generic one on demand. The script needs a moment to mount before
 *  the right listener answers, which is why we send again until one does. We
 *  also return false when nothing could be reached, which happens on
 *  restricted pages such as chrome:// and the Web Store. */
async function sendToTabWithInjection(tabId: number, message: unknown): Promise<boolean> {
  try {
    return (await browser.tabs.sendMessage(tabId, message)) === true;
  } catch {
    try {
      await browser.scripting.executeScript({ target: { tabId }, files: ["/content-scripts/generic.js"] });
    } catch {
      return false;
    }
    for (let attempt = 0; attempt < INJECT_RETRY_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, INJECT_RETRY_DELAY_MS));
      // A rejection means no listener is up yet, and an empty answer means
      // none of the listeners that are up took the message. Either way we
      // send again.
      if ((await browser.tabs.sendMessage(tabId, message).catch(() => null)) === true) return true;
    }
    return false;
  }
}

/** Tells the user in the page how their request went: the confirmation that
 *  it was saved, or why it was not needed. Falls back to the toolbar tick when
 *  the page cannot host the card, for example on a browser-internal page. */
async function showRequestInfo(tab: { id?: number }, headline: string) {
  const delivered = tab.id != null && (await sendToTabWithInjection(tab.id, { type: "cn-request-info", headline }));
  if (!delivered) flashBadge(tab.id, "✓");
}

/** Submits a note request for the selected paragraph, or for the whole page
 *  when nothing is selected. `steer` is the reader's reason for a selected
 *  passage. The menu click grants activeTab, so the page's canonical link and
 *  body text can be read even on a site the user never enabled; the pipeline
 *  fact-checks the page from that text. A restricted page falls back to the
 *  tab's url and title alone. A whole page that is already checked submits
 *  nothing and gets an explanatory card instead. */
async function requestNoteOnSelection(tab: { id?: number; url?: string; title?: string }, selection: string, steer: string | null = null) {
  const captured = tab.id != null ? await capturePageFromTab(tab.id) : null;
  const href = captured?.href ?? tab.url;
  if (!href) return;
  // A Substack reader page hides the publication's own post URL behind a
  // fetch, the same way the notes flow resolves it.
  const postUrl = await readerCanonical(href);
  const pageUrl = postUrl ? canonicalizePageUrl(postUrl, null) : canonicalizePageUrl(href, captured?.canonical ?? null);
  // A request on selected words is always sent: a whole-page check can find no
  // claim in a passage, or rate it true and skip it, so the passage is checked
  // on its own.
  const passage = selection.trim() || null;
  // Otherwise only a page the pipeline has read in full refuses the request.
  // The cached coverage list cannot tell a fully checked page from one that
  // merely has an item row, so this is a live lookup. The click is about to
  // send the page's address and text anyway, so the lookup costs nothing
  // privacy-wise. A failed lookup submits regardless, because the consumer
  // de-duplicates server-side.
  if (!passage) {
    try {
      const item = await fetchItemForUrl(pageUrl);
      if (isWholePageChecked(item)) {
        await showRequestInfo(tab, "This page has already been checked.");
        return;
      }
    } catch (err) {
      console.warn("[common-notes] item lookup failed, submitting the request anyway:", err);
    }
  }
  const creator = await authorFeedForTab(tab);
  await requestAndFollow(tab, {
    pageUrl,
    pageTitle: captured?.title ?? tab.title ?? "",
    selection: passage,
    pageText: captured?.text,
    creatorFeedUrl: creator?.feedUrl ?? null,
    steer,
  });
}

/** Submits a note request and follows it in the tab it came from. Returns
 *  whether the request was saved. */
async function requestAndFollow(tab: { id?: number }, request: Parameters<typeof submitNoteRequest>[0]): Promise<boolean> {
  try {
    const token = await submitNoteRequest(request);
    // This is only a local reminder. The request itself is already saved.
    await addRequestedPage(request.pageUrl).catch(() => {});
    // The confirmation is the live-progress card in the page, which follows
    // the request until its notes are written. The entry is stored here, not
    // only in the tab, so the card also comes back on a later visit even when
    // the tab could not host it now. A restricted page falls back to the
    // toolbar tick, and a backend too old to hand out a token falls back to
    // the static confirmation card.
    if (token) {
      await saveLiveRequest({ pageUrl: request.pageUrl, token, requestedAt: Date.now() }).catch(() => {});
      const delivered = tab.id != null && (await sendToTabWithInjection(tab.id, { type: "cn-request-live", pageUrl: request.pageUrl, token }));
      if (!delivered) flashBadge(tab.id, "✓");
    } else {
      await showRequestInfo(tab, "Checking this page now.");
    }
    return true;
  } catch (err) {
    console.warn("[common-notes] note request failed:", err);
    flashBadge(tab.id, "!");
    return false;
  }
}

/** Opens the card in the page that asks the reader why the selected words
 *  need a note. The card sends the request itself once the reader confirms.
 *  A page that cannot host the card, such as a browser-internal page, sends
 *  the request at once without a reason. */
async function askWhyThenRequest(tab: { id?: number; url?: string; title?: string }, selection: string) {
  const delivered = tab.id != null && (await sendToTabWithInjection(tab.id, { type: "cn-passage-request-ask", selection }));
  if (!delivered) await requestNoteOnSelection(tab, selection);
}

/** Dev builds reload themselves when a fresh build lands on disk, so
 *  delivering a build to another machine is nothing but a file sync. An
 *  unpacked extension's fetch of its own packaged file reads the CURRENT file
 *  on disk, while import.meta.env.VITE_CN_BUILD is frozen at build time, so
 *  the two disagreeing means a newer build is sitting under the extension
 *  directory. An alarm drives the check because a service worker holds no
 *  timers. Store builds compile this away. */
function registerDevSelfReload() {
  if (!import.meta.env.VITE_CN_DEV_RELOAD) return;
  const DEV_RELOAD_ALARM = "cn-dev-reload-poll";
  const PERIOD_MINUTES = 0.5;
  void browser.alarms.get(DEV_RELOAD_ALARM).then((existing) => {
    if (!existing) browser.alarms.create(DEV_RELOAD_ALARM, { periodInMinutes: PERIOD_MINUTES });
  });
  // The background stamps its own build id into every open tab, so a script
  // on another machine can read which build is RUNNING from any existing tab,
  // without opening or navigating one. The content-script stamp cannot answer
  // that: it freezes at page load and goes stale the moment the extension
  // reloads underneath it.
  const build = import.meta.env.VITE_CN_BUILD ?? "?";
  void browser.tabs.query({ url: ["http://*/*", "https://*/*"] }).then((tabs) => {
    for (const tab of tabs) {
      if (tab.id == null) continue;
      browser.scripting
        .executeScript({
          target: { tabId: tab.id },
          func: (id: string) => {
            document.documentElement.dataset.cnDevBuildBg = id;
          },
          args: [build],
        })
        .catch(() => {}); // A tab we may not inject into simply keeps no stamp.
    }
  });
  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name !== DEV_RELOAD_ALARM) return;
    try {
      // build-ext-dev writes build-id.txt after the build, so WXT's generated
      // path union does not know it and the cast is needed.
      const buildIdUrl = (browser.runtime.getURL as (path: string) => string)("/build-id.txt");
      const onDisk = (await (await fetch(buildIdUrl)).text()).trim();
      const running = import.meta.env.VITE_CN_BUILD ?? "";
      if (onDisk && running && onDisk !== running) {
        console.info(`[common-notes] new build on disk (${running} -> ${onDisk}), reloading`);
        browser.runtime.reload();
      }
    } catch {
      // A build without the stamp file, or a transient read error. The next
      // tick tries again.
    }
  });
}

export default defineBackground(() => {
  initBackgroundAnalytics();
  // A worker boot is the extension's "browser started" and the first chance
  // of the day to send the heartbeat.
  void trackDailyActivity();
  registerDevSelfReload();
  // The 5-minute alarm keeps long-lived sessions current (the MV3 worker
  // can't hold a timer), and the popup pings cn-sync-noted-sites on open.
  // The alarm is checked at every worker boot instead of on install/startup
  // events: Chrome clears alarms exactly when the extension is installed,
  // updated, or reloaded, and a reload via chrome.runtime.reload() (the
  // dev-reload hook) fires neither lifecycle event — relying on them left
  // the covered-pages cache frozen until a browser restart. On a normal
  // worker wake the alarm still exists and this does nothing.
  void browser.alarms.get(SYNC_ALARM).then((existing) => {
    if (existing) return;
    browser.alarms.create(SYNC_ALARM, { periodInMinutes: SYNC_PERIOD_MINUTES });
    void syncNotedSites();
  });
  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") track("extension_installed");
    void createMenus();
    // The welcome: open the welcome tab once after a fresh install, so the
    // user has been asked the visit-recording question before anything is
    // recorded (the recording code is inert until the question was answered).
    // An install that already went through the old settings onboarding made
    // that choice there, so it is marked welcomed without a tab.
    if (details.reason === "install" || details.reason === "update") {
      void (async () => {
        if (await getWelcomeSeen()) return;
        if (await getSettingsOnboardingDone()) return markWelcomeSeen();
        await browser.tabs.create({ url: browser.runtime.getURL("/welcome.html") });
      })();
    }
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== SYNC_ALARM) return;
    void syncNotedSites();
    syncTweetList(false);
    // A browser left open across midnight has no boot to send the next
    // day's heartbeat, so the sync tick carries it.
    void trackDailyActivity();
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === REQUEST_MENU_ID && tab != null) {
      void askWhyThenRequest(tab, info.selectionText ?? "");
      return;
    }
    if (info.menuItemId === REQUEST_PAGE_MENU_ID && tab != null) {
      void requestNoteOnSelection(tab, "");
      return;
    }
    if ((info.menuItemId === WRITE_MENU_ID || info.menuItemId === WRITE_VIDEO_MENU_ID) && tab?.id != null) {
      const tabId = tab.id;
      void sendToTabWithInjection(tabId, { type: "cn-write-note", selection: info.selectionText ?? "" }).then((delivered) => {
        if (!delivered) flashBadge(tabId, "!");
      });
    }
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    // A content script holds no session, so its database requests and its
    // sign-in calls are made here (everything-core/sessionRelay.ts).
    // A failure answers in both shapes the two kinds of caller read.
    const relayed = sender.id === browser.runtime.id ? answerRelayMessage(message) : null;
    if (relayed) {
      relayed.then(sendResponse, (error: Error) => sendResponse({ networkError: error.message, data: { session: null, user: null }, error: { name: "AuthRelayError", message: error.message } }));
      return true; // Keep the message channel open for the async reply.
    }
    // This reloads the unpacked extension from disk when a content script asks
    // for it. See utils/devReload.ts. Store builds compile it out.
    if (import.meta.env.VITE_CN_DEV_RELOAD && (message as { type?: string })?.type === "cn-dev-reload") {
      browser.runtime.reload();
      return undefined;
    }
    if (!import.meta.env.SAFARI && (message as { type?: string })?.type === "cn-signin-x") {
      // The OAuth window outlives the popup that asked for it, so the flow
      // runs here in the background.
      signInWithTwitterInPopup(browser.identity.getRedirectURL(), (url) =>
        browser.identity.launchWebAuthFlow({ url, interactive: true }),
      ).then(sendResponse);
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === READER_CANONICAL_MESSAGE_TYPE) {
      // Resolves a Substack reader URL to the publication's own post URL. The
      // notes mount and the coverage badges both use this. The fetch has to run
      // here in the background, where our host permission applies; a content
      // script's fetch is bound by CORS and may neither follow the
      // cross-origin redirect nor read the response.
      readerCanonical((message as { href: string }).href).then(sendResponse);
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === SUBSTACK_CREATOR_MESSAGE_TYPE) {
      // A content script asks for the publication of a Substack post that is
      // not on its own page, for example a custom-domain post opened in
      // Substack's reader app. For the same reason as above, the fetch runs
      // here.
      fetchSubstackPostCreator((message as { postUrl: string }).postUrl).then(sendResponse);
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === SUBSTACK_DOMAIN_MESSAGE_TYPE && sender.tab?.id != null && sender.url) {
      void injectIntoSubstackDomain(sender.tab.id, sender.url);
      return undefined; // The detector does not wait.
    }
    if ((message as { type?: string })?.type === TAB_CREATOR_MESSAGE_TYPE && sender.tab) {
      // The write-anywhere overlay asks which creator its page belongs to, so
      // the page's new item lands in that creator's project. Working that out
      // can mean scripting the tab or asking LessWrong's API, which only the
      // background may do.
      authorFeedForTab(sender.tab).then(
        (creator) => sendResponse(creator?.feedUrl ?? null),
        () => sendResponse(null),
      );
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === "cn-request-live-forward") {
      // The popup asks us to start the tab's progress card, because only the
      // background can inject the content script when none is running yet.
      const { tabId, pageUrl, token } = message as { tabId: number; pageUrl: string; token: string };
      sendToTabWithInjection(tabId, { type: "cn-request-live", pageUrl, token }).then(sendResponse);
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === "cn-passage-request-send" && sender.tab) {
      // The card that asked the reader why sends the passage and the reason.
      const { selection, steer } = message as { selection: string; steer: string };
      void requestNoteOnSelection(sender.tab, selection, steer);
      return undefined; // Nothing to answer. The card has already closed.
    }
    if ((message as { type?: string })?.type === "cn-check-open-page" && sender.tab) {
      // A three-dot menu row asks for the page its tab has open. That is the
      // same request as the right-click menu's, so it takes the same path.
      requestNoteOnSelection(sender.tab, "").then(() => sendResponse({ ok: true }));
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === CHECK_PAGE_MESSAGE_TYPE && sender.tab) {
      // A three-dot menu row asks for a page other than the one its tab has
      // open, such as a tweet in a timeline, with the words it read off it.
      const { page, creatorFeedUrl } = message as CheckPageMessage;
      requestAndFollow(sender.tab, { pageUrl: page.url, pageTitle: page.title, selection: null, pageText: page.text, creatorFeedUrl }).then((ok) => sendResponse({ ok }));
      return true; // Keep the message channel open for the async reply.
    }
    if ((message as { type?: string })?.type === VISIT_MESSAGE_TYPE) {
      // A content script has decided this page counts and has read the creator
      // off it. The row is written here, where the reader secret lives.
      void writeVisit(message as VisitMessage);
      return undefined; // Nothing to answer. The content script does not wait.
    }
    if ((message as { type?: string })?.type === X_OPENED_MESSAGE_TYPE) {
      syncTweetList(true, (message as { now?: boolean }).now);
      return undefined; // Nothing to answer. The content script watches the stored list.
    }
    if ((message as { type?: string })?.type === "cn-sync-noted-sites") {
      // The popup sends this when it opens, so that a newly covered site
      // reaches the current session right away instead of on the next
      // scheduled tick.
      syncNotedSites().then(() => sendResponse({ ok: true }));
      return true; // Keep the message channel open for the async reply.
    }
    return undefined;
  });
});
