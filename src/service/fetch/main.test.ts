import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PageReadError, readPageForMinisite } from "../../everything/minisites/readPage";
import { fetchApi } from "../../pipeline/fetch/fetchApi";
import { fetchPageWithLadder } from "../../pipeline/fetch/fetchLadder";
import { readPage, readPageForModel } from "../../pipeline/fetch/readPage";
import { callFetchService } from "../client";
import { FETCH_API_PATH, FETCH_IMAGE_PATH, type ApiAnswer, FETCH_SERVICE_SOCKET_VARIABLE, type FetchedImage } from "../contract";
import { startFetchService } from "./main";

// The ladder classifies anything shorter than a few hundred characters as too
// thin, so the test article is long enough to count as a real page.
const ARTICLE_TEXT = "The fetcher returned this article. ".repeat(20);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// In GitHub Actions the page reader would ask the services machine. These
// tests read in this process and through the test's own fetcher, so they run
// the same everywhere.
const ciVariable = process.env.GITHUB_ACTIONS;
beforeEach(() => delete process.env.GITHUB_ACTIONS);
afterEach(() => {
  if (ciVariable !== undefined) process.env.GITHUB_ACTIONS = ciVariable;
});

describe("the fetcher", () => {
  const dir = mkdtempSync(join(tmpdir(), "cn-fetch-test-"));
  const socket = join(dir, "fetch.sock");
  let fetcher: ReturnType<typeof startFetchService>;
  let site: ReturnType<typeof Bun.serve>;

  beforeAll(() => {
    fetcher = startFetchService(socket);
    site = Bun.serve({
      port: 0,
      fetch: (request) => {
        const { pathname } = new URL(request.url);
        if (pathname === "/image.png") return new Response(PNG_BYTES, { headers: { "content-type": "image/png" } });
        if (pathname === "/post.json") return Response.json({ title: "A post" });
        return new Response(`<html><body><article><h1>Test</h1><p>${ARTICLE_TEXT}</p></article></body></html>`, {
          headers: { "content-type": "text/html" },
        });
      },
    });
  });

  afterAll(() => {
    fetcher.stop(true);
    site.stop(true);
    rmSync(dir, { recursive: true, force: true });
  });

  test("the page reader goes through the fetcher when the socket is set", async () => {
    process.env[FETCH_SERVICE_SOCKET_VARIABLE] = socket;
    try {
      const result = await readPageForModel(`http://127.0.0.1:${site.port}/article`);
      expect(result.ok).toBe(true);
      expect(result.content).toContain("The fetcher returned this article.");
    } finally {
      delete process.env[FETCH_SERVICE_SOCKET_VARIABLE];
    }
  });

  test("a minisite page is read inside the fetcher when the socket is set", async () => {
    process.env[FETCH_SERVICE_SOCKET_VARIABLE] = socket;
    try {
      const page = await readPageForMinisite(`http://127.0.0.1:${site.port}/article`);
      expect(page.content).toContain("The fetcher returned this article.");
      expect(page.plain_text).toContain("The fetcher returned this article.");
      // The fetcher's plain sentence reaches the caller as a PageReadError.
      const refused = readPageForMinisite("ftp://example.org/file");
      expect(refused).rejects.toBeInstanceOf(PageReadError);
      expect(refused).rejects.toThrow("This is not the address of a web page.");
    } finally {
      delete process.env[FETCH_SERVICE_SOCKET_VARIABLE];
    }
  });

  test("answers an image with its media type and base64 bytes", async () => {
    const image = await callFetchService<FetchedImage>(socket, FETCH_IMAGE_PATH, { url: `http://127.0.0.1:${site.port}/image.png` });
    expect(image.mimeType).toBe("image/png");
    expect(Buffer.from(image.data, "base64")).toEqual(Buffer.from(PNG_BYTES));
  });

  test("a failed image download comes back as an error the caller sees", async () => {
    await expect(callFetchService(socket, FETCH_IMAGE_PATH, { url: "file:///etc/hostname" })).rejects.toThrow(/not an http or https address/);
  });

  test("shares overlapping API requests through the real socket without mixing ETags", async () => {
    let release!: () => void;
    let sawThree!: () => void;
    const gate = new Promise<void>((done) => { release = done; });
    const three = new Promise<void>((done) => { sawThree = done; });
    const validators: (string | null)[] = [];
    const origin = Bun.serve({ port: 0, fetch: async (request) => {
      const validator = request.headers.get("If-None-Match");
      validators.push(validator);
      if (validators.length === 3) sawThree();
      await gate;
      return validator === '"v1"' ? new Response(null, { status: 304 }) : new Response("fresh body", { headers: { etag: '"v1"' } });
    } });
    try {
      const url = `http://127.0.0.1:${origin.port}/conditional.json`;
      const read = (etag?: string) => callFetchService<ApiAnswer>(socket, FETCH_API_PATH, { url, etag });
      const pending = Promise.all([read('"v1"'), read('"v1"'), read('"v2"'), read()]);
      await Promise.race([three, Bun.sleep(2000).then(() => { throw new Error("Conditional requests did not reach the upstream"); })]);
      await Bun.sleep(25);
      release();
      const results = await pending;
      expect(results[0]).toEqual({ type: "not_modified" });
      expect(results[1]).toEqual({ type: "not_modified" });
      expect(results[2]).toEqual({ type: "answer", body: "fresh body", etag: '"v1"' });
      expect(results[3]).toEqual({ type: "answer", body: "fresh body", etag: '"v1"' });
      expect(validators).toHaveLength(3);
      expect(validators.filter((value) => value === '"v1"')).toHaveLength(1);
      expect(await read('"v1"')).toEqual({ type: "not_modified" });
      expect(validators).toHaveLength(4);
    } finally { release(); origin.stop(true); }
  });
  test("an unknown path is refused", async () => {
    await expect(callFetchService(socket, "/read-file", { path: "/etc/hostname" })).rejects.toThrow(/No such route/);
  });
});

describe("an address that is not http or https", () => {
  test("is refused by the page reader, the ladder and the API request", async () => {
    expect(await readPage("file:///etc/hostname")).toEqual({ type: "unreadable", reason: "only http and https addresses are read" });
    expect(await fetchPageWithLadder("file:///etc/hostname")).toEqual({ ok: false, diagnostic: "only http and https addresses are fetched" });
    expect(await fetchApi("file:///etc/hostname")).toEqual({ type: "failed", reason: "only http and https addresses are fetched" });
  });
});
