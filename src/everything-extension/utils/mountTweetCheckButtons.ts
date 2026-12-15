import type { ContentScriptContext } from "#imports";
import { getWholePageCheckedUrls, pageIsCovered } from "./coveredPages";
import { checkPage, FAILURE_HEADLINE } from "./menuRows";
import { showInfoCard } from "./requestInfo";
import { REQUEST_NOTES_CHANGED_EVENT } from "./requestLive";
import { getRequestedPages } from "./settings";
import { BUTTON_SELECTOR, syncCheckButtons } from "./tweetCheckButtons";
import { tweetAround, type TweetOnPage } from "./tweets";
import { tweetPage } from "./xMenuRows";

// Keeps the check buttons of tweetCheckButtons.ts on the page and answers
// their presses.

const SCAN_DEBOUNCE_MS = 250;
const STYLE_ID = "common-notes-check-tweet-style";
// X's own header buttons are grey icons with a round tint under the pointer.
// Ours gets the tint of our rows in X's menu (menuRows.ts), and our note
// marker is what tells it from X's own.
// The block margin is the one X gives its More button: without it the button
// makes the header, and so every tweet, 8px taller.
const STYLE = `
${BUTTON_SELECTOR} {
  all: unset;
  box-sizing: border-box;
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-block: -8px;
  margin-inline-end: 4px;
  border-radius: 9999px;
  color: #71767b;
  cursor: pointer;
  vertical-align: middle;
  transition: background-color 120ms ease;
}
${BUTTON_SELECTOR} svg { width: 18px; height: 18px; fill: currentColor; }
${BUTTON_SELECTOR}:hover,
${BUTTON_SELECTOR}:focus-visible { background: #8080801f; }
`;

/** Keeps a check button on every tweet without a note, for as long as the
 *  content script runs. Returns the function that reads the page again, for
 *  when the list of noted tweets changed. */
export async function installTweetCheckButtons(ctx: ContentScriptContext, hasNote: (tweetId: string) => boolean): Promise<() => void> {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE;
    (document.head ?? document.documentElement).append(style);
  }

  // The same two lists that leave the row out of the More menu: tweets we read
  // and found nothing on, and tweets this reader already asked for.
  let handled: string[] = [];
  // A failed read keeps the list as it was: the cards and the menu row must
  // work whatever becomes of the buttons.
  const readHandled = async () => {
    try {
      const [checked, requested] = await Promise.all([getWholePageCheckedUrls(), getRequestedPages()]);
      handled = [...(checked ?? []), ...requested];
    } catch (err) {
      console.warn("[common-notes] could not read the checked and requested pages:", err);
    }
  };
  // Asked from this tab. The list of requested pages forgets a tweet when its
  // check ends, and a tweet the reader asked about once is not offered again.
  // A tweet is in here from the press on, so the button X draws anew while
  // the request is on its way cannot ask a second time.
  const pressed = new Set<string>();
  const wants = (tweet: TweetOnPage) => !hasNote(tweet.tweetId) && !pressed.has(tweet.tweetId) && !pageIsCovered(tweet.url, handled);

  const scan = () => {
    if (!ctx.isInvalid) syncCheckButtons(document, location.href, wants);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(scan, SCAN_DEBOUNCE_MS);
  });

  async function press(event: Event) {
    const target = event.composedPath()[0] as Element | undefined;
    const button = target?.nodeType === Node.ELEMENT_NODE ? target.closest<HTMLButtonElement>(BUTTON_SELECTOR) : null;
    if (!button) return;
    // A timeline row is itself a link to its tweet, which the press must not
    // follow.
    event.preventDefault();
    event.stopPropagation();
    const tweet = tweetAround(button, location.href);
    if (!tweet || pressed.has(tweet.tweetId)) return;
    pressed.add(tweet.tweetId);
    scan();
    let headline: string | null;
    try {
      headline = await checkPage(tweetPage(tweet), null);
    } catch (err) {
      console.warn("[common-notes] tweet check failed:", err);
      headline = FAILURE_HEADLINE;
    }
    // The background's progress card is the confirmation. A headline means
    // the check did not start, so the button comes back for another try.
    if (!headline) return;
    showInfoCard(ctx, headline);
    pressed.delete(tweet.tweetId);
    scan();
  }

  await readHandled();
  ctx.addEventListener(document, "click", (event) => void press(event), { capture: true });
  ctx.addEventListener(window, REQUEST_NOTES_CHANGED_EVENT as keyof WindowEventMap, () => void readHandled().then(scan));
  observer.observe(document.body, { childList: true, subtree: true });
  ctx.onInvalidated(() => {
    observer.disconnect();
    clearTimeout(timer);
    document.querySelectorAll(BUTTON_SELECTOR).forEach((button) => button.remove());
  });
  scan();
  return scan;
}
