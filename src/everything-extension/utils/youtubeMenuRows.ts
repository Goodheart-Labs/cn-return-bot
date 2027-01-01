import { extractYoutubeVideoId, youtubeWatchUrl } from "@cn/core/pageUrls";
import { formatVideoTime } from "@cn/core/videoTime";
import {
  readWatchPageChannel,
  youtubeChannelPath,
  youtubeChannelTarget,
  youtubeVideoChannelTarget,
  type CreatorTarget,
} from "./creatorTarget";
import type { MenuRow, MenuSite, MenuSubject } from "./menuRows";
import {
  YOUTUBE_CARD,
  YOUTUBE_MENU_TRIGGER,
  YOUTUBE_PHONE_CARD,
  YOUTUBE_PHONE_MENU_TRIGGER,
  YOUTUBE_PHONE_WATCH_MENU_TRIGGER,
  YOUTUBE_WATCH_MENU_TRIGGER,
} from "./menuTriggers";
import type { OpenVideoNoteEditor } from "./videoNoteWriter";
import { watchPageTitle, writableVideo } from "./youtubePlayer";

// YouTube's three-dot menus: the one on every video card in a listing, and the
// one under the playing video. Every selector they depend on lives here,
// except the menu buttons' and the cards', which are in menuTriggers.ts. Most
// come from Tidy Web's src/content/video-menu.ts, which was checked against
// the live site.

const CARD_TITLE_SELECTOR = "#video-title, .ytLockupMetadataViewModelTitle, h3";
// The menu YouTube's player opens on a right-click. YouTube keeps it in the
// page's body and only hides it while closed.
const PLAYER_SELECTOR = "#movie_player";
const PLAYER_MENU_SELECTOR = '.ytp-contextmenu [role="menu"]';
// Both generations of YouTube's popup menu. Only one is open at a time.
const MENU_SELECTOR = 'ytd-popup-container yt-list-view-model[role="menu"], ytd-popup-container ytd-menu-popup-renderer #items';

// The phone site's menus rise from the bottom of the screen. YouTube keeps one
// sheet in the page and fills it with the menu that opens: the newer kind
// under the playing video, the older kind on a video card.
const PHONE_SHEET_SELECTOR = "bottom-sheet-container:not([hidden])";
const PHONE_MENU_SELECTOR = `${PHONE_SHEET_SELECTOR} :is(yt-list-view-model[role="menu"], .bottom-sheet-media-menu-item)`;
const PHONE_SHEET_CONTENT_SELECTOR = "#content-wrapper";
// The dimmed page behind an open sheet. Its button closes the sheet.
const PHONE_SHEET_CLOSE_SELECTOR = ".ytWebScrimHostBottomSheet button";

/** The row that opens the note editor at the time the video is at when the
 *  menu opens. The label and the editor name the same time. A live stream
 *  gets no row. */
function writeRow(openEditor: OpenVideoNoteEditor): MenuRow | undefined {
  const playing = writableVideo();
  if (!playing) return undefined;
  const atSeconds = playing.video.currentTime;
  return {
    label: `Write a note at ${formatVideoTime(atSeconds)}`,
    run: async () => {
      openEditor(atSeconds);
      return null;
    },
  };
}

function watchPageSubject(openEditor: OpenVideoNoteEditor): MenuSubject | null {
  const videoId = extractYoutubeVideoId(location.href);
  if (!videoId) return null;
  return {
    page: { url: youtubeWatchUrl(videoId), title: watchPageTitle(), noun: "video", current: true },
    creator: async () => {
      const uploader = await youtubeVideoChannelTarget(videoId);
      if (uploader) return uploader;
      const channel = readWatchPageChannel();
      return channel ? youtubeChannelTarget(channel.href, channel.name.trim()) : null;
    },
    writeRow: writeRow(openEditor),
  };
}

/** A card's video is the one its first link plays. The first link is the
 *  thumbnail. A card for a podcast, playlist or Short starts with another kind
 *  of link and gets no rows, even when its text links to single episodes. */
function cardSubject(card: Element): MenuSubject | null {
  const href = card.querySelector<HTMLAnchorElement>("a[href]")?.href;
  const videoId = href ? extractYoutubeVideoId(href) : null;
  if (!videoId || !/\/watch\?/.test(href!)) return null;
  // Some cards, such as the ones beside a playing video, name their channel
  // without linking it. Those get only the video's row.
  const channelLink = [...card.querySelectorAll<HTMLAnchorElement>("a[href]")].find(
    (link) => youtubeChannelPath(link.href) && link.textContent?.trim(),
  );
  const creator: CreatorTarget | null = channelLink ? youtubeChannelTarget(channelLink.href, channelLink.textContent!.trim()) : null;
  return {
    page: {
      url: youtubeWatchUrl(videoId),
      title: card.querySelector(CARD_TITLE_SELECTOR)?.textContent?.trim() ?? "",
      noun: "video",
      current: false,
    },
    creator: async () => creator,
  };
}

/** YouTube's menus. The menu under the playing video also gets a row that
 *  opens `openEditor`. */
