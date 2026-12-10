import { describe, expect, test } from "bun:test";
import { CLAUDE_X_TESTS } from "../pipeline/ab-testing/abTestsData";
import { MISSED_EXAMPLES_PATH, renderMissedExamples } from "./missedExamples";
import { tweetPrompt, tweetSystemFiles, X_EXAMPLES_PATH } from "./prompts";
import { CLAUDE_X_MODEL_ARMS, tweetHasExamples, tweetHasImageDescriptions, tweetModel, WITHOUT_EXAMPLES } from "./tweetArms";

const variantsOf = (name: string) => CLAUDE_X_TESTS.find((t) => t.name === name)!.variants.map((v) => v.variant.name);

describe("the Claude tweet arms", () => {
  test("every model variant the X run can draw has a command", () => {
    expect(variantsOf("claude_x_model").sort()).toEqual(Object.keys(CLAUDE_X_MODEL_ARMS).sort());
  });
  test("the examples test has the variant the runner reads", () => {
    expect(variantsOf("claude_x_examples")).toContain(WITHOUT_EXAMPLES);
  });
  test("a tweet drawn before the tests keeps Opus at high effort with the examples", () => {
    expect(tweetModel({})).toEqual({ model: "opus", effort: "high" });
    expect(tweetHasExamples({})).toBe(true);
  });
  test("the prompt mentions the examples only when the system prompt has them", () => {
    const tweet = (picks: Record<string, string>) => ({ runId: "run-1", input: "A tweet", picks }) as any;
    expect(tweetPrompt({ tweet: tweet({}), runDir: "/r" })).toContain("examples");
    expect(tweetPrompt({ tweet: tweet({ claude_x_examples: WITHOUT_EXAMPLES }), runDir: "/r" })).not.toContain("examples");
  });
  test("only a tweet that drew described images is told the images are described", () => {
    const tweet = (picks: Record<string, string>) => ({ runId: "run-1", input: "A tweet", picks }) as any;
    const [links, described] = variantsOf("claude_x_images");
    expect(tweetHasImageDescriptions({})).toBe(false);
    expect(tweetHasImageDescriptions({ claude_x_images: links! })).toBe(false);
    expect(tweetHasImageDescriptions({ claude_x_images: described! })).toBe(true);
    expect(tweetPrompt({ tweet: tweet({ claude_x_images: links! }), runDir: "/r" })).not.toContain("### Image");
    expect(tweetPrompt({ tweet: tweet({ claude_x_images: described! }), runDir: "/r" })).toContain("### Image");
    // The rule against opening an image holds in both arms.
    for (const arm of [links!, described!]) expect(tweetPrompt({ tweet: tweet({ claude_x_images: arm }), runDir: "/r" })).toContain("Never download, save or open an image");
  });
  test("only a tweet that drew claude_x_missed gets the missed posts, after the examples", () => {
    const tweet = (picks: Record<string, string>) => ({ runId: "run-1", input: "A tweet", picks }) as any;
    const [off, on] = variantsOf("claude_x_missed");
    expect(tweetSystemFiles({})).toEqual([X_EXAMPLES_PATH]);
    expect(tweetSystemFiles({ claude_x_missed: off! })).toEqual([X_EXAMPLES_PATH]);
    expect(tweetSystemFiles({ claude_x_missed: on! })).toEqual([X_EXAMPLES_PATH, MISSED_EXAMPLES_PATH]);
    expect(tweetSystemFiles({ claude_x_missed: on!, claude_x_examples: WITHOUT_EXAMPLES })).toEqual([MISSED_EXAMPLES_PATH]);
    expect(tweetPrompt({ tweet: tweet({ claude_x_missed: off! }), runDir: "/r" })).not.toContain("passed over");
    expect(tweetPrompt({ tweet: tweet({ claude_x_missed: on! }), runDir: "/r" })).toContain("passed over");
  });
  test("a missed example shows the post, why we declined and the Helpful note, decoded and cut short", () => {
    const md = renderMissedExamples([{ tweetId: "1", readAt: new Date("2026-12-02T10:00:00Z"), input: "## Post\n" + "x".repeat(5000), ourReason: "Opinion, nothing to check.", helpfulNote: "The clip is &quot;staged&quot; https://a.b" }]);
    expect(md).toContain("These 1 posts");
    expect(md).toContain("##### Post");
    expect(md).toContain("> Opinion, nothing to check.");
    expect(md).toContain('> The clip is "staged" https://a.b');
    expect(md).toContain("[cut here");
    expect(md.length).toBeLessThan(4000);
  });
});
