/* Whether a post still says the passage a note quotes, and what it says there
 * now (migration 200). The comparison is between two readings of the same
 * post by the same reader: the text stored when the post was checked, and the
 * text as it reads today. */

const PLAIN: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-" };
const SKIPPED = /[\s*_[\]]/;

/** How much of the stored text on either side of the passage must be found
 *  in the post as it reads now. */
const ANCHOR_CHARS = 150;
/** An anchor shorter than this could match by chance. */
const MIN_ANCHOR_CHARS = 40;
/** How far past the passage an edit may run on, in compared characters. An
 *  author who fixes a sentence often rewords the next one too. */
const MAX_SPILL_CHARS = 600;
/** The step by which the search for unchanged text moves on past the passage. */
const SPILL_STEP = 10;

/** The end of a sentence: its closing mark, any quotes or brackets after it,
 *  and then a space or the end of the text. */
const SENTENCE_END = /[.!?…]["'”’)\]]*(?=\s|$)/g;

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
 *  - `rewritten`: the passage is gone and so is the text around it, so what
 *    replaced it cannot be told apart from its surroundings.
 *  - `removed`: the text around the passage is still there, with nothing
 *    between.
 *  - `changed`: the text around the passage is still there, and `nowReads`
 *    stands where the passage stood. When the author also reworded the start
 *    of what followed, `nowReads` holds as many sentences as the passage had. */
export type QuoteVerdict =
  | { kind: "not_in_stored" | "still_there" | "cut_off" | "rewritten" | "removed" }
  | { kind: "changed"; nowReads: string };

export function compareQuote(quote: string, storedText: string, liveText: string): QuoteVerdict {
  const passage = squash(quote).text;
  const stored = squash(storedText).text;
  const live = squash(liveText);
  const start = stored.indexOf(passage);
  if (passage.length < 20 || start < 0) return { kind: "not_in_stored" };
  if (live.text.includes(passage)) return { kind: "still_there" };

  const before = stored.slice(Math.max(0, start - ANCHOR_CHARS), start);
  const rest = stored.slice(start + passage.length);
  const beforeAt = before.length >= MIN_ANCHOR_CHARS ? live.text.indexOf(before) : -1;
  const from = beforeAt < 0 ? -1 : beforeAt + before.length;
  // Both sides must be found. A passage that opens or ends a post has only
  // one, and then a post cut off there (a paywall, a teaser) could not be told
  // from a change, so it is never called changed.
  const after = firstUnchangedAfter(rest, live.text, Math.max(from, 0));

  if (!after) {
    const later = [1000, Math.max(0, rest.length - ANCHOR_CHARS)].map((offset) => rest.slice(offset, offset + ANCHOR_CHARS));
    const readsOn = later.some((chunk) => chunk.length >= MIN_ANCHOR_CHARS && live.text.includes(chunk));
    return { kind: readsOn ? "rewritten" : "cut_off" };
  }
  const { to, spill } = after;
  if (from < 0 || to - from > (passage.length + spill) * 4 + 300) return { kind: "rewritten" };
  if (to === from) return { kind: "removed" };
  const rawFrom = live.at[from]!;
  const rawTo = to < live.at.length ? live.at[to]! : live.raw.length;
  if (spill === 0) return { kind: "changed", nowReads: live.raw.slice(rawFrom, rawTo).trim() };
  return { kind: "changed", nowReads: live.raw.slice(rawFrom, sentencesEnd(live.raw, rawFrom, rawTo, sentenceCount(quote))).trim() };
}

/** Where the stored text after the passage is found again in the post as it
 *  reads now. `spill` is how many compared characters right after the passage
 *  changed as well, and `to` is where the unchanged text begins. Null when
 *  nothing within MAX_SPILL_CHARS of the passage is unchanged. */
function firstUnchangedAfter(rest: string, live: string, searchFrom: number): { to: number; spill: number } | null {
  for (let spill = 0; spill <= MAX_SPILL_CHARS; spill += SPILL_STEP) {
    const chunk = rest.slice(spill, spill + ANCHOR_CHARS);
    if (chunk.length < MIN_ANCHOR_CHARS) return null;
    const to = live.indexOf(chunk, searchFrom);
    if (to >= 0) return { to, spill };
  }
  return null;
}

/** How many sentences the text has. Text after the last closing mark counts
 *  as one more. */
function sentenceCount(text: string): number {
  const trimmed = text.trim();
  return [...trimmed.matchAll(SENTENCE_END)].filter((match) => match.index + match[0].length < trimmed.length).length + 1;
}

/** Where the new wording of the passage ends, when the edit ran on past it.
 *  The changed text from `from` to `to` holds the new passage and the new
 *  start of what followed it. We cut it after as many sentences as the
 *  passage had. If the changed text has fewer, we cut at the end of the
 *  sentence that the changed text ends in. */
function sentencesEnd(raw: string, from: number, to: number, sentences: number): number {
  let changedEnd = to;
  while (changedEnd > from && /\s/.test(raw[changedEnd - 1]!)) changedEnd--;
  const ends = [...raw.slice(from).matchAll(SENTENCE_END)].map((match) => from + match.index + match[0].length);
  return Math.min(ends[sentences - 1] ?? raw.length, ends.find((end) => end >= changedEnd) ?? raw.length);
}
