import { expect, test } from "bun:test";
import { sitemapXml } from "./sitemap";

test("the sitemap lists the fixed pages and one address per creator", () => {
  const xml = sitemapXml(["zvi", "a&b c"]);
  expect(xml).toStartWith('<?xml version="1.0" encoding="UTF-8"?>');
  expect(xml).toContain("<loc>https://commonnotes.net/</loc>");
  expect(xml).toContain("<loc>https://commonnotes.net/notes/zvi</loc>");
  expect(xml).toContain("<loc>https://commonnotes.net/notes/a%26b%20c</loc>");
  expect(xml.match(/<url>/g)).toHaveLength(11);
});
