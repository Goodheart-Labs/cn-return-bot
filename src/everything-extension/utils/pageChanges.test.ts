import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { pageChangesMoveNotes, type PageChange } from "./pageChanges";

// linkedom's MutationObserver reports every change as a child-list change on
// the root, so these tests build the change records by hand.
function change(target: Node, added: Node[] = [], removed: Node[] = []): PageChange {
  return { target, addedNodes: added as unknown as NodeList, removedNodes: removed as unknown as NodeList };
}

function page(html: string) {
  const { document } = parseHTML(html);
  return { document, article: document.querySelector("article")! };
}

describe("pageChangesMoveNotes", () => {
  test("a ticking clock outside the article does not move the notes", () => {
    const { document, article } = page("<html><head><script></script></head><body><aside>0:01</aside><article><p>Text</p></article></body></html>");
    const clock = document.querySelector("aside")!;
    expect(pageChangesMoveNotes([change(clock.firstChild!)], article, article)).toBe(false);
    expect(pageChangesMoveNotes([change(clock, [document.createTextNode("0:02")])], article, article)).toBe(false);
  });

  test("an analytics script added to the head does not move the notes", () => {
    const { document, article } = page("<html><head></head><body><article>Text</article></body></html>");
    expect(pageChangesMoveNotes([change(document.head, [document.createElement("script")])], article, article)).toBe(false);
  });

  test("an edit inside the article moves the notes", () => {
    const { article } = page("<html><body><article><p>Text</p></article></body></html>");
    expect(pageChangesMoveNotes([change(article.querySelector("p")!.firstChild!)], article, article)).toBe(true);
    expect(pageChangesMoveNotes([change(article)], article, article)).toBe(true);
  });

  test("a new article element moves the notes", () => {
    const { document, article } = page("<html><body><main><article>Old</article></main></body></html>");
    const replacement = document.createElement("article");
    expect(pageChangesMoveNotes([change(document.querySelector("main")!)], replacement, article)).toBe(true);
  });

  test("moving the article under a new parent moves the notes", () => {
    const { document, article } = page("<html><body><div></div><section><article>Text</article></section></body></html>");
    const section = document.querySelector("section")!;
    expect(pageChangesMoveNotes([change(document.querySelector("div")!, [section])], article, article)).toBe(true);
  });

  test("a stylesheet added, removed or edited anywhere moves the notes", () => {
    const { document, article } = page("<html><head><style>body{}</style></head><body><aside></aside><article>Text</article></body></html>");
    const sidebar = document.querySelector("aside")!;
    const style = document.querySelector("style")!;
    const link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    const wrapper = document.createElement("div");
    wrapper.append(document.createElement("style"));
    expect(pageChangesMoveNotes([change(style.firstChild!)], article, article)).toBe(true);
    expect(pageChangesMoveNotes([change(document.head, [link])], article, article)).toBe(true);
    expect(pageChangesMoveNotes([change(document.head, [], [style])], article, article)).toBe(true);
    expect(pageChangesMoveNotes([change(sidebar, [wrapper])], article, article)).toBe(true);
  });

  test("a page without an article element notices every change in its body", () => {
    const { document } = parseHTML("<html><body><p>Plain page</p></body></html>");
    expect(pageChangesMoveNotes([change(document.querySelector("p")!)], document.body, document.body)).toBe(true);
  });
});
