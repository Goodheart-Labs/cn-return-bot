import { expect, test } from "bun:test";
import { refusal, type PaperNote } from "./paperNotes";

const good: PaperNote = {
  url: "https://www.nature.com/articles/x", title: "A paper", approved: true, published_at: "2021-02-10",
  text: "Intro. h, Angle histogram of cell\n movement directions. End.",
  passage: "Angle histogram of cell movement directions",
  note: "All 78 angles match the output of MATLAB's random number generator.",
  sources: [{ url: "https://blacklight.science/", quote: "we make no claims about intent", explanation: "" }],
};

test("a checked and approved note may go up", () => expect(refusal(good)).toBeNull());

test("each rule refuses a note that breaks it", () => {
  expect(refusal({ ...good, approved: false })).toContain("approved");
  expect(refusal({ ...good, passage: "Angle histogram of protein directions" })).toContain("not in the page");
  expect(refusal({ ...good, note: "These angles were fabricated." })).toContain("fabricated");
  expect(refusal({ ...good, note: "The data are fake." })).toContain("fake");
  expect(refusal({ ...good, approved: "no" as unknown as boolean })).toContain("approved");
  expect(refusal({ ...good, passage: " ".repeat(30) })).toContain("20 to 3000");
  expect(refusal({ ...good, sources: [{ ...good.sources[0]!, explanation: "The authors doctored it." }] })).toContain("doctored");
  expect(refusal({ ...good, published_at: new Date().toISOString().slice(0, 10) })).toContain("publication day");
  expect(refusal({ ...good, sources: [] })).toContain("source");
});
