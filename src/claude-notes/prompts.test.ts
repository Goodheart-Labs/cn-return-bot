import { describe, expect, test } from "bun:test";
import { NO_IMAGES, postPrompt, tweetPrompt } from "./prompts";

// Fakes carry only what the prompt builders read; the rest is cast away.
const item = { id: "item-1", url: "https://example.com/post", title: "A post" } as any;
const tweet = { runId: "run-1", input: "A tweet", picks: {} } as any;

describe("writer prompts never ask for images", () => {
  test("post prompt", () => {
    const p = postPrompt({ item, dir: "/d", runDir: "/r", picks: {}, asked: { requests: [] } as any });
    expect(p).toContain(NO_IMAGES);
    expect(p).not.toMatch(/download (them|the images)|look at (them|the images)|If the post has images/);
  });
  test("tweet prompt", () => {
    const p = tweetPrompt({ tweet, runDir: "/r" });
    expect(p).toContain(NO_IMAGES);
    expect(p).not.toMatch(/download (them|the images)|look at (them|the images)|If the post has images/);
  });
});

describe("the WSDM Cup account's tweet prompt", () => {
  test("asks for source details and a Haiku check of each source", () => {
    const p = tweetPrompt({ tweet: { ...tweet, xAccount: "wsdm" }, runDir: "/r" });
    expect(p).toContain('"sources": [{');
    expect(p).toContain('model "haiku"');
    expect(p).toContain("If you use subagents for anything else");
  });
  test("the first account's prompt is unchanged", () => {
    const p = tweetPrompt({ tweet: { ...tweet, xAccount: "stilt" }, runDir: "/r" });
    expect(p).not.toContain('"sources"');
    expect(p).not.toContain("haiku");
  });
});

describe("background notes", () => {
  const prompt = (picks: Record<string, string>) => postPrompt({ item, dir: "/d", runDir: "/r", picks, asked: { requests: [] } as any });
  test("only the arm on is told of them and offered the kind", () => {
    const on = prompt({ claude_cn_background: "on" });
    expect(on).toContain("We are also trying out background notes.");
    expect(on).toContain("wrong_or_misleading | background");
    for (const p of [prompt({ claude_cn_background: "off" }), prompt({})]) expect(p).not.toContain("background");
  });
});

describe("a post that is checked again", () => {
  const prompt = (asked: any) => postPrompt({ item, dir: "/d", runDir: "/r", picks: {}, asked });
  const long = "x".repeat(300);
  test("lists the passages that already have a draft, cut to 200 characters", () => {
    const p = prompt({ requests: [], onlyThese: false, alreadyChecked: ["GDP fell 3%", long] });
    expect(p).toContain("## Passages already checked");
    expect(p).toContain('1. "GDP fell 3%"');
    expect(p).toContain(`2. "${"x".repeat(200)}…"`);
    expect(p).not.toContain("unless readers asked");
  });
  test("a first check has no such section", () => {
    expect(prompt({ requests: [], onlyThese: false, alreadyChecked: [] })).not.toContain("already checked");
    expect(prompt({ requests: [], onlyThese: false })).not.toContain("already checked");
  });
  test("a reader's passage still gets its draft", () => {
    const requests = [{ passage: "GDP fell 3%", reason: null }];
    expect(prompt({ requests, onlyThese: false, alreadyChecked: ["GDP fell 3%"] })).toContain("unless readers asked about it above");
    expect(prompt({ requests, onlyThese: true, alreadyChecked: ["GDP fell 3%"] })).not.toContain("## Passages already checked");
  });
});
