import { extensionInstalled } from "./extensionStores";

/* How the reader's device gets the extension. A computer's browser can have
 * it, so there the reader only picks their browser. Most phone browsers cannot
 * have extensions at all, so a phone is asked what it can do. */

/** - `pickBrowser`: a computer. The reader picks their browser's store.
 *  - `chromeWebStore`: an Android browser that installs extensions from the
 *    Chrome Web Store, such as Vivaldi.
 *  - `brave`: Brave on Android, which does so only after the reader switched
 *    extensions on.
 *  - `safariWaitlist`: an iPhone or iPad, which waits for the Safari version.
 *  - `otherDevice`: any other Android browser. */
export type InstallPath = "pickBrowser" | "chromeWebStore" | "brave" | "safariWaitlist" | "otherDevice";

/** What a browser tells a page about itself, as far as `installPath` needs it. */
export interface BrowserSignals {
  userAgent: string;
  /** How many fingers the screen can tell apart. 0 without a touch screen. */
  maxTouchPoints: number;
  /** Whether the main pointer is a finger, not a mouse or a trackpad. */
  touch: boolean;
  /** Whether `window.chrome.app` exists. Chromium's extension code creates it,
   *  so an Android browser built without extensions, such as Chrome, lacks it. */
  chromeApp: boolean;
  /** Whether `navigator.brave` exists. */
  brave: boolean;
}

/** Whether the main pointer is a finger, as on a phone or a tablet. */
export const isTouchDevice = () => !window.matchMedia("(pointer: fine)").matches;

const browserSignals = (): BrowserSignals => ({
  userAgent: navigator.userAgent,
  maxTouchPoints: navigator.maxTouchPoints,
  touch: isTouchDevice(),
  chromeApp: !!(window as { chrome?: { app?: unknown } }).chrome?.app,
  brave: "brave" in navigator,
});

/** Tried on Android on 2027-01-01: Vivaldi 8.3, Chrome 149, Brave 1.101 and
 *  1.102, and Edge 162. */
export function installPath({ userAgent, maxTouchPoints, touch, chromeApp, brave }: BrowserSignals = browserSignals()): InstallPath {
  // Every browser on an iPhone or iPad counts, because none of them can use
  // our stores. An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "safariWaitlist";
  // With "Desktop site" on, an Android browser calls itself a Linux computer.
  const android = /Android/.test(userAgent) || (/Linux/.test(userAgent) && touch);
  if (!android) return "pickBrowser";
  // Edge and Samsung's browser install extensions only from their own stores,
  // where we are not listed. Firefox has no `chrome.app`. It can have
  // extensions, but our Firefox listing is for computers only so far.
  if (!chromeApp || /EdgA?\/|SamsungBrowser\//.test(userAgent)) return "otherDevice";
  return brave ? "brave" : "chromeWebStore";
}

/** Whether to suggest the extension: the reader is on a computer or in a phone
 *  browser that can have it, and does not have it yet. */
export function canGetExtension(): boolean {
  const path = installPath();
  return path !== "safariWaitlist" && path !== "otherDevice" && !extensionInstalled();
}
