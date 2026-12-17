import type { ReactNode } from "react";

const URL_PATTERN = /https?:\/\/[^\s]+/g;
// These trailing characters read as sentence punctuation rather than as part of
// the URL.
const TRAILING_PUNCTUATION = /[.,;:!?'")\]}]+$/;

function countChar(text: string, char: string) {
  let count = 0;
  for (const c of text) if (c === char) count++;
  return count;
}

// Removes sentence punctuation from the end of a matched URL. A trailing ")" is
// kept when it closes a bracket that belongs to the URL itself, as in
// wikipedia.org/wiki/Foo_(bar).
function splitTrailingPunctuation(matched: string): { url: string; trailing: string } {
  let trailing = matched.match(TRAILING_PUNCTUATION)?.[0] ?? "";
  let url = trailing ? matched.slice(0, -trailing.length) : matched;
  while (trailing.startsWith(")") && countChar(url, "(") > countChar(url, ")")) {
    url += ")";
    trailing = trailing.slice(1);
  }
  return { url, trailing };
}

// Where a long web address may wrap, as the Chicago Manual of Style has it:
// after a slash, and before a dot, a hyphen and the other punctuation that
// separates its parts. Only in the path, though: a line that ends in
// "https://en" and goes on with ".wikipedia.org" is harder to read than one
// that moves the whole name down. Never inside a word either, which break-all
// did, so "commonnotes.net" could end a line as "commonno".
const URL_BREAK = /(?<=\/)|(?=[.?#&=_~%-])/;

/** A path with its letters as the reader writes them, the way a browser's
 *  address bar shows it: "%D8%AF%D8%A8%D9%8A" becomes "دبي". Escaped ASCII
 *  such as %20 and %2F stays, because it would change where the address seems
 *  to end or split, and so do invisible characters and broken escapes. */
function readablePath(path: string): string {
  return path.replace(/(?:%[89a-f][0-9a-f])+/gi, (escaped) => {
    try {
      return [...decodeURIComponent(escaped)].map((char) => (/[\p{L}\p{M}\p{N}\p{P}]/u.test(char) ? char : encodeURIComponent(char))).join("");
    } catch {
      return escaped;
    }
  });
}

/** The address with a <wbr> at each place it may wrap. A <wbr> is not copied
 *  with the text, so a copied address stays whole. */
function breakableUrl(url: string): ReactNode[] {
  const [, site = "", path = url] = url.match(/^(https?:\/\/[^/]*\/?)(.*)$/s) ?? [];
  const parts = readablePath(path).split(URL_BREAK).filter(Boolean);
  return [site, ...parts.flatMap((part, i) => (i === 0 && !site ? [part] : [<wbr key={i} />, part]))];
}

// Renders text with every http and https URL turned into a clickable link. Each
// URL becomes its own anchor and is shown whole, with readable letters and hints where it may wrap.
// A link class should end in [overflow-wrap:anywhere], so that a part too long
// for the line still breaks rather than overflow. Two links that sit next to
// each other are never merged into one.
// The text runs the way its own words do, so an Arabic note runs right to left.
// An address always runs left to right, and does not decide for the words.
// A caller on another design system passes its own `linkClassName`.
export function LinkifiedText({ text, className, linkClassName = "text-blue-600 dark:text-blue-400 hover:underline [overflow-wrap:anywhere]" }: {
  text: string;
  className?: string;
  linkClassName?: string;
}) {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index;
    const matched = match[0];
    const { url, trailing } = splitTrailingPunctuation(matched);

    if (start > lastIndex) nodes.push(text.slice(lastIndex, start));
    nodes.push(
      <a
        key={start}
        href={url}
        dir="ltr"
        target="_blank"
        rel="noopener noreferrer"
        className={linkClassName}
      >
        {breakableUrl(url)}
      </a>,
    );
    if (trailing) nodes.push(trailing);
    lastIndex = start + matched.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));

  return <p dir="auto" className={className}>{nodes}</p>;
}
