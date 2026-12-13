import { describe, expect, test } from "bun:test";
import type { WrittenNote } from "../api/fetchNotesWritten";
import { applyDeleteRule, likelyNotHelpfulNotes, notHelpfulNotes, type RatingCounts } from "./deleteRule";

const written: WrittenNote[] = [
  { id: "1", post_id: "p1", status: "currently_rated_not_helpful" },
  { id: "2", post_id: "p2", status: "currently_rated_helpful" },
  { id: "3", post_id: "p3", status: "needs_more_ratings" },
  { id: "4", post_id: "p4", status: "currently_rated_not_helpful" },
  { id: "5", post_id: "p5" },
];
const ids = (notes: WrittenNote[]) => notes.map((n) => n.id);
const counts = (helpful: number, somewhatHelpful: number, notHelpful: number): RatingCounts => ({ helpful, somewhatHelpful, notHelpful });

describe("notHelpfulNotes", () => {
  test("picks exactly the notes X rates Not Helpful", () => {
    expect(ids(notHelpfulNotes(written))).toEqual(["1", "4"]);
  });
});

describe("likelyNotHelpfulNotes", () => {
  const unrated = (id: string): WrittenNote => ({ id, post_id: `p${id}`, status: "needs_more_ratings" });

  test("picks an unrated note with 5 or more ratings, half or more of them Not Helpful", () => {
    const notes = [unrated("a"), unrated("b"), unrated("c"), unrated("d"), unrated("e")];
    const byNote = new Map([
      ["a", counts(0, 1, 12)],
      ["b", counts(2, 0, 2)],
      ["c", counts(20, 3, 21)],
      ["d", counts(2, 1, 3)],
    ]);
    expect(ids(likelyNotHelpfulNotes(notes, byNote))).toEqual(["a", "d"]);
  });

  test("never picks a note X rates Helpful, or one X has already rated Not Helpful", () => {
    const byNote = new Map([["1", counts(0, 0, 30)], ["2", counts(1, 0, 9)], ["5", counts(0, 0, 9)]]);
    expect(likelyNotHelpfulNotes(written, byNote)).toEqual([]);
  });
});

describe("applyDeleteRule", () => {
  const picked = notHelpfulNotes(written);

  test("deletes nothing while the rule is off", async () => {
    const calls: string[] = [];
    const deleted = await applyDeleteRule(picked, "rated Not Helpful", { enabled: false, deleteNote: async (id) => void calls.push(id), markDeleted: async () => {} });
    expect(deleted).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("deletes the picked notes and marks each", async () => {
    const calls: string[] = [];
    const marked: string[] = [];
    const deleted = await applyDeleteRule(picked, "rated Not Helpful", { enabled: true, deleteNote: async (id) => void calls.push(id), markDeleted: async (id) => void marked.push(id) });
    expect(calls).toEqual(["1", "4"]);
    expect(marked).toEqual(["1", "4"]);
    expect(deleted).toEqual(["1", "4"]);
  });

  test("a note X refuses to delete is not marked and does not stop the next", async () => {
    const marked: string[] = [];
    const deleted = await applyDeleteRule(picked, "rated Not Helpful", {
      enabled: true,
      deleteNote: async (id) => { if (id === "1") throw new Error("X said 403"); },
      markDeleted: async (id) => void marked.push(id),
    });
    expect(marked).toEqual(["4"]);
    expect(deleted).toEqual(["4"]);
  });
});
