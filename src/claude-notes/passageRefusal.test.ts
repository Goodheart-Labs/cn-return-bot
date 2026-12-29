import { describe, expect, test } from "bun:test";
import { postPrompt } from "./prompts";
import { passageRefusal } from "./store";

const TEXT = "Prices rose 40% last year,\naccording to the Office.\n\nNobody saw it coming.";

describe("a passage the database would refuse is refused before the draft is saved", () => {
  test("a passage from the post's text passes, whatever its case and line breaks", () => {
    expect(passageRefusal(TEXT, "Prices rose 40% last year, according to the Office.")).toBeNull();
    expect(passageRefusal(TEXT, "  PRICES ROSE 40% LAST YEAR,  ")).toBeNull();
  });
  test("under 20 characters or over 3,000 is refused with its length", () => {
    expect(passageRefusal(TEXT, "Prices rose 40% las")).toContain("is 19 characters");
    expect(passageRefusal(TEXT, "Prices rose 40% last")).toBeNull();
    expect(passageRefusal("x".repeat(4000), "x".repeat(3001))).toContain("is 3001 characters");
    expect(passageRefusal("x".repeat(4000), "x".repeat(3000))).toBeNull();
  });
  test("words of the title, or of a post without stored text, are refused", () => {
    expect(passageRefusal(TEXT, "Why inflation is over for good")).toContain("The title and the lines above the text");
  });
  test("a post we hold no text of is not sent again", () => {
    for (const text of [null, "", " \n"]) {
      const refusal = passageRefusal(text, "Prices rose 40% last year");
      expect(refusal).toContain("we hold no text of this post");
      expect(refusal).not.toContain("run the command again");
    }
  });
  test("it counts and lowercases as the database does, never more strictly", () => {
    const nineteen = "Prices rose 40% las";
    expect(passageRefusal(TEXT, `  ${nineteen}  `)).toContain("is 19 characters");
    // btrim takes off spaces only, so a line break counts towards the 20.
    expect(passageRefusal(`${nineteen}\nt year`, `${nineteen}\n`)).toBeNull();
    // An emoji is one character to Postgres and two to JavaScript's length.
    expect(passageRefusal("🙂".repeat(3000), "🙂".repeat(3000))).toBeNull();
    expect(passageRefusal("🙂".repeat(30), "🙂".repeat(19))).toContain("is 19 characters");
    expect(passageRefusal("Η λέξη ΠΡΟΣΩΠΟ είναι εδώ, και άλλα.", "Η λέξη ΠΡΟΣ")).toContain("is 11 characters");
    expect(passageRefusal("Η λέξη ΠΡΟΣΩΠΟ είναι εδώ, και άλλα πολλά.", "Η λέξη ΠΡΟΣΩΠΟ είναι εδώ, ΚΑΙ ΆΛΛΑ ΠΟΛΛΆ")).toBeNull();
    expect(passageRefusal("Το κείμενο λέει ΚΑΘΩΣΠΡΕΠΕΙ και άλλα.", "Το κείμενο λέει ΚΑΘΩΣ")).toBeNull();
    expect(passageRefusal("Visitors to İstanbul rose 40% last year.", "visitors to istanbul rose 40%")).toBeNull();
  });
  test("the prompt says where the passage comes from and that a refused draft is sent again", () => {
    const prompt = postPrompt({ item: { id: "i1" } as never, dir: "/d", runDir: "/r", picks: {}, asked: { requests: [] } as never });
    expect(prompt).toContain("below its title and byline, the shortest span of at least 20 characters");
    expect(prompt).toContain("If it says a draft was not saved, change what it names and run it again.");
  });
});
