import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { systemFile, tweetJob } from "./tweet";

describe("the tweet job on a host without the image screen", () => {
  const login = process.env.ARACHNID_SHIELD_USERNAME;
  afterEach(() => {
    if (login === undefined) delete process.env.ARACHNID_SHIELD_USERNAME;
    else process.env.ARACHNID_SHIELD_USERNAME = login;
  });

  // X's contest feeds are not filtered for adult or graphic media. Without
  // the Arachnid Shield login the job must take nothing, not even read the
  // waiting tweets: this test has no database, so a job that still looked for
  // work would throw here.
  test("takes no tweet", async () => {
    delete process.env.ARACHNID_SHIELD_USERNAME;
    expect(await tweetJob.waiting(6)).toEqual([]);
  });
});

describe("the files appended to the system prompt", () => {
  test("one file goes as it is, two are joined in the run folder, none adds nothing", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tweet-system-"));
    const [a, b] = [path.join(dir, "a.md"), path.join(dir, "b.md")];
    writeFileSync(a, "# A\n");
    writeFileSync(b, "# B\n");
    expect(systemFile([], dir)).toEqual({});
    expect(systemFile([a], dir)).toEqual({ appendSystemPromptFile: a });
    const joined = systemFile([a, b], dir).appendSystemPromptFile!;
    expect(readFileSync(joined, "utf8")).toBe("# A\n\n# B\n");
  });
});
