import chromeLogo from "@browser-logos/chrome/chrome.svg";
import { track } from "@cn/core/analytics";
import edgeLogo from "@browser-logos/edge/edge.svg";
import firefoxLogo from "@browser-logos/firefox/firefox.svg";
import safariLogo from "@browser-logos/safari/safari.svg";

/* Where each browser gets the extension. Edge installs extensions from the
 * Chrome Web Store, so it shares Chrome's listing. Safari has no version yet.
 * The logos are the browsers' official ones, from the browser-logos project. */

const CHROME_WEB_STORE = { url: "https://chromewebstore.google.com/detail/common-notes/jodkhmefbcmgldokmeicpdogkepmcnij", name: "the Chrome Web Store" };
const FIREFOX_ADD_ONS = { url: "https://addons.mozilla.org/en-US/firefox/addon/common-notes/", name: "Firefox Add-ons" };

export type BrowserId = "chrome" | "safari" | "firefox" | "edge";

export interface Browser {
  id: BrowserId;
  name: string;
  logo: string;
  /** The store listing. Missing while the browser has no version yet. */
  store?: { url: string; name: string };
}

/** In the order of the install tabs. */
export const BROWSERS: readonly Browser[] = [
  { id: "chrome", name: "Chrome", logo: chromeLogo, store: CHROME_WEB_STORE },
  { id: "safari", name: "Safari", logo: safariLogo },
  { id: "firefox", name: "Firefox", logo: firefoxLogo, store: FIREFOX_ADD_ONS },
  { id: "edge", name: "Edge", logo: edgeLogo, store: CHROME_WEB_STORE },
];

/** A browser whose version of the extension is in a store. */
export type ListedBrowser = Browser & { store: NonNullable<Browser["store"]> };
export const isListed = (browser: Browser): browser is ListedBrowser => !!browser.store;

export const browserById = (id: BrowserId): Browser => BROWSERS.find((b) => b.id === id)!;

/** Whether this browser has the extension. The extension's website content
 *  script (entrypoints/website.content.ts) marks our pages with a
 *  data-cn-extension attribute on <html> before they draw. */
export const extensionInstalled = () => document.documentElement.hasAttribute("data-cn-extension");

/** Counts a click on a store link (migrations 103 and 154). */
export const trackStoreClick = (browser: Browser) => track("extension_store_clicked", { browser: browser.name });

/** The "Get the extension" buttons, by where they sit: the site header, the
 *  nudge that pops up after a while, the window that explains how to write a
 *  note, the homepage's main button, and the card below a project's first note
 *  on a phone: `phone` sends the link to a computer, and `phone_install` leads
 *  to the install section where the phone's browser can have the extension.
 *  `home_phone` sends the link from the homepage. `after_note` was the card on
 *  a computer, shown 2026-12-16 to 12-23; the name stays so the dashboard can
 *  label those clicks. */
export type GetExtensionButton = "header" | "nudge" | "write_note" | "home" | "after_note" | "phone" | "phone_install" | "home_phone";

/** Counts a click on a "Get the extension" button (migration 154). The admin
 *  dashboard shows the clicks per button. */
export const trackGetExtensionClick = (button: GetExtensionButton) => track("get_extension_clicked", { button });

/** The reader's browser, read from the user agent. Edge and Firefox name
 *  themselves. Safari is the one that says Safari without also saying Chrome,
 *  because every Chromium browser includes "Safari" in its user agent too.
 *  Anything else counts as Chrome, which is right for Brave, Vivaldi, Opera and
 *  Arc. It picks the tab on a computer; lib/installPath.ts decides what a phone
 *  gets. */
export function detectBrowser(userAgent: string = navigator.userAgent): BrowserId {
  if (/Edg\//.test(userAgent)) return "edge";
  if (/Firefox\//.test(userAgent)) return "firefox";
  if (/Safari\//.test(userAgent) && !/Chrom(e|ium)\//.test(userAgent)) return "safari";
  return "chrome";
}
