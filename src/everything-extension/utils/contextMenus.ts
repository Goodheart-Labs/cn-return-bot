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
 *  creates the page's item at that point.
 *
 *  Chrome keeps menu items across restarts and updates, and nothing here
 *  removes an item. So when an entry is dropped from this list, its id must
 *  also be passed to `browser.contextMenus.remove`, or Chrome keeps showing it. */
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

/** Makes sure every menu item exists. The background calls this each time it
 *  starts. Chrome keeps menu items between runs, so there the update succeeds
 *  and nothing is created. Firefox runs our Manifest V2 build with a persistent
 *  background page, and it forgets the menu items whenever that page stops,
 *  for example on a browser restart or when the add-on is switched off and on.
 *  There the update fails because the item is missing, and we create it.
 *  Updating first, instead of removing everything and creating it again, means
 *  an existing item never disappears, not even for a moment. */
export async function ensureContextMenus(): Promise<void> {
  await Promise.all(MENUS.map(async ({ id, ...properties }) => {
    try {
      await browser.contextMenus.update(id, properties);
    } catch {
      await createMenuItem({ id, ...properties });
    }
  }));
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
