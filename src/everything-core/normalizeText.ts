/** The loose form in which transcripts, quotes and page text are compared, so
 *  that a quote still matches when its punctuation, quotation marks, accents
 *  or letter case differ from the page's. Only letters and digits count, in
 *  any script, in lower case and without accents. Everything between two
 *  words becomes one space. The extension anchors notes in pages with it,
 *  claim extraction snaps timestamps and cuts texts into parts with it, and
 *  the minisite reader places notes beside paragraphs with it. So every side
 *  agrees on what counts as a match. */

const WORD_CHAR = /[\p{L}\p{N}]/u;
/** Footnote markers such as "percent²" and units such as "m²". A quote often
 *  leaves the marker out, so it separates words like punctuation does.
 *  Subscripts such as the 2 in "CO₂" stay digits. */
const SUPERSCRIPT_DIGIT = /[⁰¹²³⁴-⁹]/;

/** What each character outside ASCII is compared as. A page repeats few
 *  different ones, and working one out is slow. */
const comparedAsCache = new Map<string, string | null>();

function compareOther(char: string): string | null {
  if (SUPERSCRIPT_DIGIT.test(char)) return null;
  const base = char.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "");
  if (!base) return "";
  return WORD_CHAR.test(base) ? base.replace(/[^\p{L}\p{N}]/gu, "") : null;
}

/** What one character is compared as: its letters and digits in lower case
 *  and without accents, "" for a mark that belongs to the letter before it,
 *  and null for anything that separates words. Accents are dropped because a
 *  page can write "é" as one character or as two. One character can stand
 *  for several, such as "ﬁ" for "fi". */
function comparedAs(char: string): string | null {
  if (char.charCodeAt(0) < 128) {
    if ((char >= "a" && char <= "z") || (char >= "0" && char <= "9")) return char;
    return char >= "A" && char <= "Z" ? char.toLowerCase() : null;
  }
  let found = comparedAsCache.get(char);
  if (found === undefined) comparedAsCache.set(char, (found = compareOther(char)));
  return found;
}

/** The text in the loose form, with single spaces between words and none at
 *  either end. `offsets[i]` is where the character behind `normalized[i]` is
 *  in `text`, so a match in the loose form can be mapped back. A space maps
 *  to the first character of the gap it stands for. */
export function normalizeWithOffsets(text: string): { normalized: string; offsets: number[] } {
  let normalized = "";
  const offsets: number[] = [];
  let gapStart = -1;
  let at = 0;
  for (const char of text) {
    const found = comparedAs(char);
    if (found === null) {
      if (gapStart < 0) gapStart = at;
    } else if (found) {
      if (gapStart >= 0 && normalized) {
        normalized += " ";
        offsets.push(gapStart);
      }
      gapStart = -1;
      normalized += found;
      for (let k = 0; k < found.length; k++) offsets.push(at);
    }
    at += char.length;
  }
  return { normalized, offsets };
}

export function normalizeText(text: string): string {
  return normalizeWithOffsets(text).normalized;
}
