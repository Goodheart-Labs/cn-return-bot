import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import * as path from "path";
import { creatorPageHtml, itemPageHtml, type ItemPage } from "./notesPage";

const indexHtml = readFileSync(path.join(__dirname, "index.html"), "utf8");
const page = (name: string, note_count = 3) => creatorPageHtml(indexHtml, { slug: "a-b", name, note_count }, "https://commonnotes.net");

test("a creator's page carries its own title, description and address, and still starts the app", () => {
  const html = page("Astral Codex Ten");
  expect(html).toContain("<title>Notes on Astral Codex Ten · Common Notes</title>");
  expect(html).toContain('<meta property="og:title" content="Notes on Astral Codex Ten · Common Notes" />');
  expect(html.match(/content="3 notes that add context to claims in Astral Codex Ten\. /g)).toHaveLength(2);
  expect(html).toContain('<link rel="canonical" href="https://commonnotes.net/notes/a-b" />');
  expect(html.match(/<title>/g)).toHaveLength(1);
  expect(html).toContain('<div id="root"></div>');
});

test("a name cannot break out of its tag, and a $ in it stays a $", () => {
  const html = page('"><script>x</script> $& $1', 1);
  expect(html).not.toContain("<script>x");
  expect(html).toContain("&quot;&gt;&lt;script&gt;x&lt;/script&gt; $&amp; $1");
  expect(html).toContain("1 note that adds context");
});

test("a missing tag stops the page instead of leaving the home page's text", () => {
  expect(() => creatorPageHtml("<title>x</title>", { slug: "a", name: "A", note_count: 1 }, "https://commonnotes.net")).toThrow("description");
});

const item = (changes: Partial<ItemPage> = {}) =>
  itemPageHtml(indexHtml, { id: "id-1", title: "Links For October", creator: { slug: "acx", name: "Astral Codex Ten" }, noteCount: 2, bestNote: "The study\nhad 12 people.", ...changes }, "https://commonnotes.net");

test("a post's page carries the post's title, its address and its best note on one line", () => {
  const html = item();
  expect(html).toContain("<title>Notes on “Links For October” · Astral Codex Ten · Common Notes</title>");
  expect(html).toContain('<link rel="canonical" href="https://commonnotes.net/notes/acx/id-1" />');
  expect(html.match(/content="2 notes on Common Notes\. The study had 12 people\."/g)).toHaveLength(2);
});

test("a long note is cut at a word, and a post without a quotable note still has a description", () => {
  expect(item({ bestNote: "word ".repeat(100) })).toContain("word word…\"");
  expect(item({ bestNote: null, noteCount: 1 })).toContain('content="1 note on claims made here. ');
});
