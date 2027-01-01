import { browser } from "#imports";

export const WRITE_MENU_ID = "cn-write-note";
export const REQUEST_MENU_ID = "cn-request-note";
export const REQUEST_PAGE_MENU_ID = "cn-request-page";
export const WRITE_VIDEO_MENU_ID = "cn-write-video-note";

// The document URL of a YouTube watch page. YouTube switches pages without
// reloading, and the browser matches the address the page has now.
const YOUTUBE_WATCH_PATTERNS = ["https://www.youtube.com/watch*"];

type MenuProperties = Parameters<typeof browser.contextMenus.create>[0];

/** There is one selection menu and it sits on every page, because writing a
 *  note works anywhere. On a covered page the content script is already
 *  mounted and opens the overlay directly. On an uncovered page the menu click
 *  grants activeTab, which lets us inject the script on demand, and posting
 *  creates the page's item at that point. */
const MENUS = [
  { id: WRITE_MENU_ID, title: "Write a Common Note on this", contexts: ["selection"] },
  { id: REQUEST_MENU_ID, title: "Check these words", contexts: ["selection"] },
  // The page-context item is the always-available request path, now that the
  // in-page request overlay is off by default. Browsers show page items on a
  // plain right-click and selection items only over a selection, so the two
  // request entries never appear together.
  { id: REQUEST_PAGE_MENU_ID, title: "Check this page", contexts: ["page"] },
  // A note on a video is about a stretch of time, not about selected words,
  // so on a watch page a plain right-click offers it too. The "video" context
  // covers the browser's own menu over the player, which YouTube shows on a
  // second right-click.
  {
    id: WRITE_VIDEO_MENU_ID,
    title: "Write a note on this video",
    contexts: ["page", "video"],
    documentUrlPatterns: YOUTUBE_WATCH_PATTERNS,
  },
] satisfies MenuProperties[];

/** Firefox runs our Manifest V2 build with a persistent background page, and
 *  it never keeps the menu items of such a page. They are gone after every
 *  browser restart and every time the add-on is switched off and on. So in
 *  Firefox the menus are made each time the background starts.
 *  Chrome keeps the menu items, even across restarts of the background, so
 *  there they are made only when the extension is installed or updated.
 *  Mozilla documents both rules on the page for `menus.create`. Safari takes
 *  the same path as Chrome, as it always has, and nobody has seen its menus
 *  go missing. */
export function registerContextMenus(): void {
  // Firefox for Android has no right-click menus at all.
  if (!browser.contextMenus) return;
  if (import.meta.env.FIREFOX) createMenusOrLog();
  else browser.runtime.onInstalled.addListener(createMenusOrLog);
}

function createMenusOrLog(): void {
  createContextMenus().catch((error) => console.error("[common-notes] Could not create the right-click menus:", error));
}

/** Removing every item first clears an item that an older version made and
 *  this version no longer has, and it avoids a duplicate id when the items
 *  already exist. */
export async function createContextMenus(): Promise<void> {
  await browser.contextMenus.removeAll();
  await Promise.all(MENUS.map(createMenuItem));
}

/** `contextMenus.create` returns the item's id, not a promise. It reports a
 *  failure only through `runtime.lastError` inside its callback, so we wait
 *  for the callback and turn that error into a rejection. */
function createMenuItem(properties: MenuProperties): Promise<void> {
  return new Promise((resolve, reject) => {
    browser.contextMenus.create(properties, () => {
      const error = browser.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}
