import { describe, expect, it } from "bun:test";
import { fetchChannelUploads, longFormUploadsPlaylist, parseIsoDuration, resolveChannel } from "./youtubeDataApi";

describe("parseIsoDuration", () => {
  it("handles hours, minutes, seconds and the empty duration of a live stream", () => {
    expect(parseIsoDuration("PT2H14M45S")).toBe(2 * 3600 + 14 * 60 + 45);
    expect(parseIsoDuration("PT21M41S")).toBe(21 * 60 + 41);
    expect(parseIsoDuration("PT59S")).toBe(59);
    expect(parseIsoDuration("P1DT1S")).toBe(86401);
    expect(parseIsoDuration("P0D")).toBe(0);
    expect(parseIsoDuration("")).toBe(0);
  });
});

describe("longFormUploadsPlaylist", () => {
  it("swaps the channel prefix for the long-form uploads prefix", () => {
    expect(longFormUploadsPlaylist("UCzQUP1qoWDoEbmsQxvdjxgQ")).toBe("UULFzQUP1qoWDoEbmsQxvdjxgQ");
  });
});

describe("resolveChannel", () => {
  it("returns the channel's picture along with its id and title", async () => {
    const realFetch = globalThis.fetch;
    const realKey = process.env.YOUTUBE_DATA_V3_API_KEY;
    process.env.YOUTUBE_DATA_V3_API_KEY = "test-key";
    globalThis.fetch = (async () =>
      Response.json({
        items: [{ id: "UCabc", snippet: { title: "Dwarkesh Patel", thumbnails: { default: { url: "small.jpg" }, medium: { url: "medium.jpg" } } } }],
      })) as unknown as typeof fetch;
    try {
      expect(await resolveChannel("https://www.youtube.com/@DwarkeshPatel")).toEqual({ id: "UCabc", title: "Dwarkesh Patel", thumbnailUrl: "medium.jpg" });
    } finally {
      globalThis.fetch = realFetch;
      process.env.YOUTUBE_DATA_V3_API_KEY = realKey;
    }
  });
});

/** Answers every Data API call with the given response and counts the calls. */
async function withApiAnswer<T>(answer: () => Response, run: (calls: string[]) => Promise<T>): Promise<T> {
  const realFetch = globalThis.fetch;
  const realKey = process.env.YOUTUBE_DATA_V3_API_KEY;
  const calls: string[] = [];
  process.env.YOUTUBE_DATA_V3_API_KEY = "test-key";
  globalThis.fetch = (async (url: URL) => {
    calls.push(url.pathname);
    return answer();
  }) as unknown as typeof fetch;
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = realFetch;
    process.env.YOUTUBE_DATA_V3_API_KEY = realKey;
  }
}

const apiError = (status: number, reason: string) =>
  Response.json({ error: { message: `${reason} happened`, errors: [{ reason }] } }, { status });

/* A channel with only Shorts, no videos, or a music "Topic" channel has no
 * long-form playlist. That is an empty listing, not a failure (GOO-895). */
describe("fetchChannelUploads", () => {
  it("lists no uploads, with one call, when the channel has no long-form playlist", async () => {
    await withApiAnswer(
      () => apiError(404, "playlistNotFound"),
      async (calls) => {
        expect(await fetchChannelUploads("UCeW0zyvEq77YiVqoTj6PnWw", 20)).toEqual([]);
        expect(calls).toEqual(["/youtube/v3/playlistItems"]);
      },
    );
  });

  it("still fails on any other error", async () => {
    await withApiAnswer(
      () => apiError(500, "backendError"),
      async () => {
        await expect(fetchChannelUploads("UCeW0zyvEq77YiVqoTj6PnWw", 20)).rejects.toThrow("(backendError)");
      },
    );
  });
});
