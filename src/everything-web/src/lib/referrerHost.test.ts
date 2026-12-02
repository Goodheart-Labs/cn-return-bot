import { expect, test } from "bun:test";
import { referrerHost } from "./referrerHost";

test("keeps only the host of the site that sent the visitor", () => {
  expect(referrerHost("https://www.google.com/search?q=common+notes", "commonnotes.net")).toBe("www.google.com");
  expect(referrerHost("https://t.co/abc", "commonnotes.net")).toBe("t.co");
});

test("is null without a referrer, for our own pages and for text that is no address", () => {
  expect(referrerHost("", "commonnotes.net")).toBeNull();
  expect(referrerHost("https://commonnotes.net/notes/zvi", "commonnotes.net")).toBeNull();
  expect(referrerHost("https://www.commonnotes.net/", "commonnotes.net")).toBeNull();
  expect(referrerHost("not an address", "commonnotes.net")).toBeNull();
});