export const youtubeMenuSite = (openEditor: OpenVideoNoteEditor): MenuSite => ({
  name: "youtube",
  triggerFor(target) {
    if (!target.closest('button, yt-icon-button, [role="button"]')) return null;
    return target.closest<HTMLElement>(YOUTUBE_WATCH_MENU_TRIGGER) ?? target.closest<HTMLElement>(YOUTUBE_MENU_TRIGGER);
  },
  subjectFor(trigger) {
    if (trigger.matches(YOUTUBE_WATCH_MENU_TRIGGER)) return watchPageSubject(openEditor);
    // The watch page's other buttons, such as Like and Share, sit in the same
    // ytd-menu-renderer and match the general selector. They open no menu of
    // ours.
    if (trigger.closest("ytd-watch-metadata")) return null;
    const card = trigger.closest(YOUTUBE_CARD);
    return card ? cardSubject(card) : null;
  },
  // YouTube keeps a closed popup in the page, so we pick the one on screen.
  menuFor() {
    return [...document.querySelectorAll<HTMLElement>(MENU_SELECTOR)].find((menu) => menu.getClientRects().length > 0) ?? null;
  },
  mount(group, menu) {
    menu.prepend(group);
  },
  // The older dropdown fixes its height when it opens, before our rows exist.
  // Its own resize event makes it measure again, so no row is cut off.
  refit(menu) {
    menu.closest("tp-yt-iron-dropdown")?.dispatchEvent(new CustomEvent("iron-resize"));
  },
});

/** The menus of YouTube's phone site: the one under the playing video and the
 *  one on every video card. */
export const youtubePhoneMenuSite = (openEditor: OpenVideoNoteEditor): MenuSite => ({
  name: "youtube-phone",
  rowSelector: "yt-list-item-view-model, ytm-menu-item",
  triggerFor(target) {
    return target.closest<HTMLElement>(YOUTUBE_PHONE_WATCH_MENU_TRIGGER) ?? target.closest<HTMLElement>(YOUTUBE_PHONE_MENU_TRIGGER);
  },
  subjectFor(trigger) {
    if (trigger.matches(YOUTUBE_PHONE_WATCH_MENU_TRIGGER)) return watchPageSubject(openEditor);
    const card = trigger.closest(YOUTUBE_PHONE_CARD);
    return card ? cardSubject(card) : null;
  },
  menuFor() {
    return document.querySelector<HTMLElement>(PHONE_MENU_SELECTOR);
  },
  mount(group, menu) {
    menu.prepend(group);
  },
  // The phone site sets its rows larger than the desktop site.
  dress(row, _icon, _label, native) {
    row.style.font = getComputedStyle(native.querySelector('[role="text"]') ?? native).font;
    row.style.minHeight = "48px";
  },
  // YouTube caps the sheet at the height of its own rows, which would leave
  // the last ones cut off below ours.
  refit(menu) {
    const content = menu.closest<HTMLElement>(PHONE_SHEET_CONTENT_SELECTOR);
    if (content) content.style.maxHeight = `${menu.scrollHeight}px`;
  },
  close() {
    document.querySelector<HTMLElement>(PHONE_SHEET_CLOSE_SELECTOR)?.click();
  },
});

/** The menu YouTube's player opens on a right-click. On a watch page it gets
 *  the same rows as the menu under the playing video. Anywhere else, such as
 *  a preview playing on the home page, it gets none. */
export const youtubePlayerMenuSite = (openEditor: OpenVideoNoteEditor): MenuSite => ({
  name: "youtube-player",
  opensOn: "contextmenu",
  triggerFor(target) {
    return target.closest<HTMLElement>(PLAYER_SELECTOR);
  },
  subjectFor() {
    return watchPageSubject(openEditor);
  },
  menuFor() {
    return document.querySelector<HTMLElement>(PLAYER_MENU_SELECTOR);
  },
  // The menu lays its rows out as a table. Our group inside it would become a
  // cell of the table's first column and squeeze YouTube's labels, so it sits
  // just above the table instead.
  mount(group, menu) {
    menu.before(group);
  },
  // Outside the table our rows inherit nothing of YouTube's label style, so
  // they copy its font and colour.
  dress(row, _icon, _label, native) {
    const style = getComputedStyle(native.querySelector(".ytp-menuitem-label") ?? native);
    row.style.font = style.font;
    row.style.color = style.color;
  },
  // YouTube sizes the menu and places it for its own rows before ours exist.
  // So we size it again around both, and move it up when it would now reach
  // past the bottom of the window.
  refit(menu) {
    const popup = menu.closest<HTMLElement>(".ytp-popup");
    const panel = menu.closest<HTMLElement>(".ytp-panel");
    const group = menu.previousElementSibling as HTMLElement | null;
    if (!popup || !panel || !group) return;
    const width = Math.max(popup.offsetWidth, group.scrollWidth);
    const height = group.offsetHeight + menu.offsetHeight;
    for (const box of [popup, panel]) {
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
    }
    const overflow = popup.getBoundingClientRect().bottom - window.innerHeight;
    if (overflow > 0) popup.style.top = `${Math.max(0, popup.offsetTop - overflow)}px`;
  },
});
