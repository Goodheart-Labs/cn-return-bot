import type { BrowserId } from "./extensionStores";

/** What a browser tells a page about who made it. */
export interface BrowserIdentity {
  userAgent: string;
  /** The names in `navigator.userAgentData`, which only Chromium browsers have. */
  brands: readonly string[];
  /** Whether `navigator.brave` exists. */
  brave: boolean;
}

export const browserIdentity = (): BrowserIdentity => ({
  userAgent: navigator.userAgent,
  brands: (navigator as { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands.map((b) => b.brand) ?? [],
  brave: "brave" in navigator,
});

/** The browser the reader is in, or null when it does not say. Vivaldi usually
 *  does not: it calls itself Chromium, or Chrome, unless the reader changed a
 *  setting. Every other Chromium browser also says Chrome and Safari in its
 *  user agent, so those two are asked last. */
export function readerBrowser({ userAgent, brands, brave }: BrowserIdentity = browserIdentity()): BrowserId | null {
  if (brave) return "brave";
  if (brands.includes("Vivaldi")) return "vivaldi";
  if (/Edg(A|iOS)?\//.test(userAgent)) return "edge";
  if (/(OPR|OPT|OPiOS)\//.test(userAgent)) return "opera";
  if (/SamsungBrowser\//.test(userAgent)) return "samsung";
  if (/(Firefox|FxiOS)\//.test(userAgent)) return "firefox";
  // Chrome names itself. A nameless one is another Chromium browser, or a page
  // opened inside an app.
  if (/(Chrome|Chromium|CriOS)\//.test(userAgent)) return brands.length === 0 || brands.includes("Google Chrome") ? "chrome" : null;
  return /Version\/.*Safari\//.test(userAgent) ? "safari" : null;
}
