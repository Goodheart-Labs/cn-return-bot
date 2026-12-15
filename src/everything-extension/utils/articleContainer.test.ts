import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { findContainer } from "./articleContainer";

const found = (html: string) => findContainer(parseHTML(`<html><body>${html}</body></html>`).document as unknown as Document).id;
const words = (count: number) => "word ".repeat(count);

describe("the element that holds the page's text", () => {
  test("Substack: the article's body", () => {
    expect(found(`<main id="main"><article><h1>Title</h1><div class="available-content" id="body">${words(50)}</div></article></main>`)).toBe("body");
  });

  test("the post's article, also when a small article comes before it, as on NPR", () => {
    expect(found(`<article id="player">${words(5)}</article><main id="main"><article id="story">${words(300)}<article id="nested">${words(40)}</article></article></main>`)).toBe("story");
  });

  test("main, when every article is a card of another post, as on the EA Forum", () => {
    expect(found(`<main id="main"><div>${words(600)}</div><article id="card">${words(20)}</article><article>${words(30)}</article></main>`)).toBe("main");
  });

  test("the body, on a page with neither", () => {
    expect(parseHTML(`<html><body id="body"><p>${words(9)}</p></body></html>`).document.body.id).toBe("body");
    expect(found(`<p>${words(9)}</p>`)).toBe("");
  });
});
