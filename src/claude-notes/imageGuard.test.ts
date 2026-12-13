import { expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { guardedSettingsFile, hookAnswer } from "./imageGuard";

const dir = mkdtempSync(path.join(tmpdir(), "image-guard-"));
const read = (file_path: string, tool_name = "Read") => JSON.stringify({ tool_name, cwd: dir, tool_input: { file_path } });
const write = (name: string, head: string) => writeFileSync(path.join(dir, name), Buffer.from(head, "latin1"));
/** Runs `fn` with CN_CLAUDE_IMAGES set to `policy`, or unset, and restores it after. */
function withPolicy(policy: string | undefined, fn: () => void) {
  const before = process.env.CN_CLAUDE_IMAGES;
  if (policy === undefined) delete process.env.CN_CLAUDE_IMAGES;
  else process.env.CN_CLAUDE_IMAGES = policy;
  try {
    fn();
  } finally {
    if (before === undefined) delete process.env.CN_CLAUDE_IMAGES;
    else process.env.CN_CLAUDE_IMAGES = before;
  }
}
const clear = async () => null;
const flagged = async () => "Arachnid Shield: csam (exact match)";
const broken = async () => {
  throw new Error("Arachnid Shield answered 503");
};

test("lets an image through only when the screen finds nothing", async () => {
  write("notes.txt", "\x89PNG\r\n\x1a\n rest");
  expect(await hookAnswer(read("notes.txt"), "screened", clear)).toBe("");
  expect(await hookAnswer(read("notes.txt"), "screened", flagged)).toContain('"deny"');
  expect(await hookAnswer(read("notes.txt"), "screened", broken)).toContain('"deny"');
});

test("hands the screen the image's bytes and type", async () => {
  write("photo.webp", "RIFF\x10\0\0\0WEBPVP8 ");
  let seen = "";
  await hookAnswer(read("photo.webp"), "screened", async (image) => ((seen = `${image.type} ${image.bytes.length}`), null));
  expect(seen).toBe("image/webp 16");
});

test("refuses a PDF, and a file with an image's name in an unknown format", async () => {
  write("source.pdf", "%PDF-1.7");
  expect(await hookAnswer(read("source.pdf"), "screened", clear)).toContain("pdftotext");
  expect(await hookAnswer(read("/nowhere/source.PDF"), "screened", clear)).toContain('"deny"');
  write("odd.png", "not an image at all");
  expect(await hookAnswer(read("odd.png"), "screened", clear)).toContain('"deny"');
});

test("lets text, folders and other tools through without screening", async () => {
  write("post.md", "BMW sold more cars. Plain text.");
  write("c", "RIFF\x10\0\0\0WAVEfmt ");
  expect(await hookAnswer(read("post.md"), "screened", flagged)).toBe("");
  expect(await hookAnswer(read("c"), "screened", flagged)).toBe("");
  expect(await hookAnswer(read("."), "screened", flagged)).toBe("");
  expect(await hookAnswer(read("shot.png", "Bash"), "screened", flagged)).toBe("");
});

test("under the policy never, every image and PDF is refused without screening, and text goes through", async () => {
  const neverScreen = async () => {
    throw new Error("the policy never must not screen");
  };
  write("clean.png", "\x89PNG\r\n\x1a\n rest");
  write("hidden", "\xff\xd8\xff\xe0 a jpeg");
  write("paper.pdf", "%PDF-1.7");
  write("notes.md", "Plain text.");
  for (const file of ["clean.png", "hidden", "paper.pdf", "/nowhere/shot.JPG"]) expect(await hookAnswer(read(file), "never", neverScreen)).toContain("never opens an image");
  expect(await hookAnswer(read("notes.md"), "never", neverScreen)).toBe("");
  expect(await hookAnswer(read("clean.png", "Bash"), "never", neverScreen)).toBe("");
});

test("the settings file's hook follows CN_CLAUDE_IMAGES, and refuses every image when it is unset", () => {
  withPolicy(undefined, () => {
    const settings = JSON.parse(readFileSync(guardedSettingsFile(dir, path.join(dir, "missing.json"), "/nowhere"), "utf8"));
    const { command } = settings.hooks.PreToolUse[0].hooks[0];
    expect(command).toContain('"never"');
    write("ok.png", "\x89PNG\r\n\x1a\n rest");
    expect(spawnSync("sh", ["-c", command], { input: read("ok.png"), encoding: "utf8", env: { PATH: process.env.PATH } }).stdout).toContain("never opens an image");
  });
  withPolicy("always", () => expect(() => guardedSettingsFile(dir, path.join(dir, "missing.json"), "/nowhere")).toThrow("CN_CLAUDE_IMAGES"));
});

test("the settings file keeps the box's own hooks, and its hook refuses an image it cannot screen", () => withPolicy("screened", () => {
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
}));

test("a box with no settings file still gets the hook", () => {
  const settings = JSON.parse(readFileSync(guardedSettingsFile(dir, path.join(dir, "missing.json"), "/nowhere"), "utf8"));
  expect(settings.hooks.PreToolUse).toHaveLength(1);
});

test("a settings file that cannot be parsed stops the run", () => {
  const unreadable = path.join(dir, "broken.json");
  writeFileSync(unreadable, "{");
  expect(() => guardedSettingsFile(dir, unreadable, "/nowhere")).toThrow();
});
