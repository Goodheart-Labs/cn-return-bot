import { beforeEach, describe, expect, mock, test } from "bun:test";
import { PASSAGE_CHECK } from "../everything-core/requestProgress";
import { dbMock, dbState, resetDbState } from "./dbMock";

/* These tests cover the decision table in consumeNoteRequest: which existing
 * items refuse a request, which are promoted to a whole-page check, and which
 * are only marked as requested. The db module is mocked, so no database runs. */

mock.module("./db", dbMock);
mock.module("./pipeline/cleanCapturedText", () => ({
  cleanCapturedPageText: (text: string) => Promise.resolve({ text: `cleaned:${text}`, costUsd: 0.004 }),
}));
let readerBudgetSpent = false;
mock.module("./spendCap", () => ({ requestBudgetExhausted: () => Promise.resolve(readerBudgetSpent) }));

const { consumeNoteRequest, NOT_PUBLIC_POST_REASON, VISIBILITY_UNKNOWN_REASON } = await import("./consumeRequests");

const request = (overrides: Record<string, unknown> = {}) => ({
  id: "req-1",
  page_url: "https://example.com/post",
  page_title: "A post",
  selection: null,
  page_text: null,
  ...overrides,
});

beforeEach(() => {
  resetDbState();
  readerBudgetSpent = false;
});

describe("consumeNoteRequest", () => {
  test("a finished whole-page check refuses the request", async () => {
    dbState.existingItem = { id: "item-1", status: "done", checked_scope: "page", first_checked_at: "2026-10-29T14:15:24Z" };
    const outcome = await consumeNoteRequest(request() as never);
    expect(outcome.kind).toBe("already_checked");
    expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "done", "page was already checked", "item-1"]);
    expect(dbState.calls.promoteItemToWholePage).toBeUndefined();
  });

  test("a selected passage on a finished whole-page check puts the page back in the queue", async () => {
    dbState.existingItem = { id: "item-1", status: "done", checked_scope: "page", first_checked_at: "2026-10-29T14:15:24Z" };
    const outcome = await consumeNoteRequest(request({ selection: "a passage the page check skipped", steer: "the date looks wrong" }) as never);
    expect(outcome.kind).toBe("queued");
    expect(dbState.calls.requeueItem?.[0]).toEqual(["item-1"]);
    expect(dbState.calls.markItemRequested?.[0]).toEqual(["item-1"]);
    expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "enqueued", PASSAGE_CHECK.running, "item-1"]);
    expect(dbState.calls.promoteItemToWholePage).toBeUndefined();
  });

  test("a page checked in full still refuses a whole-page request while it waits in the queue for a passage", async () => {
    dbState.existingItem = { id: "item-1", status: "queued", checked_scope: "page", first_checked_at: "2026-10-29T14:15:24Z" };
    const outcome = await consumeNoteRequest(request() as never);
    expect(outcome.kind).toBe("already_checked");
    expect(dbState.calls.markItemRequested).toBeUndefined();
  });

  test("an item a worker is holding leaves the request pending", async () => {
    dbState.existingItem = { id: "item-1", status: "processing", checked_scope: "page", first_checked_at: null };
    const outcome = await consumeNoteRequest(request() as never);
    expect(outcome.kind).toBe("deferred");
    expect(dbState.calls.resolveNoteRequest).toBeUndefined();
  });

  test("a reader-note item is promoted with the cleaned page text", async () => {
    dbState.existingItem = { id: "item-1", status: "done", checked_scope: null, first_checked_at: null };
    const outcome = await consumeNoteRequest(request({ page_text: "body" }) as never);
    expect(outcome.kind).toBe("queued");
    expect(outcome.detail).toContain("promoted");
    expect(dbState.calls.promoteItemToWholePage?.[0]).toEqual(["item-1", "cleaned:body", { requested: true }]);
    expect(dbState.calls.insertItemRun?.[0]).toEqual(["item-1", "capture_cleanup", 0.004, "reader"]);
    expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "enqueued", null, "item-1"]);
  });

  test("a paragraph item is promoted, and the request row still names the passage for the note writer", async () => {
    dbState.existingItem = { id: "item-1", status: "done", checked_scope: "paragraph", first_checked_at: null };
    await consumeNoteRequest(request({ selection: "some passage" }) as never);
    expect(dbState.calls.promoteItemToWholePage?.[0]?.[0]).toBe("item-1");
    expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "enqueued", PASSAGE_CHECK.running, "item-1"]);
  });

  test("a promoted YouTube item carries no text, so the worker fetches the transcript", async () => {
    dbState.existingItem = { id: "item-1", status: "done", checked_scope: null, first_checked_at: null };
    await consumeNoteRequest(request({ page_url: "https://www.youtube.com/watch?v=abcdefghijk", page_text: "player chrome" }) as never);
    expect(dbState.calls.promoteItemToWholePage?.[0]).toEqual(["item-1", null, { requested: true }]);
  });

  test("a queued whole-page item is only marked as requested, keeping its body text", async () => {
    dbState.existingItem = { id: "item-1", status: "queued", checked_scope: "page", first_checked_at: null };
    const outcome = await consumeNoteRequest(request() as never);
    expect(outcome.kind).toBe("queued");
    expect(outcome.detail).toContain("marked existing item as requested");
    expect(dbState.calls.promoteItemToWholePage).toBeUndefined();
    expect(dbState.calls.requeueItem).toBeUndefined();
    expect(dbState.calls.markItemRequested?.[0]).toEqual(["item-1"]);
  });

  test("an errored whole-page item is requeued and marked as requested", async () => {
    dbState.existingItem = { id: "item-1", status: "error", checked_scope: "page", first_checked_at: null };
    await consumeNoteRequest(request() as never);
    expect(dbState.calls.requeueItem?.[0]).toEqual(["item-1"]);
    expect(dbState.calls.markItemRequested?.[0]).toEqual(["item-1"]);
  });

  test("a fresh whole-page request inserts a page-scope item", async () => {
    await consumeNoteRequest(request({ page_text: "body" }) as never);
    const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
    expect(row.checked_scope).toBe("page");
    expect(row.full_text).toBe("cleaned:body");
    // The mark is what makes the database keep the title and text closed (CN-039).
    expect(row.text_captured).toBe(true);
    expect(row.title).toBe("A post");
    expect(dbState.calls.insertItemRun?.[0]).toEqual(["new-item-id", "capture_cleanup", 0.004, "reader"]);
  });

  test("once the reader budget is spent, the raw capture is queued without a cleanup call", async () => {
    readerBudgetSpent = true;
    await consumeNoteRequest(request({ page_text: "body" }) as never);
    const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
    expect(row.full_text).toBe("body");
    expect(dbState.calls.insertItemRun).toBeUndefined();
  });

  test("a fresh paragraph request inserts a paragraph-scope item whose text is the selection", async () => {
    await consumeNoteRequest(request({ selection: "just this bit" }) as never);
    const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
    expect(row.checked_scope).toBe("paragraph");
    expect(row.full_text).toBe("just this bit");
    expect(row.text_captured).toBe(true);
    expect(dbState.calls.insertItemRun).toBeUndefined();
    expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "enqueued", PASSAGE_CHECK.running, "new-item-id"]);
  });
});

