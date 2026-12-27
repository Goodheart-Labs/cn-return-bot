import { describe, expect, test } from "bun:test";
import { withCapturedText } from "./capturedText";

/** A stand-in for the database that answers one read of the closed table. */
function closedTable(row: { title: string | null; full_text: string | null } | null, error: { message: string } | null = null) {
  const asked: string[] = [];
  const db = {
    from: (table: string) => ({
      select: () => ({ eq: (_column: string, id: string) => ({ maybeSingle: () => { asked.push(`${table}:${id}`); return Promise.resolve({ data: row, error }); } }) }),
    }),
  };
  return { db: db as never, asked };
}

describe("withCapturedText", () => {
  test("an item that is not marked comes back as it is, without a read", async () => {
    const { db, asked } = closedTable({ title: "closed", full_text: "closed" });
    const item = { id: "i1", title: "Public", full_text: "public text", text_captured: false };
    expect(await withCapturedText(db, item)).toBe(item);
    expect(asked).toEqual([]);
  });

  test("a marked item gets its title and text from the closed table", async () => {
    const { db, asked } = closedTable({ title: "The captured title", full_text: "the captured text" });
    const stored: { id: string; url: string; title: string | null; full_text: string | null; text_captured: boolean } = { id: "i1", url: "https://example.com/a", title: null, full_text: "", text_captured: true };
    const item = await withCapturedText(db, stored);
    expect(item).toEqual({ id: "i1", url: "https://example.com/a", title: "The captured title", full_text: "the captured text", text_captured: true });
    expect(asked).toEqual(["everything_item_captures:i1"]);
  });

  test("a marked item whose text was cleared stays without text, so the worker fetches the page", async () => {
    const { db } = closedTable({ title: "The captured title", full_text: "stale text" });
    expect((await withCapturedText(db, { id: "i1", title: null, full_text: null, text_captured: true })).full_text).toBeNull();
  });

  test("a marked item without a closed row has no text", async () => {
    const { db } = closedTable(null);
    expect(await withCapturedText(db, { id: "i1", title: null, full_text: "", text_captured: true })).toMatchObject({ title: null, full_text: null });
  });

  test("a failed read throws instead of passing the empty public row on", async () => {
    const { db } = closedTable(null, { message: "permission denied" });
    await expect(withCapturedText(db, { id: "i1", title: null, full_text: "", text_captured: true })).rejects.toThrow("permission denied");
  });
});
