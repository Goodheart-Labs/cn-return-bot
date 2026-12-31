import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { BACK_CATALOGUE_FILE, backCatalogueOn } from "./queue";
import { RUNS_DIR } from "./runner/session";

test("the back catalogue is off until its file exists in the runs folder", () => {
  expect(BACK_CATALOGUE_FILE).toBe(path.join(RUNS_DIR, "back-catalogue"));
  const dir = mkdtempSync(path.join(tmpdir(), "cn-queue-"));
  const file = path.join(dir, "back-catalogue");
  try {
    expect(backCatalogueOn(file)).toBe(false);
    writeFileSync(file, "");
    expect(backCatalogueOn(file)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
