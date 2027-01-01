import { describe, expect, test } from "bun:test";
import { readerBrowser } from "./readerBrowser";

const CHROMIUM = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const CHROME_BRANDS = ["Google Chrome", "Chromium", "Not)A;Brand"];

const browser = (userAgent: string, brands: string[] = [], brave = false) => readerBrowser({ userAgent, brands, brave });

describe("readerBrowser", () => {
  test("knows the browsers that name themselves", () => {
    expect(browser(CHROMIUM, CHROME_BRANDS)).toBe("chrome");
    expect(browser(`${CHROMIUM} Edg/160.0.0.0`, ["Microsoft Edge", "Chromium"])).toBe("edge");
    expect(browser(`${CHROMIUM} EdgA/160.0.0.0`, ["Microsoft Edge", "Chromium"])).toBe("edge");
    expect(browser(`${CHROMIUM} OPR/125.0.0.0`, ["Opera", "Chromium"])).toBe("opera");
    expect(browser(CHROMIUM.replace("Chrome/", "SamsungBrowser/29.0 Chrome/"), ["Samsung Internet", "Chromium"])).toBe("samsung");
    expect(browser(CHROMIUM, ["Brave", "Chromium"], true)).toBe("brave");
    expect(browser(CHROMIUM, [...CHROME_BRANDS, "Vivaldi"])).toBe("vivaldi");
    expect(browser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:147.0) Gecko/20100101 Firefox/147.0")).toBe("firefox");
    expect(browser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15")).toBe("safari");
  });

  test("knows them on an iPhone, where each has another name", () => {
    expect(browser(`${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`)).toBe("safari");
    expect(browser(`${IPHONE} CriOS/160.0.0.0 Mobile/15E148 Safari/604.1`)).toBe("chrome");
    expect(browser(`${IPHONE} FxiOS/147.0 Mobile/15E148 Safari/605.1.15`)).toBe("firefox");
    expect(browser(`${IPHONE} Version/26.0 EdgiOS/160.0.0.0 Mobile/15E148 Safari/604.1`)).toBe("edge");
  });

  test("takes a Chrome without brands for Chrome, as on a page without https", () => {
    expect(browser(CHROMIUM)).toBe("chrome");
  });

  test("names no browser that does not name itself", () => {
    expect(browser(CHROMIUM, ["Chromium", "Not)A;Brand"])).toBeNull(); // Vivaldi, as it comes.
    expect(browser(CHROMIUM, ["Android WebView", "Chromium"])).toBeNull();
    expect(browser(`${IPHONE} Mobile/15E148 Twitter for iPhone/11.50`)).toBeNull();
    expect(browser("SomeBot/1.0")).toBeNull();
  });
});
