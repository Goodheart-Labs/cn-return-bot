import { describe, expect, test } from "bun:test";
import { installPath, type BrowserSignals } from "./installPath";

const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Mobile Safari/537.36";
const ANDROID_DESKTOP_SITE = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 16; Mobile; rv:147.0) Gecko/147.0 Firefox/147.0";
const ANDROID_FIREFOX_DESKTOP_SITE = "Mozilla/5.0 (X11; Linux x86_64; rv:147.0) Gecko/20100101 Firefox/147.0";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

const computer = (userAgent: string, signals: Partial<BrowserSignals> = {}) =>
  installPath({ userAgent, maxTouchPoints: 0, touch: false, chromeApp: false, brands: [], brave: false, ...signals });
const phone = (userAgent: string, signals: Partial<BrowserSignals> = {}) => computer(userAgent, { maxTouchPoints: 5, touch: true, ...signals });

describe("installPath", () => {
  test("a computer picks its browser, with or without a touch screen", () => {
    expect(computer(WINDOWS, { chromeApp: true })).toBe("pickBrowser");
    expect(computer(MAC_SAFARI)).toBe("pickBrowser");
    expect(computer(ANDROID_DESKTOP_SITE, { chromeApp: true })).toBe("pickBrowser");
    expect(computer(ANDROID_FIREFOX_DESKTOP_SITE)).toBe("pickBrowser");
    expect(phone(WINDOWS, { chromeApp: true })).toBe("pickBrowser");
  });

  test("every browser on an iPhone or iPad gets the Safari sign-up", () => {
    expect(phone(`${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`)).toBe("safariWaitlist");
    expect(phone(`${IPHONE} CriOS/160.0.0.0 Mobile/15E148 Safari/604.1`)).toBe("safariWaitlist");
    expect(phone(`${IPHONE} Mobile/15E148 Twitter for iPhone/11.50`)).toBe("safariWaitlist");
    expect(phone(MAC_SAFARI)).toBe("safariWaitlist"); // An iPad.
  });

  test("an Android browser that installs Chrome extensions gets the Chrome Web Store", () => {
    expect(phone(ANDROID, { chromeApp: true })).toBe("store");
    expect(phone(ANDROID_DESKTOP_SITE, { chromeApp: true })).toBe("store");
    expect(phone(ANDROID, { chromeApp: true, brave: true })).toBe("brave");
  });

  test("Firefox on Android gets Firefox Add-ons", () => {
    expect(phone(ANDROID_FIREFOX)).toBe("store");
    expect(phone(ANDROID_FIREFOX_DESKTOP_SITE)).toBe("store");
  });

  test("any other Android browser is sent to another device", () => {
    expect(phone(ANDROID)).toBe("otherDevice");
    expect(phone(ANDROID_DESKTOP_SITE)).toBe("otherDevice");
    expect(phone(ANDROID, { brave: true })).toBe("otherDevice"); // Brave before 1.102.
    expect(phone(`${ANDROID} EdgA/162.0.0.0`, { chromeApp: true })).toBe("otherDevice");
    expect(phone(ANDROID.replace("Chrome/", "SamsungBrowser/29.0 Chrome/"), { chromeApp: true })).toBe("otherDevice");
  });
});
