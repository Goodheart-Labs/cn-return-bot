import { describe, expect, test } from "bun:test";
import { DRAFTS_PER_SLOT, inLimitCooldown, LIMIT_COOLDOWN_MS, limitAfterSuccess, roomForChecks } from "./room";

const now = new Date("2026-11-23T12:00:00Z");

describe("roomForChecks", () => {
  test("writes only as many test notes as were allowed", () => {
    expect(roomForChecks({ kind: "testing", testNotesSubmitted: 0, testNoteAllowance: 0 }, 0, 0)).toBe(0);
    expect(roomForChecks({ kind: "testing", testNotesSubmitted: 0, testNoteAllowance: 5 }, 0, 0)).toBe(5);
    expect(roomForChecks({ kind: "testing", testNotesSubmitted: 3, testNoteAllowance: 5 }, 1, 0)).toBe(1);
    expect(roomForChecks({ kind: "testing", testNotesSubmitted: 5, testNoteAllowance: 5 }, 0, 0)).toBe(0);
  });

  test("leaves room for DRAFTS_PER_SLOT notes a slot, minus the day's notes and the open ones", () => {
    const state = { kind: "admitted" as const, writingLimit: 5, submittedLast24h: 5, limitHitAt: null };
    expect(roomForChecks(state, 0, 0)).toBe(DRAFTS_PER_SLOT * 5);
    expect(roomForChecks(state, 2, 6)).toBe(DRAFTS_PER_SLOT * 5 - 8);
    expect(roomForChecks(state, 10, DRAFTS_PER_SLOT * 5)).toBe(0);
  });

  test("still checks posts right after X refused a note for the daily limit, so the next slot has a choice", () => {
    const limitHitAt = new Date(now.getTime() - LIMIT_COOLDOWN_MS + 60_000);
    const state = { kind: "admitted" as const, writingLimit: 5, submittedLast24h: 5, limitHitAt };
    expect(inLimitCooldown(state, now)).toBe(true);
    expect(roomForChecks(state, 0, 5)).toBe(DRAFTS_PER_SLOT * 5 - 5);
  });
});

test("an accepted note at the limit raises it by one, so the next post tests a larger limit", () => {
  expect(limitAfterSuccess(10, 10)).toBe(11);
  expect(limitAfterSuccess(10, 4)).toBe(10);
});
