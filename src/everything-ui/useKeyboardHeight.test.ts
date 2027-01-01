import { expect, test } from "bun:test";
import { keyboardHeight } from "./useKeyboardHeight";

test("an open keyboard covers what the reader no longer sees", () => {
  expect(keyboardHeight(807, { height: 493, scale: 1 })).toBe(314);
});

test("the browser's own bars are no keyboard", () => {
  expect(keyboardHeight(807, { height: 747, scale: 1 })).toBe(0);
});

test("zooming in is no keyboard, and an open keyboard still counts while zoomed in", () => {
  expect(keyboardHeight(800, { height: 400, scale: 2 })).toBe(0);
  expect(keyboardHeight(800, { height: 250, scale: 2 })).toBe(300);
});
