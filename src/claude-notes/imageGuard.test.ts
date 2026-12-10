import { expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { guardedSettingsFile, hookAnswer } from "./imageGuard";

const dir = mkdtempSync(path.join(tmpdir(), "image-guard-"));
const read = (file_path: string, tool_name = "Read") => JSON.stringify({ tool_name, cwd: dir, tool_input: { file_path } });
const write = (name: string, head: string) => writeFileSync(path.join(dir, name), Buffer.from(head, "latin1"));
const clear = async () => null;
const flagged = async () => "Arachnid Shield: csam (exact match)";
const broken = async () => {
  throw new Error("Arachnid Shield answered 503");
};

test("lets an image through only when the screen finds nothing", async () => {
  write("notes.txt", "\x89PNG\r\n\x1a\n rest");
  expect(await hookAnswer(read("notes.txt"), clear)).toBe("");
  expect(await hookAnswer(read("notes.txt"), flagged)).toContain('"deny"');
  expect(await hookAnswer(read("notes.txt"), broken)).toContain('"deny"');
});

test("hands the screen the image's bytes and type", async () => {
  write("photo.webp", "RIFF\x10\0\0\0WEBPVP8 ");
  let seen = "";
  await hookAnswer(read("photo.webp"), async (image) => ((seen = `${image.type} ${image.bytes.length}`), null));
  expect(seen).toBe("image/webp 16");
});

test("refuses a PDF, and a file with an image's name in an unknown format", async () => {
  write("source.pdf", "%PDF-1.7");
  expect(await hookAnswer(read("source.pdf"), clear)).toContain("pdftotext");
  expect(await hookAnswer(read("/nowhere/source.PDF"), clear)).toContain('"deny"');
  write("odd.png", "not an image at all");
  expect(await hookAnswer(read("odd.png"), clear)).toContain('"deny"');
});

test("lets text, folders and other tools through without screening", async () => {
  write("post.md", "BMW sold more cars. Plain text.");
  write("c", "RIFF\x10\0\0\0WAVEfmt ");
  expect(await hookAnswer(read("post.md"), flagged)).toBe("");
  expect(await hookAnswer(read("c"), flagged)).toBe("");
  expect(await hookAnswer(read("."), flagged)).toBe("");
  expect(await hookAnswer(read("shot.png", "Bash"), flagged)).toBe("");
});

test("the settings file keeps the box's own hooks, and its hook refuses an image it cannot screen", () => {
  const own = path.join(dir, "own.json");
  writeFileSync(own, JSON.stringify({ env: { A: "1" }, disableAllHooks: true, hooks: { PreToolUse: [{ matcher: "Bash", hooks: [] }], Stop: [] } }));
  const settings = JSON.parse(readFileSync(guardedSettingsFile(dir, own, path.join(dir, "no-env-file")), "utf8"));
  expect(settings.env).toEqual({ A: "1" });
  expect(settings.disableAllHooks).toBe(false);
  expect(settings.hooks.Stop).toEqual([]);
  expect(settings.hooks.PreToolUse.map((h: { matcher: string }) => h.matcher)).toEqual(["Bash", "Read"]);

  // Without the Arachnid login the screen throws, so the image is refused.
  const { command } = settings.hooks.PreToolUse[1].hooks[0];
  const run = (input: string) => spawnSync("sh", ["-c", command], { input, encoding: "utf8", env: { PATH: process.env.PATH } });
  write("shot.png", "\x89PNG\r\n\x1a\n rest");
  expect(run(read("shot.png")).stdout).toContain('"deny"');
  expect(run(read("post.md"))).toMatchObject({ status: 0, stdout: "" });
  expect(run("not json").status).toBe(2);
});

test("a box with no settings file still gets the hook", () => {
  const settings = JSON.parse(readFileSync(guardedSettingsFile(dir, path.join(dir, "missing.json"), "/nowhere"), "utf8"));
  expect(settings.hooks.PreToolUse).toHaveLength(1);
});

test("a settings file that cannot be parsed stops the run", () => {
  const unreadable = path.join(dir, "broken.json");
  writeFileSync(unreadable, "{");
  expect(() => guardedSettingsFile(dir, unreadable, "/nowhere")).toThrow();
});
