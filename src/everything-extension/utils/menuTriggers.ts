// The selectors that find a site's three-dot menu buttons and YouTube's video
// cards. They live apart from substackMenuRows.ts and youtubeMenuRows.ts so
// that the daily site checks (src/site-checks/) can click the same buttons,
// without loading the extension's browser APIs.

export const SUBSTACK_MENU_TRIGGER = 'button[aria-haspopup="menu"]:is(:has(svg.lucide-ellipsis), [class*="moreButton-"])';

// YouTube draws cards in two generations of markup, the older
// ytd-menu-renderer and the newer lockup view model, and the last entry is the
// newer generation's three-dot icon itself.
export const YOUTUBE_MENU_TRIGGER =
  'ytd-menu-renderer, .ytLockupMetadataViewModelMenuButton, .yt-lockup-metadata-view-model__menu-button, button:has(svg path[d^="M12 4a2 2 0 100 4 2 2 0 000-4Zm0 6"])';
// The menu under the playing video shares its ytd-menu-renderer with Like,
// Share and Save, so only its own dropdown button counts as its trigger.
export const YOUTUBE_WATCH_MENU_TRIGGER = "ytd-watch-metadata #actions ytd-menu-renderer > :is(#button-shape, yt-icon-button#button)";
export const YOUTUBE_CARD =
  "ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer, yt-lockup-view-model";

// The same buttons and cards on YouTube's phone site, m.youtube.com, which is
// built from elements of its own.
export const YOUTUBE_PHONE_WATCH_MENU_TRIGGER = "ytm-slim-video-metadata-section-renderer yt-overflow-menu-button-view-model button";
export const YOUTUBE_PHONE_MENU_TRIGGER = "ytm-bottom-sheet-renderer button";
export const YOUTUBE_PHONE_CARD = "ytm-video-with-context-renderer, ytm-compact-video-renderer";

/** The open menu of a menu button built with Base UI, the React component
 *  library Substack and X use. The button names its menu in `aria-controls`.
 *  When it does not, the menu may still name the button in `aria-labelledby`,
 *  which holds a list of ids separated by spaces. Tidy Web reads both for
 *  that reason. */
export function menuNamedBy(trigger: HTMLElement): HTMLElement | null {
  const id = trigger.getAttribute("aria-controls");
  const controlled = id ? document.getElementById(id) : null;
  if (controlled?.getAttribute("role") === "menu") return controlled;
  return (
    [...document.querySelectorAll<HTMLElement>('[role="menu"][aria-labelledby]')].find(
      (menu) => !!trigger.id && menu.getAttribute("aria-labelledby")!.split(/\s+/).includes(trigger.id),
    ) ?? null
  );
}
