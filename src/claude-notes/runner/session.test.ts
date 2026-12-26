import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { claudeScript, type ClaudeCommand } from "./session";

const startLine = (command: ClaudeCommand) => {
  const lines = claudeScript(mkdtempSync(path.join(tmpdir(), "session-test-")), command);
  return { lines, claude: lines.at(-1) ?? "" };
};

const NOTHING_PERSONAL = [/ --strict-mcp-config /, / --setting-sources project,local /, / --disable-slash-commands /];

describe("claudeScript", () => {
  test("a writer starts without the login's MCP servers, settings, skills, CLAUDE.md and memory", () => {
    const { lines, claude } = startLine({ model: "opus", env: { CN_RUN_ID: "run-1" } });
    for (const flag of NOTHING_PERSONAL) expect(claude).toMatch(flag);
    expect(lines).toContain("export CLAUDE_CODE_DISABLE_CLAUDE_MDS='1'");
    expect(lines).toContain("export CLAUDE_CODE_DISABLE_AUTO_MEMORY='1'");
    expect(lines).toContain("export CN_RUN_ID='run-1'");
    expect(claude).toMatch(/ --settings \S+\/settings\.json /);
  });

  test("an isolated Claude starts without them too, with tools or with none", () => {
    const withTools = startLine({ model: "opus", isolated: { jsonSchema: {}, tools: { kind: "default_without", disallowed: ["Bash"] } } });
    const withNone = startLine({ model: "sonnet", isolated: { jsonSchema: {}, tools: { kind: "none" } } });
    for (const { claude } of [withTools, withNone]) {
      for (const flag of NOTHING_PERSONAL) expect(claude).toMatch(flag);
      expect(claude).toContain("CLAUDE_CODE_DISABLE_CLAUDE_MDS='1'");
      expect(claude).toContain("CLAUDE_CODE_DISABLE_AUTO_MEMORY='1'");
      expect(claude).toContain("--settings settings.json");
    }
  });
});
