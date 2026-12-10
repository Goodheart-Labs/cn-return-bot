import { describe, expect, test } from "bun:test";
import { isUncertainSubmissionError, parseSubmissionAdmission, parseSubmissionCapacity } from "./submissionReserve";

const capacity = { cap: 10, used24h: 6, inFlight: 1, remaining: 3, reserve: 0,
  canSubmit: true, probe: false, signalQueued: 0, nextAttemptAt: null };

describe("submission admission RPC responses", () => {
  test("keeps unavailable capacity distinct from zero", () => {
    expect(parseSubmissionCapacity({ ...capacity, cap: null, remaining: null }).remaining).toBeNull();
    expect(parseSubmissionCapacity({ ...capacity, cap: 0, remaining: 0 }).remaining).toBe(0);
  });

  test.each([null, {}, { ...capacity, remaining: null }, { ...capacity, inFlight: -1 }, { ...capacity, used24h: "6" }, { ...capacity, reserve: 3 }, { ...capacity, canSubmit: undefined }, { ...capacity, nextAttemptAt: "invalid" }])(
    "rejects invalid capacity so it cannot bypass admission: %j", (value) => {
      expect(() => parseSubmissionCapacity(value)).toThrow();
    },
  );

  test("validates admission and its claim ID before any X request", () => {
    expect(parseSubmissionAdmission({ status: "claimed", claimId: "claim", capacity }).status).toBe("claimed");
    expect(() => parseSubmissionAdmission({ status: "claimed", capacity })).toThrow();
    expect(() => parseSubmissionAdmission({ status: "capacity_reserved", reason: "unknown", capacity })).toThrow();
    expect(() => parseSubmissionAdmission({ status: "claimed", claimId: "claim", capacity: null })).toThrow();
  });
});

describe("uncertain X submissions", () => {
  test.each([undefined, 200, 302, 408, 500, 502, 503])("retains the claim after status %s", (status) => {
    expect(isUncertainSubmissionError({ response: { status } })).toBe(true);
  });

  test.each([400, 401, 403, 404, 409, 422, 429])("releases a definitively rejected status %s", (status) => {
    expect(isUncertainSubmissionError({ response: { status } })).toBe(false);
  });
});
