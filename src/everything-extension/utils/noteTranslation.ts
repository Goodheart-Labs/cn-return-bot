// A note on a tweet is written in the tweet's language, because X asks that of
// a note sent there. X translates the tweet for a reader who does not read
// that language, and the note under it must not stay behind in the original.
//
// Nothing here calls our server. The note's language is found by the
// browser's own detector (`i18n.detectLanguage`, in every browser), and the
// translation is made on the device by Chrome's built-in translator (Chrome
// 138 on a desktop). A browser without it gets a link that opens the note in
// Google Translate, which sends the note there only when the reader presses.

const URL_PART = /(https?:\/\/\S+)/;

type Availability = "unavailable" | "downloadable" | "downloading" | "available";
interface LanguagePair {
  sourceLanguage: string;
  targetLanguage: string;
}

/** Chrome's `Translator`, as much of it as is used here. */
export interface BuiltInTranslator {
  availability(pair: LanguagePair): Promise<Availability>;
  create(pair: LanguagePair): Promise<{ translate(text: string): Promise<string>; destroy?(): void }>;
}

/** The answer of `i18n.detectLanguage`. */
export interface DetectedLanguages {
  isReliable: boolean;
  languages: { language: string; percentage: number }[];
}

export interface TranslationDeps {
  /** The reader's languages, best first: `navigator.languages`. */
  readerLanguages: readonly string[];
  detect(text: string): Promise<DetectedLanguages>;
  /** Undefined in a browser without a built-in translator. */
  translator: BuiltInTranslator | undefined;
}

/** How a note in a language the reader does not read gets translated.
 *  `now`: the browser can do it at once. `on_press`: it first has to download
 *  the language, which Chrome allows only after a press. `link`: this browser
 *  cannot, so the reader gets a link to Google Translate. */
export interface TranslationPlan {
  from: string;
  to: string;
  how: "now" | "on_press" | "link";
}

// One language under two codes: the detector still says "iw" for Hebrew, and
// Norwegian is "no" to one browser part and "nb" or "nn" to another.
const SAME_LANGUAGE: Record<string, string> = { iw: "he", nb: "no", nn: "no" };

function primary(language: string): string {
  const code = language.toLowerCase().split("-", 1)[0] ?? language;
  return SAME_LANGUAGE[code] ?? code;
}

/** The language a translation is made into. Plain "zh" means the simplified
 *  script, so a reader in Taiwan, Hong Kong or Macau gets "zh-Hant", which is
 *  what Chrome's translator calls the traditional one. */
const target = (language: string) => (/^zh-(tw|hk|mo|hant)\b/i.test(language) ? "zh-Hant" : primary(language));

/** Null when the note needs no translation: it is in one of the reader's
 *  languages, or the browser is not sure which language it is in. */
export async function planTranslation(text: string, deps: TranslationDeps): Promise<TranslationPlan | null> {
  const to = deps.readerLanguages[0];
  if (!to) return null;
  // A note ends in its sources, and their addresses are in no language.
  const words = text.split(URL_PART).filter((_, i) => i % 2 === 0).join(" ");
  const detected = await deps.detect(words).catch(() => null);
  const from = detected?.isReliable ? [...detected.languages].sort((a, b) => b.percentage - a.percentage)[0]?.language : undefined;
  if (!from || from === "und") return null;
  if (deps.readerLanguages.some((language) => primary(language) === primary(from))) return null;
  const pair = { sourceLanguage: from, targetLanguage: target(to) };
  const availability = deps.translator ? await deps.translator.availability(pair).catch(() => "unavailable" as const) : "unavailable";
  return { from, to: target(to), how: availability === "available" ? "now" : availability === "unavailable" ? "link" : "on_press" };
}

/** The note in the reader's language. Web addresses stay as they are, since a
 *  translator may rewrite them, and so does the space around each piece. */
export async function translateNote(text: string, plan: TranslationPlan, translator: BuiltInTranslator): Promise<string> {
  const made = await translator.create({ sourceLanguage: plan.from, targetLanguage: plan.to });
  const parts = text.split(URL_PART);
  const out: string[] = [];
  try {
    for (const [i, part] of parts.entries()) {
      const words = part.trim();
      // Odd pieces are the addresses.
      if (i % 2 || !/\p{L}/u.test(words)) {
        out.push(part);
        continue;
      }
      const start = part.indexOf(words);
      out.push(part.slice(0, start) + (await made.translate(words)) + part.slice(start + words.length));
    }
  } finally {
    made.destroy?.();
  }
  return out.join("");
}

/** The address that opens the note in Google Translate. */
export function translateLink(text: string, plan: TranslationPlan): string {
  return `https://translate.google.com/?${new URLSearchParams({ sl: plan.from, tl: plan.to === "zh-Hant" ? "zh-TW" : plan.to, text, op: "translate" })}`;
}

/** "Spanish" for "es", in the reader's own language. The code itself when the
 *  browser has no name for it. */
export function languageName(plan: TranslationPlan): string {
  try {
    return new Intl.DisplayNames([plan.to], { type: "language" }).of(plan.from) ?? plan.from;
  } catch {
    return plan.from;
  }
}
