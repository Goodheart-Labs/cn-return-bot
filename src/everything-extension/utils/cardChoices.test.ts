import { expect, test } from "bun:test";
import { closeCardsOpenedByReader, columnMode, openCard } from "./cardChoices";

test("opening a card closes the card the reader opened before", () => {
  const choices = openCard(openCard(new Map(), "a"), "b");
  expect([...choices]).toEqual([["a", false], ["b", true]]);
});

test("opening a card leaves cards that opened by themselves alone", () => {
  // A card that opened by itself has no entry, and opening another card
  // must not give it one.
  expect(openCard(new Map(), "a").has("helpful")).toBe(false);
});

test("a card closed once stays closed after the reader opens it and clicks elsewhere", () => {
  const closedOnce = new Map([["helpful", false]]);
  const reopened = openCard(closedOnce, "helpful");
  expect(closeCardsOpenedByReader(reopened).get("helpful")).toBe(false);
});

test("a card that opened by itself stays open once the reader has used it, whatever its note's new status shows as", () => {
  expect(columnMode(undefined, "open", false)).toBe("auto");
  expect(columnMode(undefined, "collapse", false)).toBe("closed");
  expect(columnMode(undefined, "collapse", true)).toBe("auto");
});

test("the close button closes a card the reader has used", () => {
  expect(columnMode(false, "open", true)).toBe("closed");
});
