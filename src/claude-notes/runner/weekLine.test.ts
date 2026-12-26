import { describe, expect, test } from "bun:test";
import { readingAfterFailedRead, usageHold, weekLineOn, weekLinePercent } from "./weekLine";

const RESET = "2026-12-21T17:00:00.000Z";
const limitAt = (now: string) => weekLinePercent(RESET, new Date(now));

describe("weekLinePercent", () => {
  test("is 80% of the straight line until the last day", () => {
    expect(limitAt("2026-12-14T17:00:00Z")).toBe(0);
    expect(limitAt("2026-12-18T05:00:00Z")).toBeCloseTo(40, 6);
    expect(limitAt("2026-12-20T16:59:00Z")).toBeCloseTo(68.56, 2);
  });
  test("is 95% of the line from 24 hours before the reset", () => {
    expect(limitAt("2026-12-20T17:00:00Z")).toBeCloseTo(81.43, 2);
    expect(limitAt("2026-12-21T17:00:00Z")).toBeCloseTo(95, 6);
  });
  test("holds hq-nathan's 78% of 2026-12-17 until its last day", () => {
    expect(78 < limitAt("2026-12-17T13:40:00Z")).toBe(false);
    expect(78 < limitAt("2026-12-20T16:59:00Z")).toBe(false);
    expect(78 < limitAt("2026-12-20T17:00:00Z")).toBe(true);
  });
  test("lets nothing start on a reading from before the reset", () => {
    expect(limitAt("2026-12-21T17:04:00Z")).toBe(0);
  });
  test("lets nothing start when the reset time cannot be read", () => {
    expect(0 < weekLinePercent("soon", new Date())).toBe(false);
  });
});

test("the line is off unless it is set to 1, and a typo is refused", () => {
  for (const off of [undefined, "", "0"]) expect(weekLineOn(off)).toBe(false);
  expect(weekLineOn("1")).toBe(true);
  for (const bad of ["true", "80", " 1"]) expect(() => weekLineOn(bad)).toThrow();
});

describe("usageHold", () => {
  const reading = { at: "2026-12-17T13:40:00Z", weekly: 78, weeklyResetsAt: "2026-12-21T17:00:00.000Z" };
  const now = new Date("2026-12-17T13:40:00Z");
  test("ignores the week line unless it is on", () => {
    expect(usageHold(reading, now, 95, false)).toBeNull();
    expect(usageHold(reading, now, 95, true)).toBe("the plan is at 78%, not under the week line's 32.7%");
  });
  test("keeps the fixed stop when the line would allow more", () => {
    const lastHour = new Date("2026-12-21T16:00:00Z");
    expect(usageHold(reading, lastHour, 95, true)).toBeNull();
    expect(usageHold(reading, lastHour, 70, true)).toBe("the plan is at 78%");
  });
  test("holds without a usable reading", () => {
    expect(usageHold(null, now, 95, false)).toBe("the usage is unknown");
    for (const weekly of [NaN, undefined as unknown as number]) expect(usageHold({ ...reading, weekly }, now, 95, false)).not.toBeNull();
    expect(usageHold(reading, now, NaN, false)).not.toBeNull();
  });
  test("with no reset time, only an unused week lets Claudes start", () => {
    const weeklyResetsAt = null as unknown as string;
    expect(usageHold({ ...reading, weeklyResetsAt }, now, 95, true)).toBe("the plan's reset time is unknown");
    expect(usageHold({ ...reading, weekly: 0, weeklyResetsAt }, now, 95, true)).toBeNull();
  });
});

test("a failed usage read keeps the last reading for 30 minutes, and not at all once the login is refused", () => {
  const last = { weekly: 40, weeklyResetsAt: RESET } as Parameters<typeof usageHold>[0];
  const half = 30 * 60_000;
  expect(readingAfterFailedRead(last, false, half, half)).toBe(last);
  expect(readingAfterFailedRead(last, false, half + 1, half)).toBeNull();
  expect(readingAfterFailedRead(last, true, 0, half)).toBeNull();
  expect(usageHold(readingAfterFailedRead(last, true, 0, half), new Date("2026-12-18T05:00:00Z"), 95, false)).toBe("the usage is unknown");
});
