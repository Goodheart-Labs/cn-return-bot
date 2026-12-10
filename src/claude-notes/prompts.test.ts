import { describe, expect, test } from "bun:test";
import { postPrompt } from "./prompts";

// Fakes carry only what the prompt builders read; the rest is cast away.
const item = { id: "item-1", url: "https://example.com/post", title: "A post" } as any;

describe("the post prompt's images", () => {
  const promptUnder = (policy: string | undefined) => {
    const before = process.env.CN_CLAUDE_IMAGES;
    if (policy === undefined) delete process.env.CN_CLAUDE_IMAGES;
    else process.env.CN_CLAUDE_IMAGES = policy;
    try {
      return postPrompt({ item, dir: "/d", runDir: "/r", picks: {}, asked: { requests: [] } as any });
    } finally {
      if (before === undefined) delete process.env.CN_CLAUDE_IMAGES;
      else process.env.CN_CLAUDE_IMAGES = before;
    }
  };
  test("by default it forbids every image, as it did before 2026-12-10", () => {
    const p = promptUnder(undefined);
    expect(p).toContain("Never download, save or open an image");
    expect(p).toContain("treat that passage as too_hard");
    expect(p).not.toContain("open it with Read");
  });
  test("under screened it forbids no image and says how to read a PDF", () => {
    const p = promptUnder("screened");
    expect(p).not.toMatch(/Never (download|open)/);
    expect(p).toContain("open it with Read");
    expect(p).toContain("pdftotext");
  });
});

describe("background notes", () => {
  const prompt = (picks: Record<string, string>) => postPrompt({ item, dir: "/d", runDir: "/r", picks, asked: { requests: [] } as any });
  test("only the arm on is told of them and offered the kind", () => {
    const on = prompt({ claude_cn_background: "on" });
    expect(on).toContain("You may also write background notes.");
    expect(on).toContain("Never write two notes on the same fact");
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
