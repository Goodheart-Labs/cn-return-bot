import { expect, test } from "bun:test";
import type { ReviewDraft } from "@cn/core/claudeReview";
import { MISSING_HANDLE, taggedForX, tweetAuthor, tweetText } from "./tweetText";

test("a note link in a tweet keeps ?note= and gains the X tags", () => {
  const link = taggedForX("https://commonnotes.net/notes/zvi?note=n-1", "n-1");
  expect(link).toBe("https://commonnotes.net/notes/zvi?note=n-1&utm_source=x&utm_campaign=note&utm_content=n-1");
  expect(new URL(link).searchParams.get("note")).toBe("n-1");
});

function draft(post: Partial<ReviewDraft["post"]>, fields: Record<string, unknown>): ReviewDraft {
  return {
    passage: "a claim",
    note: "a note",
    post: { url: "https://thezvi.substack.com/p/x", title: "t", creator: "Zvi Mowshowitz", creatorSlug: "thezvi", ...post },
    fields: { creator_x: "found", creator_x_handle: "TheZvi", helpful_votes: 3, jim_vote: "none", nathan_vote: "none", ...fields },
  } as unknown as ReviewDraft;
}
const firstLine = (d: ReviewDraft) => tweetText(d, "https://commonnotes.net/n").split("\n")[0];

test("a creator's post names the creator's handle", () => {
  expect(firstLine(draft({}, {}))).toBe('Claim, from @TheZvi: "a claim"');
});

test("a tweet under Around the web names its own author, never the project's handle", () => {
  const web = { creator: "Around the web", creatorSlug: "web" };
  const fields = { creator_x_handle: "sapinker" };
  expect(firstLine(draft({ ...web, url: "https://x.com/NathanpmYoung/status/2134249142440649047" }, fields))).toBe('Claim, from @NathanpmYoung: "a claim"');
  expect(tweetAuthor("https://Twitter.com/someone/status/12?s=20")).toBe("someone");
  expect(tweetAuthor("https://twitter.com/i/status/1")).toBeNull();
  expect(tweetAuthor("https://x.com/I/status/1")).toBeNull();
  expect(tweetAuthor("https://x.com/NathanpmYoung")).toBeNull();
  expect(tweetAuthor("https://x.com/someone/status/12abc")).toBeNull();
});

test("a creator's own project keeps its looked-up handle even on a tweet", () => {
  expect(firstLine(draft({ url: "https://x.com/oldname/status/5" }, {}))).toBe('Claim, from @TheZvi: "a claim"');
});

test("an Around the web page never borrows the project's handle, and a bad address does not throw", () => {
  const web = { creator: "Around the web", creatorSlug: "web" };
  const fields = { creator_x_handle: "sapinker" };
  expect(firstLine(draft({ ...web, url: "https://www.quillette.com/2026/11/23/some-essay/" }, fields))).toBe(`Claim, from ${MISSING_HANDLE} (quillette.com): "a claim"`);
  expect(firstLine(draft({ ...web, url: "not an address" }, fields))).toBe(`Claim, from ${MISSING_HANDLE} (Around the web): "a claim"`);
});

test("the helpful line counts readers, not Jim's and Nathan's own votes", () => {
  const line = (fields: Record<string, unknown>) => tweetText(draft({}, fields), "l").split("\n")[4];
  expect(line({ helpful_votes: 5, jim_vote: "helpful", nathan_vote: "helpful" })).toBe("3 people found this helpful.");
  expect(line({ helpful_votes: 2, jim_vote: "not_helpful", nathan_vote: "helpful" })).toBe("1 person found this helpful.");
  expect(tweetText(draft({}, { helpful_votes: 1, nathan_vote: "helpful" }), "l")).not.toContain("found this helpful");
});
