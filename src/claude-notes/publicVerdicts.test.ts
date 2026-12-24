import { expect, test } from "bun:test";
import { publicVerdicts } from "./publicVerdicts";

const AT = "2026-12-23T18:00:00Z";
const votes = (noteId: string, helpful: number, notHelpful: number, voter = "reader") => [
  ...Array.from({ length: helpful }, (_, i) => ({ note_id: noteId, voter_id: `${voter}-h${i}`, vote: 1, created_at: AT })),
  ...Array.from({ length: notHelpful }, (_, i) => ({ note_id: noteId, voter_id: `${voter}-n${i}`, vote: -1, created_at: AT })),
];

test("keeps only notes the public settled on, Not helpful first", () => {
  const all = [...votes("liked", 5, 1), ...votes("disliked", 4, 15), ...votes("split", 6, 8), ...votes("thin", 2, 0), ...votes("loved", 9, 0)];
  expect(publicVerdicts(all, new Set()).map((v) => [v.noteId, v.verdict, v.helpful, v.notHelpful])).toEqual([
    ["disliked", "Not helpful", 4, 15],
    ["loved", "Helpful", 9, 0],
    ["liked", "Helpful", 5, 1],
  ]);
});

test("leaves out team votes and Somewhat helpful votes", () => {
  const team = new Set(["jim", "nathan", "ana"]);
  const all = [
    ...["jim", "nathan", "ana"].map((voter_id) => ({ note_id: "ours", voter_id, vote: 1, created_at: AT })),
    ...["a", "b", "c"].map((voter_id) => ({ note_id: "meh", voter_id, vote: 0, created_at: AT })),
  ];
  expect(publicVerdicts(all, team)).toEqual([]);
});

test("leaves out voters who pressed Not helpful on everything in one sitting", () => {
  const minutes = (n: number) => new Date(Date.parse(AT) + n * 60_000).toISOString();
  const sweep = (voter_id: string, gapMinutes: number) => ["a", "b", "c", "d", "e"].map((note_id, i) => ({ note_id, voter_id, vote: -1, created_at: minutes(i * gapMinutes) }));
  // Three visitors sweep five notes in minutes; "choosy" presses Not helpful on the same five over a month; "mixed" also liked one.
  const all = [...sweep("x", 1), ...sweep("y", 2), ...sweep("z", 3), ...sweep("choosy", 60 * 24 * 6), ...sweep("mixed", 1), { note_id: "f", voter_id: "mixed", vote: 1, created_at: AT }];
  expect(publicVerdicts(all, new Set())).toEqual([]);
  // Without the three, two real readers remain on each note: under the bar. A third real reader makes the lesson.
  const withThird = [...all, ...sweep("choosy2", 60 * 24 * 6)];
  expect(publicVerdicts(withThird, new Set()).map((v) => [v.noteId, v.notHelpful])).toEqual(["a", "b", "c", "d", "e"].map((id) => [id, 3]));
});
