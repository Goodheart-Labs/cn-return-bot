import { expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { syncCheckButtons } from "./tweetCheckButtons";
import { tweetAround } from "./tweets";

// Two tweets of a timeline, written by hand in the shape of X's. That every
// tweet on a real page of x.com gets its button is checked every night by the
// site checks (src/site-checks/xChecks.ts).
const tweet = (handle: string, id: string) =>
  `<article><a href="/${handle}"><img alt="@${handle}"></a><a href="/${handle}/status/${id}">1h</a><button aria-haspopup="menu" aria-label="More"></button><div dir="auto">Words of ${handle}</div></article>`;
const timeline = () => parseHTML(`<html><body>${tweet("alice", "111")}${tweet("bob", "222")}</body></html>`).document;
const HOME = "https://x.com/home";
const buttons = (document: Document) => [...document.querySelectorAll("[data-cn-check-tweet]")];

test("reading the page again adds no second button", () => {
  const document = timeline();
  syncCheckButtons(document, HOME, () => true);
  const first = buttons(document);
  expect(first.map((button) => tweetAround(button, HOME)?.tweetId)).toEqual(["111", "222"]);
  syncCheckButtons(document, HOME, () => true);
  const again = buttons(document);
  expect(again.every((button, index) => button === first[index])).toBe(true);
});

test("a tweet that has a note, or gets one later, has no button", () => {
  const document = timeline();
  syncCheckButtons(document, HOME, (found) => found.tweetId !== "111");
  expect(buttons(document).map((button) => tweetAround(button, HOME)?.tweetId)).toEqual(["222"]);
  syncCheckButtons(document, HOME, () => false);
  expect(buttons(document)).toHaveLength(0);
});

test("a button X drew away is put back", () => {
  const document = timeline();
  syncCheckButtons(document, HOME, () => true);
  buttons(document)[0]!.remove();
  syncCheckButtons(document, HOME, () => true);
  expect(buttons(document)).toHaveLength(2);
});
