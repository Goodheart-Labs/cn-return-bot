import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { requireRunSettings } from "./session";

test("the runner refuses to start when the run settings file is missing", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cn-run-settings-"));
  expect(() => requireRunSettings(path.join(dir, "run-settings.json"))).toThrow("is missing");
  writeFileSync(path.join(dir, "run-settings.json"), "{}");
  expect(() => requireRunSettings(path.join(dir, "run-settings.json"))).not.toThrow();
});
