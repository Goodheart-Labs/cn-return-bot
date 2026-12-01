import { describe, expect, test } from "bun:test";
import { recordEvalScore } from "./submit";

const note = { runId: "run-1", tweetId: "1", noteText: "A note.", sourceUrl: "", evalScore: null };

describe("recordEvalScore", () => {
  test("saves the score X gives the note", async () => {
    const saved: Array<[string, number]> = [];
    await recordEvalScore(note, { getScore: async () => ({ score: 0.91 }), save: async (runId, score) => void saved.push([runId, score]) });
    expect(saved).toEqual([["run-1", 0.91]]);
  });

  test("does not ask X again for a note that has its score", async () => {
    let asked = 0;
    await recordEvalScore({ ...note, evalScore: 0.4 }, { getScore: async () => ({ score: ++asked }), save: async () => {} });
    expect(asked).toBe(0);
  });

  test("lets the note go out when X gives no score or the save fails", async () => {
    let saves = 0;
    await recordEvalScore(note, { getScore: async () => ({ error: "API returned errors" }), save: async () => void saves++ });
    expect(saves).toBe(0);
    await recordEvalScore(note, { getScore: async () => ({ score: 0.5 }), save: async () => { throw new Error("database down"); } });
    await recordEvalScore(note, { getScore: async () => { throw new Error("X down"); }, save: async () => {} });
  });
});
