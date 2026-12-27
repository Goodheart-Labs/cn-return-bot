import { expect, test } from "bun:test";
import { languageName, planTranslation, translateLink, translateNote, type BuiltInTranslator, type TranslationDeps } from "./noteTranslation";

const SPANISH = "El clip procede de un documental sobre bandas criminales. https://example.com/a_b?c=d";

/** A translator that has `availability` for every pair and marks what it
 *  translated, so a test sees which pieces went through it. */
function translator(availability: Awaited<ReturnType<BuiltInTranslator["availability"]>>) {
  const pairs: string[] = [];
  const built: BuiltInTranslator = {
    availability: async (pair) => (pairs.push(`${pair.sourceLanguage}>${pair.targetLanguage}`), availability),
    create: async () => ({ translate: async (text) => `[${text}]` }),
  };
  return { pairs, built };
}

function deps(over: Partial<TranslationDeps> & { language?: string; isReliable?: boolean }): TranslationDeps {
  return {
    readerLanguages: ["en-GB", "en"],
    detect: async () => ({ isReliable: over.isReliable ?? true, languages: [{ language: over.language ?? "es", percentage: 98 }] }),
    translator: undefined,
    ...over,
  };
}

test("a Spanish note is translated at once for an English reader whose browser can", async () => {
  const { pairs, built } = translator("available");
  expect(await planTranslation(SPANISH, deps({ translator: built }))).toEqual({ from: "es", to: "en", how: "now" });
  expect(pairs).toEqual(["es>en"]);
});

test("a language the browser must download first waits for a press", async () => {
  expect((await planTranslation(SPANISH, deps({ translator: translator("downloadable").built })))?.how).toBe("on_press");
  expect((await planTranslation(SPANISH, deps({ translator: translator("downloading").built })))?.how).toBe("on_press");
});

test("a browser without a translator, or without this language, gets the link", async () => {
  expect((await planTranslation(SPANISH, deps({})))?.how).toBe("link");
  expect((await planTranslation(SPANISH, deps({ translator: translator("unavailable").built })))?.how).toBe("link");
  const broken: BuiltInTranslator = { availability: async () => Promise.reject(new Error("no")), create: async () => Promise.reject(new Error("no")) };
  expect((await planTranslation(SPANISH, deps({ translator: broken })))?.how).toBe("link");
});

test("a note in one of the reader's languages is left alone", async () => {
  expect(await planTranslation("The clip is from a documentary.", deps({ language: "en" }))).toBeNull();
  expect(await planTranslation(SPANISH, deps({ readerLanguages: ["en-US", "es-419"] }))).toBeNull();
});

test("one language under two codes is still the reader's language", async () => {
  expect(await planTranslation(SPANISH, deps({ language: "iw", readerLanguages: ["he-IL"] }))).toBeNull();
  expect(await planTranslation(SPANISH, deps({ language: "no", readerLanguages: ["nb-NO"] }))).toBeNull();
});

test("a reader of traditional Chinese is not given the simplified script", async () => {
  const { pairs, built } = translator("available");
  const plan = await planTranslation(SPANISH, deps({ readerLanguages: ["zh-HK"], translator: built }));
  expect(plan?.to).toBe("zh-Hant");
  expect(pairs).toEqual(["es>zh-Hant"]);
  expect(new URL(translateLink(SPANISH, plan!)).searchParams.get("tl")).toBe("zh-TW");
  expect((await planTranslation(SPANISH, deps({ readerLanguages: ["zh-CN"] })))?.to).toBe("zh");
});

test("a note whose language the browser is not sure of is left alone", async () => {
  expect(await planTranslation(SPANISH, deps({ isReliable: false }))).toBeNull();
  expect(await planTranslation(SPANISH, deps({ language: "und" }))).toBeNull();
  expect(await planTranslation(SPANISH, deps({ detect: async () => Promise.reject(new Error("no detector")) }))).toBeNull();
  expect(await planTranslation(SPANISH, deps({ detect: async () => ({ isReliable: true, languages: [] }) }))).toBeNull();
});

test("the language is read from the note's words, not from its web addresses", async () => {
  let seen = "";
  await planTranslation(SPANISH, deps({ detect: async (text) => ((seen = text), { isReliable: true, languages: [] }) }));
  expect(seen).not.toContain("http");
  expect(seen).toContain("documental");
});

test("the translation keeps every web address and the space around it", async () => {
  const text = "Uno. https://a.example/x_(y)\n\nDos: https://b.example/?q=1 ";
  const out = await translateNote(text, { from: "es", to: "en", how: "now" }, translator("available").built);
  expect(out).toBe("[Uno.] https://a.example/x_(y)\n\n[Dos:] https://b.example/?q=1 ");
});

test("the link opens the whole note in Google Translate", () => {
  const url = new URL(translateLink(SPANISH, { from: "es", to: "en", how: "link" }));
  expect(url.origin + url.pathname).toBe("https://translate.google.com/");
  expect(url.searchParams.get("sl")).toBe("es");
  expect(url.searchParams.get("tl")).toBe("en");
  expect(url.searchParams.get("text")).toBe(SPANISH);
});

test("the language is named in the reader's language", () => {
  expect(languageName({ from: "es", to: "en", how: "now" })).toBe("Spanish");
  expect(languageName({ from: "es", to: "de", how: "now" })).toBe("Spanisch");
});
