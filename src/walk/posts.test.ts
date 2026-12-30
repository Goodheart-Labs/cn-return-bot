import { beforeEach, describe, expect, mock, test } from "bun:test";
import { dbMock, dbState, resetDbState } from "../everything/dbMock";

/* cn-walk adds a recent post that has no item, makes a reader-note or
 * paragraph item a whole-page check, and leaves a whole-page item alone. */

mock.module("../everything/db", dbMock);
beforeEach(resetDbState);

const { addNewPosts, recentEntries, substackEntries } = await import("./posts");

const creator = { project_slug: "test", feed_type: "substack" as const, feed_url: "https://test.substack.com", prioritized: false, priorityUntil: null, score: { visitors_per_post: 1, posts: 2, people: 2 }, walkScore: 1 };
const today = new Date().toISOString().slice(0, 10);
const entry = (url: string, publishedAt = today) => ({ source: "substack" as const, url, matchKey: url, title: url, fullText: "Body", publishedAt });

describe("recentEntries", () => {
  test("posts older than two weeks are left out", () => {
    const now = new Date("2026-11-19T12:00:00Z");
    expect(recentEntries([entry("a", "2026-11-06"), entry("b", "2026-11-04")], now).map((e) => e.url)).toEqual(["a"]);
  });
});

describe("substackEntries", () => {
  // The whole body of https://harryjsisson.substack.com/p/trumps-family-just-got-caught-doing, a video post, on 2026-12-30.
  const subscribeBox =
    '<div class="subscription-widget-wrap-editor" data-attrs="{&quot;url&quot;:&quot;https://harryjsisson.substack.com/subscribe?&quot;,&quot;text&quot;:&quot;Subscribe&quot;,&quot;language&quot;:&quot;en&quot;}" data-component-name="SubscribeWidgetToDOM"><div class="subscription-widget show-subscribe"><div class="preamble"><p class="cta-caption">This Substack is reader-supported. To receive new posts and support my work, consider becoming a free or paid subscriber.</p></div><form class="subscription-widget-subscribe"><input type="email" class="email-input" name="email" placeholder="Type your email&#8230;" tabindex="-1"><input type="submit" class="button primary" value="Subscribe"><div class="fake-input-wrapper"><div class="fake-input"></div><div class="fake-button"></div></div></form></div></div><p></p>';
  const post = (url: string, bodyHtml: string, paywalled = false) => ({ url, title: url, publishedAt: "2026-12-30T01:00:00.000Z", bodyHtml, paywalled });

  test("a post whose body is only the subscribe box is left out, and a post with text keeps the box's line", () => {
    const entries = substackEntries([post("video", subscribeBox), post("essay", `<p>Rents rose 4%.</p>${subscribeBox}`), post("paid", "<p>Preview</p>", true)]);
    expect(entries.map((e) => [e.url, e.fullText])).toEqual([
      ["essay", "Rents rose 4%.\n\nThis Substack is reader-supported. To receive new posts and support my work, consider becoming a free or paid subscriber."],
    ]);
  });
});

describe("addNewPosts", () => {
  test("a recent post without an item is added with its text", async () => {
    dbState.knownItems = [];
    expect(await addNewPosts(creator, "Test", [entry("https://test.substack.com/p/new")], false)).toBe(1);
    const [rows] = dbState.calls.enqueueItems![0]! as [{ url: string; full_text: string }[]];
    expect(rows.map((r) => [r.url, r.full_text])).toEqual([["https://test.substack.com/p/new", "Body"]]);
  });

  test("a whole-page item is left alone, whatever its status", async () => {
    dbState.knownItems = [{ id: "i1", url: "https://test.substack.com/p/old", checked_scope: "page" }];
    expect(await addNewPosts(creator, "Test", [entry("https://test.substack.com/p/old")], false)).toBe(0);
    expect(dbState.calls.enqueueItems).toBeUndefined();
  });

  test("a reader-note item becomes a whole-page check, without a request", async () => {
    dbState.knownItems = [{ id: "i1", url: "https://test.substack.com/p/noted", checked_scope: null }];
    expect(await addNewPosts(creator, "Test", [entry("https://test.substack.com/p/noted")], false)).toBe(1);
    expect(dbState.calls.promoteItemToWholePage?.[0]).toEqual(["i1", "Body", { requested: false }]);
    expect(dbState.calls.enqueueItems).toBeUndefined();
  });

  test("a dry run writes nothing", async () => {
    dbState.knownItems = [];
    expect(await addNewPosts(creator, "Test", [entry("https://test.substack.com/p/new")], true)).toBe(1);
    expect(dbState.calls.enqueueItems).toBeUndefined();
  });
});
