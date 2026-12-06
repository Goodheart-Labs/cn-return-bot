import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";

describe("draft in a dry run", () => {
  test("keeps the draft in CN_DRY_RUN_DIR and never reaches the database", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cn-dry-"));
    const draft = { itemId: "item-1", passage: "GDP fell 3%", outcome: "note", note: "It fell 2%." };
    writeFileSync(path.join(dir, "draft.json"), JSON.stringify(draft));
    // No database keys in the environment: a draft that tried to save would fail.
    const run = Bun.spawnSync([process.execPath, path.join(import.meta.dir, "cli.ts"), "draft", path.join(dir, "draft.json")], {
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", CN_DRY_RUN_DIR: dir },
      cwd: dir,
    });
    expect(run.stdout.toString()).toContain("Dry run");
    expect(run.exitCode).toBe(0);
    expect(JSON.parse(readFileSync(path.join(dir, "drafts.jsonl"), "utf8"))).toEqual(draft);
  }, 30_000); // the CLI's imports take several seconds to load
});
