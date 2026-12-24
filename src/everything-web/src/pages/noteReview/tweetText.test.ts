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

test("a tweet names its own author, never the project's handle", () => {
  const web = { creator: "Around the web", creatorSlug: "web" };
  const fields = { creator_x_handle: "sapinker" };
  expect(firstLine(draft({ ...web, url: "https://x.com/NathanpmYoung/status/2134249142440649047" }, fields))).toBe('Claim, from @NathanpmYoung: "a claim"');
  expect(tweetAuthor("https://twitter.com/i/status/1")).toBeNull();
  expect(tweetAuthor("https://x.com/NathanpmYoung")).toBeNull();
});

test("an Around the web page never borrows the project's handle and cannot be sent as it stands", () => {
  const d = draft({ creator: "Around the web", creatorSlug: "web", url: "https://www.quillette.com/2026/11/23/some-essay/" }, { creator_x_handle: "sapinker" });
  expect(firstLine(d)).toBe(`Claim, from ${MISSING_HANDLE} (quillette.com): "a claim"`);
});

test("the helpful line counts readers, not Jim's and Nathan's own votes", () => {
  const line = (fields: Record<string, unknown>) => tweetText(draft({}, fields), "l").split("\n")[4];
  expect(line({ helpful_votes: 5, jim_vote: "helpful", nathan_vote: "helpful" })).toBe("3 people found this helpful.");
  expect(line({ helpful_votes: 2, jim_vote: "not_helpful", nathan_vote: "helpful" })).toBe("1 person found this helpful.");
  expect(tweetText(draft({}, { helpful_votes: 1, nathan_vote: "helpful" }), "l")).not.toContain("found this helpful");
});
