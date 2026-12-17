import { describe, expect, test } from "bun:test";
import { usageHold } from "./planUsage";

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
