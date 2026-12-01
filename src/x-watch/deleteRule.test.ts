import { describe, expect, test } from "bun:test";
import type { WrittenNote } from "../api/fetchNotesWritten";
import { applyDeleteRule } from "./deleteRule";

const written: WrittenNote[] = [
  { id: "1", post_id: "p1", status: "currently_rated_not_helpful" },
  { id: "2", post_id: "p2", status: "currently_rated_helpful" },
  { id: "3", post_id: "p3", status: "needs_more_ratings" },
  { id: "4", post_id: "p4", status: "currently_rated_not_helpful" },
  { id: "5", post_id: "p5" },
];

describe("applyDeleteRule", () => {
  test("deletes nothing while the rule is off", async () => {
    const calls: string[] = [];
    const deleted = await applyDeleteRule(written, { enabled: false, deleteNote: async (id) => void calls.push(id), markDeleted: async () => {} });
    expect(deleted).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("deletes exactly the notes X rates Not Helpful, and marks each", async () => {
    const calls: string[] = [];
    const marked: string[] = [];
    const deleted = await applyDeleteRule(written, { enabled: true, deleteNote: async (id) => void calls.push(id), markDeleted: async (id) => void marked.push(id) });
    expect(calls).toEqual(["1", "4"]);
    expect(marked).toEqual(["1", "4"]);
    expect(deleted).toEqual(["1", "4"]);
  });

  test("a note X refuses to delete is not marked and does not stop the next", async () => {
    const marked: string[] = [];
    const deleted = await applyDeleteRule(written, {
      enabled: true,
      deleteNote: async (id) => { if (id === "1") throw new Error("X said 403"); },
      markDeleted: async (id) => void marked.push(id),
    });
    expect(marked).toEqual(["4"]);
    expect(deleted).toEqual(["4"]);
  });
});
