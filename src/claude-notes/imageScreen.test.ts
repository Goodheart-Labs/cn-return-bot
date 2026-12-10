import { describe, expect, test } from "bun:test";
import { imageLinksIn, screenImageForClaude, screenImages } from "./imageScreen";

describe("imageLinksIn", () => {
  test("finds the image links of a tweet's input", () => {
    const input = "Some tweet\n\n## Images on the post\n\nhttps://pbs.twimg.com/media/GabcDEF?format=jpg&name=large\nhttps://pbs.twimg.com/media/Gxyz.png";
    expect(imageLinksIn(input)).toEqual(["https://pbs.twimg.com/media/GabcDEF?format=jpg&name=large", "https://pbs.twimg.com/media/Gxyz.png"]);
  });

  test("finds images in a post's markdown and ignores ordinary links", () => {
    const post = "See [the paper](https://arxiv.org/abs/2401.1) and ![chart](https://substackcdn.com/image/fetch/w_1456,c_limit/https%3A%2F%2Fx.png) or https://example.com/a/photo.JPEG?v=2 here.";
    expect(imageLinksIn(post)).toEqual(["https://substackcdn.com/image/fetch/w_1456,c_limit/https%3A%2F%2Fx.png", "https://example.com/a/photo.JPEG?v=2"]);
  });

  test("lists each image once", () => {
    expect(imageLinksIn("https://a.org/x.gif https://a.org/x.gif")).toEqual(["https://a.org/x.gif"]);
  });
});

describe("screenImages", () => {
  const realFetch = globalThis.fetch;
  /** One image link; the image host answers with a PNG, and Arachnid with what the test says. */
  function fakeNetwork(answers: { arachnid: unknown; arachnidStatus?: number }) {
    process.env.ARACHNID_SHIELD_USERNAME = "user";
    process.env.ARACHNID_SHIELD_PASSWORD = "password";
    const calls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://shield.projectarachnid.com")) return Response.json(answers.arachnid, { status: answers.arachnidStatus ?? 200 });
      return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
    }) as typeof fetch;
    return calls;
  }
  const text = "A post with https://example.com/photo.png in it";
  const noMatch = { classification: "no-known-match", match_type: null };

  test("a known image on Arachnid's list stops the job", async () => {
    fakeNetwork({ arachnid: { classification: "csam", match_type: "near" } });
    expect(await screenImages(text)).toEqual({ kind: "flagged", reason: "Arachnid Shield: csam (near match)" });
    globalThis.fetch = realFetch;
  });

  test("an image Arachnid does not know is clear", async () => {
    fakeNetwork({ arachnid: noMatch });
    expect(await screenImages(text)).toEqual({ kind: "clear", screened: 1, passedOver: 0 });
    globalThis.fetch = realFetch;
  });

  test("a host without the Arachnid login screens nothing and calls no service", async () => {
    const calls = fakeNetwork({ arachnid: noMatch });
    delete process.env.ARACHNID_SHIELD_USERNAME;
    expect(await screenImages(text)).toEqual({ kind: "off" });
    expect(calls).toEqual([]);
    globalThis.fetch = realFetch;
  });

  test("a failing Arachnid stops the job instead of letting it through", async () => {
    fakeNetwork({ arachnid: { detail: "down" }, arachnidStatus: 503 });
    await expect(screenImages(text)).rejects.toThrow("Arachnid Shield answered 503");
    globalThis.fetch = realFetch;
  });
});

describe("screenImageForClaude", () => {
  const realFetch = globalThis.fetch;
  const image = { type: "image/png", bytes: Buffer.from([137, 80, 78, 71]) };
  /** Arachnid finds nothing unless told otherwise, and OpenAI answers as the test says. */
  function fakeServices(openai: { body: unknown; status?: number }, arachnid = "no-known-match") {
    process.env.ARACHNID_SHIELD_USERNAME = "user";
    process.env.ARACHNID_SHIELD_PASSWORD = "password";
    process.env.OPENAI_API_KEY = "key";
    globalThis.fetch = (async (input: string | URL | Request) =>
      String(input).startsWith("https://shield.projectarachnid.com")
        ? Response.json({ classification: arachnid, match_type: "exact" })
        : Response.json(openai.body, { status: openai.status ?? 200 })) as typeof fetch;
  }
  const scored = (sexual: number) => ({ body: { results: [{ category_scores: { sexual } }] } });

  test("an image both screens pass may be seen", async () => {
    fakeServices(scored(0.05));
    expect(await screenImageForClaude(image)).toBeNull();
    globalThis.fetch = realFetch;
  });

  test("a sexual score of 0.2 or more refuses it", async () => {
    fakeServices(scored(0.2));
    expect(await screenImageForClaude(image)).toBe("OpenAI's moderation: sexual score 0.20");
    globalThis.fetch = realFetch;
  });

  test("Arachnid's match refuses it before OpenAI is asked", async () => {
    fakeServices(scored(0), "csam");
    expect(await screenImageForClaude(image)).toBe("Arachnid Shield: csam (exact match)");
    globalThis.fetch = realFetch;
  });

  test("an image OpenAI cannot read is refused, and an OpenAI error throws", async () => {
    fakeServices({ body: { error: { code: "invalid_image_format" } }, status: 400 });
    expect(await screenImageForClaude(image)).toBe("OpenAI's moderation cannot read this image's format");
    fakeServices({ body: { error: { message: "Your API key has expired." } }, status: 401 });
    await expect(screenImageForClaude(image)).rejects.toThrow("OpenAI's moderation answered 401");
    globalThis.fetch = realFetch;
  });
});
