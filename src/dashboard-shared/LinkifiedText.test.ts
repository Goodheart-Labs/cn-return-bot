import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LinkifiedText } from "./LinkifiedText";

function link(url: string): { href: string; shown: string } {
  const html = renderToStaticMarkup(createElement(LinkifiedText, { text: `See ${url}` }));
  return { href: html.match(/href="([^"]*)"/)![1]!, shown: html.match(/<a[^>]*>(.*)<\/a>/)![1]!.replaceAll("<wbr/>", "") };
}

describe("the address a link shows", () => {
  test("shows escaped letters as letters, and still links the address as written", () => {
    const url = "https://example.com/222019-%D8%AF%D8%A8%D9%8A/caf%C3%A9";
    expect(link(url)).toEqual({ href: url, shown: "https://example.com/222019-دبي/café" });
  });

  test("keeps escaped ASCII, invisible characters and broken escapes", () => {
    for (const path of ["a%20b%2Fc%3Fd", "a%E2%80%AEb", "a%C2%A0b", "a%E2%80%8Bb", "a%D8", "a%FFb", "100%"]) {
      expect(link(`https://example.com/${path}`).shown).toBe(`https://example.com/${path}`);
    }
  });
});
