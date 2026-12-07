import { expect, test } from "bun:test";
import { compareQuote, saysPhrase } from "./changedQuote";

const INTRO = "The essay opens with a long paragraph about dams and the power they make, which runs on for a good while so the claim has text before it. ";
const OUTRO = " The essay then goes on with more sentences after the claim, about turbines, rivers and the people who live along them, and it ends some time later.";
const QUOTE = "We estimate that the datacenter would require 300 MW, or 5% of the capacity of the dam.";
const STORED = INTRO + QUOTE + OUTRO;

test("a number corrected inside the passage is gone, with the text around it before and now", () => {
  const live = STORED.replace("5%", "0.5%");
  expect(compareQuote(QUOTE, STORED, live)).toEqual({ kind: "gone", oldText: STORED, newText: live });
});

test("a passage corrected together with the next sentence is gone", () => {
  const stored = INTRO + "Anima Labs was founded by Janus, Antra Tessera, and Fiora Starlight. All stay pseudonymous, and Janus hasn't revealed their gender. But they're all considered the best at talking to LLMs." + OUTRO;
  const live = INTRO + "Anima Labs was founded by Janus and Antra Tessera. Both remain pseudonymous, but both are among the best at talking to LLMs." + OUTRO;
  expect(compareQuote("Anima Labs was founded by Janus, Antra Tessera, and Fiora Starlight.", stored, live)).toEqual({ kind: "gone", oldText: stored, newText: live });
});

test("a passage taken out with nothing in its place is gone", () => {
  expect(compareQuote(QUOTE, STORED, INTRO + OUTRO)).toEqual({ kind: "gone", oldText: STORED, newText: (INTRO + OUTRO).trim() });
});

test("only the post near the passage goes to the judge", () => {
  const filler = "Unrelated text that goes on and on. ".repeat(100);
  const stored = filler + STORED + filler;
  const verdict = compareQuote(QUOTE, stored, stored.replace("5%", "0.5%"));
  if (verdict.kind !== "gone") throw new Error(verdict.kind);
  expect(verdict.oldText.length).toBeLessThan(QUOTE.length + 3100);
  expect(verdict.newText).toContain("0.5%");
});

test("the same passage with other line breaks, quotes and emphasis is still there", () => {
  const live = STORED.replace(QUOTE, "We estimate that the *datacenter* would\nrequire 300 MW, or 5% of the capacity of the dam.");
  expect(compareQuote(QUOTE, STORED, live)).toEqual({ kind: "still_there" });
});

test("a post cut off before the passage, as behind a paywall, is not a change", () => {
  expect(compareQuote(QUOTE, STORED, INTRO + "Subscribe to keep reading.")).toEqual({ kind: "cut_off" });
});

test("a passage whose surroundings were rewritten too cannot be located", () => {
  const middle = " Middle text runs here, sentence after sentence, with nothing in common with what the post said before. ".repeat(40);
  const ending = " The post ends with this last paragraph, which never changed in any way at all, so the post still reads on.";
  expect(compareQuote(QUOTE, STORED + middle + ending, "A new opening." + middle.replaceAll("Middle", "Other") + ending)).toEqual({ kind: "unlocated" });
});

test("a passage the note quotes loosely cannot be compared", () => {
  expect(compareQuote("The datacenter needs about 300 MW of power in all.", STORED, STORED)).toEqual({ kind: "not_in_stored" });
});

test("a passage that ends the post is never called gone, because a cut-off post would look the same", () => {
  const stored = INTRO + QUOTE;
  expect(compareQuote(QUOTE, stored, stored.replace("5%", "0.5%")).kind).toBe("cut_off");
});

test("a phrase is found across line breaks and curly quotes", () => {
  expect(saysPhrase("He said “it’s fine”\nand left.", `He said "it's fine" and left.`)).toBe(true);
  expect(saysPhrase(STORED, "about 300 MW")).toBe(false);
});