/* A newly requested page goes under its creator's project, or under "Around
 * the web" when it has no creator we follow (GOO-290). */
describe("the project a new requested page goes under", () => {
  const projectLookup = () => dbState.calls.resolveProjectId?.[0]?.[0];

  test("a custom-domain Substack post goes to the publication the extension named", async () => {
    await consumeNoteRequest(
      request({ page_url: "https://www.verysane.ai/p/is-metr-a-meaningful-check-on-anthropic", feed_url: "https://verysane.substack.com" }) as never,
    );
    expect(projectLookup()).toEqual({ slug: "verysane", feedUrl: "https://verysane.substack.com" });
  });

  test("a YouTube video goes to the channel the extension named", async () => {
    await consumeNoteRequest(
      request({ page_url: "https://www.youtube.com/watch?v=abcdefghijk", feed_url: "https://www.youtube.com/@DwarkeshPatel" }) as never,
    );
    expect(projectLookup()).toEqual({ slug: "dwarkeshpatel", feedUrl: "https://www.youtube.com/@DwarkeshPatel" });
  });

  test("a request that names no creator still finds a *.substack.com publication from the address", async () => {
    await consumeNoteRequest(request({ page_url: "https://thezvi.substack.com/p/ai-120" }) as never);
    expect(projectLookup()).toEqual({ slug: "thezvi", feedUrl: "https://thezvi.substack.com" });
  });

  test("a creator value that is not a feed we know is ignored", async () => {
    await consumeNoteRequest(request({ feed_url: "https://example.com/" }) as never);
    expect(projectLookup()).toEqual({ slug: "web" });
  });

  test("a page with no creator goes to Around the web", async () => {
    await consumeNoteRequest(request() as never);
    expect(projectLookup()).toEqual({ slug: "web" });
  });
  describe("what a reader's device sent stays out of the public row (CN-039)", () => {
    test("a request without captured text passes on no title: the worker takes it from its own read", async () => {
      await consumeNoteRequest(request({ page_title: "My private tab title" }) as never);
      const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
      expect(row.text_captured).toBe(false);
      expect(row.title).toBeUndefined();
      expect(row.full_text).toBeUndefined();
    });

    test("a YouTube request is not a capture and carries neither the tab's title nor its text", async () => {
      await consumeNoteRequest(request({ page_url: "https://www.youtube.com/watch?v=abcdefghijk", page_title: "A video - YouTube", page_text: "player chrome" }) as never);
      const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
      expect(row.text_captured).toBe(false);
      expect(row.title).toBeUndefined();
      expect(row.full_text).toBeUndefined();
    });
  });

  describe("posts on X", () => {
    const tweet = { page_url: "https://x.com/someone/status/1234567890", page_text: "the tweet's words" };
    const noPause = () => Promise.resolve();

    test("a post X shows to everyone is queued as a capture", async () => {
      const outcome = await consumeNoteRequest(request(tweet) as never, () => Promise.resolve("public"));
      expect(outcome.kind).toBe("queued");
      expect((dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>).text_captured).toBe(true);
    });

    test("a post that is not public is refused, and nothing of it is stored", async () => {
      const outcome = await consumeNoteRequest(request(tweet) as never, () => Promise.resolve("not_public"));
      expect(outcome.kind).toBe("refused");
      expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "skipped", NOT_PUBLIC_POST_REASON, null]);
      expect(dbState.calls.insertQueuedItem).toBeUndefined();
      expect(dbState.calls.promoteItemToWholePage).toBeUndefined();
      expect(dbState.calls.markItemRequested).toBeUndefined();
    });

    test("a post that is not public is refused even when we already have an item for it", async () => {
      dbState.existingItem = { id: "item-1", status: "done", checked_scope: null, first_checked_at: null };
      const outcome = await consumeNoteRequest(request(tweet) as never, () => Promise.resolve("not_public"));
      expect(outcome.kind).toBe("refused");
      expect(dbState.calls.promoteItemToWholePage).toBeUndefined();
    });

    test("while X does not answer, the request waits and nothing is stored", async () => {
      const outcome = await consumeNoteRequest(request(tweet) as never, () => Promise.resolve("unknown"), new Date(), noPause);
      expect(outcome.kind).toBe("deferred");
      expect(dbState.calls.resolveNoteRequest).toBeUndefined();
      expect(dbState.calls.insertQueuedItem).toBeUndefined();
    });

    test("a request X would not answer for in 30 minutes fails, so the reader gets an answer", async () => {
      const asked = { ...tweet, created_at: "2026-12-26T10:00:00Z" };
      const early = await consumeNoteRequest(request(asked) as never, () => Promise.resolve("unknown"), new Date("2026-12-26T10:29:00Z"), noPause);
      expect(early.kind).toBe("deferred");
      const late = await consumeNoteRequest(request(asked) as never, () => Promise.resolve("unknown"), new Date("2026-12-26T10:31:00Z"), noPause);
      expect(late.kind).toBe("refused");
      expect(dbState.calls.resolveNoteRequest?.[0]).toEqual(["req-1", "error", VISIBILITY_UNKNOWN_REASON, null]);
      expect(dbState.calls.insertQueuedItem).toBeUndefined();
    });

    test("one hiccup does not decide it: X is asked a second time", async () => {
      const answers = ["unknown", "public"] as const;
      let asked = 0;
      const old = { ...tweet, created_at: "2026-12-26T08:00:00Z" };
      const outcome = await consumeNoteRequest(request(old) as never, () => Promise.resolve(answers[asked++]!), new Date("2026-12-26T10:00:00Z"), noPause);
      expect(asked).toBe(2);
      expect(outcome.kind).toBe("queued");
    });

    test("an article on X, which nothing can vouch for, is queued without the words the reader's session showed", async () => {
      let asked = 0;
      const article = { page_url: "https://x.com/someone/article/1813948213460926465", page_text: "the article's words", selection: "selected words" };
      const outcome = await consumeNoteRequest(request(article) as never, () => { asked++; return Promise.resolve("public"); });
      expect(outcome.kind).toBe("queued");
      expect(asked).toBe(0);
      const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
      expect(row.full_text).toBeUndefined();
      expect(row.title).toBeUndefined();
      expect(row.text_captured).toBe(false);
      expect(row.checked_scope).toBe("page");
    });

    test("a Google Doc is queued without the reader's capture, so only a doc everyone can open gets checked", async () => {
      const doc = { page_url: "https://docs.google.com/document/d/1x/edit", page_title: "Private plan", page_text: "the doc's words" };
      await consumeNoteRequest(request(doc) as never);
      const row = dbState.calls.insertQueuedItem?.[0]?.[0] as Record<string, unknown>;
      expect(row.full_text).toBeUndefined();
      expect(row.title).toBeUndefined();
      expect(row.text_captured).toBe(false);
    });

    test("a page that is not a post on X is never asked about", async () => {
      let asked = 0;
      await consumeNoteRequest(request({ page_text: "body" }) as never, () => { asked++; return Promise.resolve("not_public"); });
      expect(asked).toBe(0);
      expect(dbState.calls.insertQueuedItem).toHaveLength(1);
    });
  });
});
