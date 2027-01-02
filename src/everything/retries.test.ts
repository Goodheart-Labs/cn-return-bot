import { describe, expect, test } from "bun:test";
import { attemptLabel, dueRetries, failingSources } from "./retries";

describe("attemptLabel", () => {
  test("counts the listed attempts out of four", () => {
    expect(attemptLabel({ retries: 0 })).toBe("2/4");
    expect(attemptLabel({ retries: 2 })).toBe("4/4");
  });

  test("an attempt beyond the listed ones says the source was down", () => {
    expect(attemptLabel({ retries: 3 })).toBe("5, its source was down");
  });
});

describe("failingSources", () => {
  const o = (source: string, outcome: "failed" | "read" | "skipped") => ({ source, outcome });

  test("a source with two failures and nothing read is failing", () => {
    expect([...failingSources([o("youtube", "failed"), o("youtube", "failed"), o("youtube", "skipped"), o("substack", "read")])]).toEqual(["youtube"]);
  });

  test("one failure, or any post read, keeps the source going", () => {
    expect(failingSources([o("youtube", "failed"), o("substack", "failed"), o("substack", "failed"), o("substack", "read")]).size).toBe(0);
  });
});

describe("dueRetries", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  const botCheck = "YouTube could not be reached for https://www.youtube.com/watch?v=x: Sign in to confirm you’re not a bot";
  const post = (retries: number, restedMinutes: number, error: string | null = "no captions yet", ageDays = 0.5) => ({
    retries,
    error,
    processed_at: new Date(now - restedMinutes * 60_000).toISOString(),
    created_at: new Date(now - ageDays * 24 * 3600_000).toISOString(),
  });
  const due = (...args: Parameters<typeof post>) => dueRetries([post(...args)], now).length === 1;

  test("a post whose source could not be reached is read again after 10 minutes, then 30, then 9 hours", () => {
    expect(due(0, 9, botCheck)).toBe(false);
    expect(due(0, 11, botCheck)).toBe(true);
    expect(due(1, 29, botCheck)).toBe(false);
    expect(due(1, 31, botCheck)).toBe(true);
    expect([due(2, 539, botCheck), due(2, 541, botCheck)]).toEqual([false, true]);
  });

  test("the last listed attempt, which closes a video still without captions, waits until the post is 11 hours old", () => {
    expect([due(2, 541, botCheck, 10.9 / 24), due(2, 541, botCheck, 11.1 / 24)]).toEqual([false, true]);
    expect([due(2, 541, "no captions yet", 10.9 / 24), due(2, 541, "no captions yet", 11.1 / 24)]).toEqual([false, true]);
    expect(due(1, 31, botCheck, 0.01)).toBe(true);
  });

  test("any other failure waits 1, 2 and 9 hours, then stops", () => {
    expect([due(0, 11), due(0, 59), due(0, 61)]).toEqual([false, false, true]);
    expect([due(1, 119), due(1, 121)]).toEqual([false, true]);
    expect([due(2, 539), due(2, 541)]).toEqual([false, true]);
    expect(due(3, 100_000)).toBe(false);
    expect(due(0, 61, null)).toBe(true);
  });

  test("beyond its listed attempts only an unreached source is tried, every 9 hours for 7 days", () => {
    expect(due(3, 539, botCheck)).toBe(false);
    expect(due(3, 541, botCheck)).toBe(true);
    expect(due(9, 541, botCheck, 6.9)).toBe(true);
    expect(due(9, 541, botCheck, 7.1)).toBe(false);
  });

  test("posts still on their listed attempts come before ones tried beyond them", () => {
    const order = dueRetries([post(5, 541, botCheck), post(1, 121), post(0, 5), post(0, 11, botCheck)], now);
    expect(order.map((p) => p.retries)).toEqual([0, 1, 5]);
  });

  test("a post never processed is not due", () => {
    expect(dueRetries([{ ...post(0, 600), processed_at: null }], now)).toEqual([]);
  });
});
