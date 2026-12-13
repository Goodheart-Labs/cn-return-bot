import { describe, expect, test } from "bun:test";
import { bestScoredFirst } from "./submit";

const note = (runId: string, evalScore: number | null) => ({ runId, tweetId: runId, noteText: "A note.", sourceUrl: "", evalScore });
const noSave = async () => {};

describe("bestScoredFirst", () => {
  test("asks X for each note without a score, saves it, and puts the best first", async () => {
    const saved: Array<[string, number]> = [];
    const fromX: Record<string, number> = { old: 0.2, newer: 0.91 };
    const ordered = await bestScoredFirst([note("old", null), note("had", 0.5), note("newer", null)], {
      getScore: async (tweetId) => ({ score: fromX[tweetId] }),
      save: async (runId, score) => void saved.push([runId, score]),
    });
    expect(ordered.map((n) => n.runId)).toEqual(["newer", "had", "old"]);
    expect(saved).toEqual([["old", 0.2], ["newer", 0.91]]);
  });

  test("does not ask X again for a note that has its score", async () => {
    let asked = 0;
    await bestScoredFirst([note("had", 0.4)], { getScore: async () => ({ score: ++asked }), save: noSave });
    expect(asked).toBe(0);
  });

  test("keeps a note that X or the database could not score, after the scored ones and oldest first", async () => {
    const ordered = await bestScoredFirst([note("x-down", null), note("no-score", null), note("save-fails", null), note("low", -2)], {
      getScore: async (tweetId) => {
        if (tweetId === "x-down") throw new Error("X down");
        return tweetId === "no-score" ? { error: "API returned errors" } : { score: 0.5 };
      },
      save: async () => { throw new Error("database down"); },
    });
    expect(ordered.map((n) => n.runId)).toEqual(["low", "x-down", "no-score", "save-fails"]);
  });
});
