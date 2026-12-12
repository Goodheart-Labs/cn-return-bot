import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { parseHTML } from "linkedom";
import { syncCheckButtons } from "./tweetCheckButtons";
import { tweetAround } from "./tweets";

// The saved pages of x.com that utils/tweets.test.ts explains.
const page = (fixture: string) =>
  parseHTML(`<html><body>${readFileSync(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8")}</body></html>`).document;
const NASA = "https://x.com/NASA";
const buttons = (document: Document) => [...document.querySelectorAll("[data-cn-check-tweet]")];

test("every tweet gets one button, just before its More button, and it finds its tweet", () => {
  const document = page("x-profile-page.html");
  syncCheckButtons(document, NASA, () => true);
  expect(buttons(document).map((button) => tweetAround(button, NASA)?.tweetId)).toEqual(["2130430880464470440", "2130418116437905665"]);
  for (const button of buttons(document)) {
    expect(button.nextElementSibling?.getAttribute("aria-label")).toBe("More");
    expect(button.getAttribute("aria-label")).toBe("Check this post with Common Notes");
  }
});

test("reading the page again adds no second button", () => {
  const document = page("x-status-page.html");
  const url = "https://x.com/Seanald_Connery/status/2130448337816142177";
  syncCheckButtons(document, url, () => true);
  const first = buttons(document);
  expect(first).toHaveLength(3);
  syncCheckButtons(document, url, () => true);
  const again = buttons(document);
  expect(again).toHaveLength(3);
  expect(again.every((button, index) => button === first[index])).toBe(true);
});

test("a tweet that has a note, or gets one later, has no button", () => {
  const document = page("x-profile-page.html");
  syncCheckButtons(document, NASA, (tweet) => tweet.tweetId !== "2130430880464470440");
  expect(buttons(document).map((button) => tweetAround(button, NASA)?.tweetId)).toEqual(["2130418116437905665"]);
  syncCheckButtons(document, NASA, () => false);
  expect(buttons(document)).toHaveLength(0);
});

test("a button X drew away is put back", () => {
  const document = page("x-profile-page.html");
  syncCheckButtons(document, NASA, () => true);
  buttons(document)[0]!.remove();
  syncCheckButtons(document, NASA, () => true);
  expect(buttons(document)).toHaveLength(2);
});
