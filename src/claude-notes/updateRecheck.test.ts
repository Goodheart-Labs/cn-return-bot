import { expect, test } from "bun:test";
import { openUpdateRecheck } from "./store";

test("an update recheck is open from its mark until a check finishes after it", () => {
  const marked = "2026-12-12T10:00:00Z";
  expect(openUpdateRecheck({ update_recheck_at: marked, processed_at: "2026-11-20T08:00:00Z" })).toBe(marked);
  expect(openUpdateRecheck({ update_recheck_at: marked, processed_at: null })).toBe(marked);
  expect(openUpdateRecheck({ update_recheck_at: marked, processed_at: "2026-12-12T11:00:00Z" })).toBeNull();
  expect(openUpdateRecheck({ update_recheck_at: null, processed_at: "2026-11-20T08:00:00Z" })).toBeNull();
});
