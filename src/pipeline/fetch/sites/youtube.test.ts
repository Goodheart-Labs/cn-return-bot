import { describe, expect, test } from "bun:test";
import { captionsMayStillCome } from "./youtube";

const hoursAgo = (hours: number): string => new Date(Date.now() - hours * 3600_000).toISOString();
// yt-dlp's complaint as the run log held it on 2026-11-29.
const BLOCKED =
  "YouTube listed no caption tracks. yt-dlp said: WARNING: [youtube] Video unavailable. The uploader has not made this video available in your country | WARNING: No video formats found!";

describe("captionsMayStillCome", () => {
  test("a young video with no caption tracks is tried again", () => {
    expect(captionsMayStillCome(hoursAgo(1), "YouTube listed no caption tracks")).toBe(true);
  });

  test("a video older than a day is not", () => {
    expect(captionsMayStillCome(hoursAgo(25), "YouTube listed no caption tracks")).toBe(false);
  });

  test("a young video blocked in our country is not: waiting does not unblock it", () => {
    expect(captionsMayStillCome(hoursAgo(1), BLOCKED)).toBe(false);
  });
});
