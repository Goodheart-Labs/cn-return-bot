import { createRoot, type Root } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ContentScriptContext } from "#imports";
import { fetchTweetNotes, type TweetNote } from "@cn/core/tweetNotes";
import { queryClient } from "@cn/features/query/queryClient";
import { PillPaletteFromSettings } from "../components/PillPaletteFromSettings";
import { TweetNotes } from "../components/TweetNotes";
import { createOverlayUi } from "./overlayUi";
import { isPageDark, observePageTheme } from "./pageTheme";
import { getNoteDisplay, onNoteDisplayChanged, X_NOTE_DISPLAY_SETTING } from "./settings";
import { tweetsIn } from "./tweets";

// X adds and removes tweets as the reader scrolls, and reuses their elements,
// so the page is read again after every change, a little later.
const SCAN_DEBOUNCE_MS = 250;
// A failed lookup is tried again when the tweet is next on the page, but not
// sooner than this.
const RETRY_AFTER_MS = 30_000;

/** How far the tweet's text column starts from the card's left edge, in
 *  pixels: the leftmost of the tweet's own runs of text (its author's name and
 *  its words) and its row of counts. In a timeline that is beside the avatar,
 *  on a tweet's own page the words run under it, full width. Null when none
 *  is laid out. */
function textIndent(article: Element, host: Element): number | null {
  let left = Infinity;
  for (const el of article.querySelectorAll("[dir], [role='group']")) {
    if (el.closest("article") !== article || host.contains(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) left = Math.min(left, rect.left);
  }
  if (left === Infinity) return null;
  const indent = Math.round(left - host.getBoundingClientRect().left);
  return indent >= 0 ? indent : null;
}

interface Card {
  tweetId: string;
  /** Null while the shadow root is being made. */
  mounted: { host: HTMLElement; container: HTMLElement; root: Root; remount: () => void; remove: () => void } | null;
}

/** Draws our notes under every tweet on the page that has one, for as long as
 *  the content script runs. `hasNote` answers from the list kept on the
 *  device, so only a tweet with a note is ever looked up. Returns the function
 *  that reads the page again, for when that list changed.
 *
 *  X draws a tweet anew whenever its counts change, which on a busy tweet is
 *  every few seconds, and the new drawing has none of our card. So a card
 *  belongs to its tweet, not to the element X drew, and it is moved into the
 *  tweet's newest element as soon as the old one leaves the page, before the
 *  browser paints. Building a fresh card each time is what made it blink. */
export async function mountTweetCards(ctx: ContentScriptContext, hasNote: (tweetId: string) => boolean): Promise<() => void> {
  const cards = new Map<string, Card>();
  /** The element each tweet on the page is drawn in, as of the last scan. */
  let articleOf = new Map<string, Element>();
  const notesOf = new Map<string, TweetNote[]>();
  const asked = new Map<string, number>();
  let [display, xDisplay] = await Promise.all([getNoteDisplay(), X_NOTE_DISPLAY_SETTING.get()]);

  const render = (card: Card) =>
    card.mounted?.root.render(
      <QueryClientProvider client={queryClient}>
        <PillPaletteFromSettings>
          <TweetNotes notes={notesOf.get(card.tweetId) ?? []} display={display} xDisplay={xDisplay} />
        </PillPaletteFromSettings>
      </QueryClientProvider>,
    );

  async function mount(tweetId: string) {
    const card: Card = { tweetId, mounted: null };
    cards.set(tweetId, card);
    // Inside the tweet's own element, at its end. X sizes a timeline row by
    // its tweet, so the row grows with the card and nothing overlaps.
    const ui = await createOverlayUi(ctx, {
      name: "common-notes-tweet",
      position: "inline",
      anchor: () => articleOf.get(tweetId),
      append: "last",
      // Runs again each time the card is moved into a tweet X drew anew. The
      // container and its React root stay the same, with the card in them.
      onMount(container, _shadow, host) {
        container.classList.add("cn-theme-root");
        const article = articleOf.get(tweetId);
        if (article) {
          container.classList.toggle("dark", isPageDark(article));
          const indent = textIndent(article, host);
          if (indent !== null) container.style.setProperty("--cn-tweet-indent", `${indent}px`);
        }
        card.mounted ??= { host, container, root: createRoot(container), remount: () => ui.mount(), remove: () => ui.remove() };
      },
      onRemove() {
        card.mounted?.root.unmount();
      },
    });
    // The tweet left the page meanwhile.
    if (cards.get(tweetId) !== card || !articleOf.has(tweetId)) {
      if (cards.get(tweetId) === card) cards.delete(tweetId);
      return;
    }
    ui.mount();
    render(card);
  }

  function drop(tweetId: string) {
    cards.get(tweetId)?.mounted?.remove();
    cards.delete(tweetId);
  }

  function lookUp(tweetIds: string[]) {
    const now = Date.now();
    for (const id of tweetIds) asked.set(id, now);
    fetchTweetNotes(tweetIds).then(
      (notes) => {
        for (const id of tweetIds) notesOf.set(id, notes.filter((note) => note.tweetId === id));
        scan();
      },
      (err) => {
        console.warn("[common-notes] tweet notes lookup failed:", err);
        // The page may not change again, so the next try does not wait for it.
        setTimeout(scan, RETRY_AFTER_MS + SCAN_DEBOUNCE_MS);
      },
    );
  }

  function scan() {
    if (ctx.isInvalid) return;
    // A tweet shown twice on one page, which is rare, gets its card under the
    // first.
    articleOf = new Map();
    for (const tweet of tweetsIn(document, location.href)) if (!articleOf.has(tweet.tweetId)) articleOf.set(tweet.tweetId, tweet.article);
    for (const tweetId of [...cards.keys()]) {
      if (!articleOf.has(tweetId) || !hasNote(tweetId)) drop(tweetId);
    }
    const missing = new Set<string>();
    for (const [tweetId, article] of articleOf) {
      if (!hasNote(tweetId)) continue;
      const notes = notesOf.get(tweetId);
      if (!notes) {
        if (Date.now() - (asked.get(tweetId) ?? 0) > RETRY_AFTER_MS) missing.add(tweetId);
        continue;
      }
      const card = cards.get(tweetId);
      if (!card) {
        if (notes.length) void mount(tweetId);
      } else if (card.mounted && card.mounted.host.parentElement !== article) {
        // X drew the tweet again, or our element went with the old drawing.
        card.mounted.remount();
      }
    }
    if (missing.size) lookUp([...missing]);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    // A card that X took off the page goes back at once. The observer runs
    // before the browser paints, so the reader never sees the gap.
    for (const card of cards.values()) {
      if (card.mounted && !card.mounted.host.isConnected) {
        scan();
        break;
      }
    }
    clearTimeout(timer);
    timer = setTimeout(scan, SCAN_DEBOUNCE_MS);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  const stopTheme = observePageTheme((dark) => {
    for (const card of cards.values()) card.mounted?.container.classList.toggle("dark", dark);
  });
  const rerenderAll = () => {
    for (const card of cards.values()) render(card);
  };
  const stopDisplay = onNoteDisplayChanged(() => {
    void getNoteDisplay().then((next) => {
      display = next;
      rerenderAll();
    });
  });
  const stopXDisplay = X_NOTE_DISPLAY_SETTING.onChanged(() => {
    void X_NOTE_DISPLAY_SETTING.get().then((next) => {
      xDisplay = next;
      rerenderAll();
    });
  });
  ctx.onInvalidated(() => {
    observer.disconnect();
    clearTimeout(timer);
    stopTheme();
    stopDisplay();
    stopXDisplay();
    for (const tweetId of [...cards.keys()]) drop(tweetId);
  });
  scan();

  return () => {
    // A tweet that was looked up before the list changed may have a note now.
    for (const [tweetId, notes] of notesOf) if (!notes.length) notesOf.delete(tweetId);
    asked.clear();
    scan();
  };
}
