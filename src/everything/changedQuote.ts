/* Whether a post still says the passage a note quotes, and if not, the text
 * around the passage as we stored it and as the post reads now (migrations 200
 * and 210). A Claude then judges what the change means for the note. The
 * comparison is between two readings of the same post by the same reader: the
 * text stored when the post was checked, and the text as it reads today. */

const PLAIN: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-" };
const SKIPPED = /[\s*_[\]]/;

/** How much unchanged stored text must be found in the post as it reads now
 *  to tell where the passage stood. */
const ANCHOR_CHARS = 150;
/** An anchor shorter than this could match by chance. */
const MIN_ANCHOR_CHARS = 40;
/** How far from the passage the search for unchanged text goes. An author
 *  who fixes a sentence often rewords the ones next to it too. */
const MAX_SCAN_CHARS = 3000;
/** The step by which that search moves away from the passage. */
const SCAN_STEP = 20;
/** How much of the post on either side of the passage the judge reads. */
const CONTEXT_CHARS = 1500;

/** A text as compared: lower case, quotes and dashes plain, and without
 *  whitespace, emphasis marks or square brackets, so a passage that runs across a line
 *  break still matches. `at[i]` is where character i of `text`
 *  sits in `raw`. */
interface Squashed {
  raw: string;
  text: string;
  at: number[];
}

function squash(input: string): Squashed {
  const raw = input.normalize("NFKC");
  const chars: string[] = [];
  const at: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]!;
    if (SKIPPED.test(char)) continue;
    for (const lower of (PLAIN[char] ?? char).toLowerCase()) {
      chars.push(lower);
      at.push(i);
    }
  }
  return { raw, text: chars.join(""), at };
}

/** What became of a quoted passage.
 *  - `not_in_stored`: the note quotes the post loosely, so nothing can be said.
 *  - `still_there`: the post says it as before.
 *  - `cut_off`: the post as it reads now does not go on past the passage, as
 *    behind a paywall. That is not a change.
 *  - `unlocated`: the passage is gone, and so is all the text around it, so
 *    nothing tells where it stood.
 *  - `gone`: the passage is no longer in the post. `oldText` is the stored
 *    post around it, and `newText` the post around the same place now. */
export type QuoteVerdict =
  | { kind: "not_in_stored" | "still_there" | "cut_off" | "unlocated" }
  | { kind: "gone"; oldText: string; newText: string };

export function compareQuote(quote: string, storedText: string, liveText: string): QuoteVerdict {
  const passage = squash(quote).text;
  const stored = squash(storedText);
  const live = squash(liveText);
  const start = stored.text.indexOf(passage);
  if (passage.length < 20 || start < 0) return { kind: "not_in_stored" };
  if (live.text.includes(passage)) return { kind: "still_there" };

  const end = start + passage.length;
  const after = firstUnchangedAfter(stored.text, end, live.text);
  // A passage that ends the post has no text after it, and then a post cut off
  // there (a paywall, a teaser) could not be told from a change.
  if (after < 0) return { kind: live.text.includes(stored.text.slice(-ANCHOR_CHARS)) ? "unlocated" : "cut_off" };
  const before = lastUnchangedBefore(stored.text, start, live.text, after);
  const changedTo = rawAt(live, after);
  const changedFrom = before < 0 ? changedTo : rawAt(live, before);
  if (changedTo - changedFrom > MAX_SCAN_CHARS * 2) return { kind: "unlocated" };
  return {
    kind: "gone",
    oldText: around(stored.raw, rawAt(stored, start), rawAt(stored, end - 1) + 1),
    newText: around(live.raw, changedFrom, changedTo),
  };
}

/** Where character i of the compared text sits in the raw text. */
const rawAt = (text: Squashed, i: number): number => (i < text.at.length ? text.at[i]! : text.raw.length);

const around = (raw: string, from: number, to: number): string => raw.slice(Math.max(0, from - CONTEXT_CHARS), to + CONTEXT_CHARS).trim();

/** Where the first unchanged stored text after the passage begins in the post
 *  as it reads now, or -1 when none is found near the passage. */
function firstUnchangedAfter(stored: string, end: number, live: string): number {
  for (let offset = 0; offset <= MAX_SCAN_CHARS; offset += SCAN_STEP) {
    const chunk = stored.slice(end + offset, end + offset + ANCHOR_CHARS);
    if (chunk.length < MIN_ANCHOR_CHARS) return -1;
    const at = live.indexOf(chunk);
    if (at >= 0) return at;
  }
  return -1;
}

/** Where the last unchanged stored text before the passage ends in the post
 *  as it reads now, searched before `limit`. -1 when none is found near the
 *  passage, as for a passage that opens the post. */
function lastUnchangedBefore(stored: string, start: number, live: string, limit: number): number {
  for (let offset = 0; offset <= MAX_SCAN_CHARS; offset += SCAN_STEP) {
    const chunk = stored.slice(Math.max(0, start - offset - ANCHOR_CHARS), start - offset);
    if (chunk.length < MIN_ANCHOR_CHARS) return -1;
    const at = live.lastIndexOf(chunk, limit - chunk.length);
    if (at >= 0) return at + chunk.length;
  }
  return -1;
}

/** Whether the text says the phrase, compared as above. */
export const saysPhrase = (text: string, phrase: string): boolean => squash(text).text.includes(squash(phrase).text);
