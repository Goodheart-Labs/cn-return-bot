import { browser } from "#imports";

export const WRITE_MENU_ID = "cn-write-note";
export const REQUEST_MENU_ID = "cn-request-note";
export const REQUEST_PAGE_MENU_ID = "cn-request-page";
export const WRITE_VIDEO_MENU_ID = "cn-write-video-note";

type MenuProperties = Parameters<typeof browser.contextMenus.create>[0];

const MENUS = [
  { id: WRITE_MENU_ID, title: "Write a Common Note on this", contexts: ["selection"] },
  { id: REQUEST_MENU_ID, title: "Check these words", contexts: ["selection"] },
  { id: REQUEST_PAGE_MENU_ID, title: "Check this page", contexts: ["page"] },
  {
    id: WRITE_VIDEO_MENU_ID,
    title: "Write a note on this video",
    contexts: ["page", "video"],
    documentUrlPatterns: ["https://www.youtube.com/watch*"],
  },
] satisfies MenuProperties[];

/** Run at every background start, not just installation. Updating first keeps
 *  Chrome's surviving menus and repairs Firefox's missing ones without duplicate
 *  ids or a removeAll/create gap. No database or sign-in is needed. */
export async function ensureContextMenus(): Promise<void> {
  await Promise.all(MENUS.map(async ({ id, ...properties }) => {
    try {
      await browser.contextMenus.update(id, properties);
    } catch {
      // create returns an id, not a promise. Wait for its callback so a failed
      // registration is reported by the caller rather than silently ignored.
      await new Promise<void>((resolve, reject) => {
        browser.contextMenus.create({ id, ...properties }, () => {
          const error = browser.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve();
        });
      });
    }
  }));
}
