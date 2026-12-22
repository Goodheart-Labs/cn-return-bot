import { expect, test } from "bun:test";
import { creatorPath } from "./notesPage";
import { itemPage, type ItemRow, sitemapXml } from "./sitemap";

test("the sitemap lists the fixed pages and the address of every notes page", () => {
  const xml = sitemapXml(["zvi", "a&b c"].map(creatorPath));
  expect(xml).toStartWith('<?xml version="1.0" encoding="UTF-8"?>');
  expect(xml).toContain("<loc>https://commonnotes.net/</loc>");
  expect(xml).toContain("<loc>https://commonnotes.net/notes/zvi</loc>");
  expect(xml).toContain("<loc>https://commonnotes.net/notes/a%26b%20c</loc>");
  expect(xml.match(/<url>/g)).toHaveLength(11);
});

test("a post quotes the note most likely to help, never a rejected or stale one", () => {
  const note = (text: string, feed_band: string, p_helpful: number) => ({ note: text, feed_band, p_helpful });
  const row = (...claims: ItemRow["claims"]): ItemRow => ({ id: "i", title: null, created_at: "2026-12-17", project: { slug: "a", name: "A" }, claims });
  const page = itemPage(row({ notes: [note("stale", "stale", 0.9), note("fair", "needs_ratings", 0.3)] }, { notes: [note("good", "helpful", 0.6)] }));
  expect(page).toMatchObject({ bestNote: "good", noteCount: 3, title: "Untitled" });
  expect(itemPage(row({ notes: [note("bad", "not_helpful", 0.1)] }))).toMatchObject({ bestNote: null, notes: [] });
  const quoted = itemPage(row({ context_quote: "first", notes: [note("low", "needs_ratings", 0.2)] }, { context_quote: "kept", notes: [note("high", "helpful", 0.8), note("stale", "stale", 0.9)] }));
  expect(quoted.notes).toEqual([{ quote: "kept", note: "high" }, { quote: "first", note: "low" }]);
});
