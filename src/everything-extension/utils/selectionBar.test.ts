import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { isArticle, selectionBarSpot } from "./selectionBar";

const SCREEN = { width: 400, height: 800 };
const BAR = { width: 200, height: 48 };

describe("where the bar under selected words goes", () => {
  test("centred under the words, clear of Android's selection handles", () => {
    expect(selectionBarSpot({ left: 150, right: 250, bottom: 300 }, BAR, SCREEN)).toEqual({ left: 100, top: 330 });
  });

  test("words at either edge keep the whole bar on the screen", () => {
    expect(selectionBarSpot({ left: 0, right: 40, bottom: 300 }, BAR, SCREEN).left).toBe(8);
    expect(selectionBarSpot({ left: 360, right: 400, bottom: 300 }, BAR, SCREEN).left).toBe(192);
  });

  test("a selection that ends outside the screen keeps the bar inside it", () => {
    expect(selectionBarSpot({ left: 150, right: 250, bottom: 2000 }, BAR, SCREEN).top).toBe(744);
    expect(selectionBarSpot({ left: 150, right: 250, bottom: -500 }, BAR, SCREEN).top).toBe(8);
  });
});

describe("which pages get the bar", () => {
  const container = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document.body.firstElementChild as unknown as Element;

  test("an article and a forum post", () => {
    expect(isArticle(container("<article></article>"), "https://example.com/essay")).toBe(true);
    expect(isArticle(container("<div></div>"), "https://www.lesswrong.com/posts/DZPodskqJJNEkMLvH/some-post")).toBe(true);
  });

  test("not a page without an article, such as an app", () => {
    expect(isArticle(container("<main></main>"), "https://example.com/chat")).toBe(false);
  });
});
