import { createRoot, type Root } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ContentScriptContext } from "#imports";
import { fetchTweetNotes, type TweetNote } from "@cn/core/tweetNotes";
import { queryClient } from "@cn/features/query/queryClient";
import { PillPaletteFromSettings } from "../components/PillPaletteFromSettings";
import { TweetNotes } from "../components/TweetNotes";
import { createOverlayUi } from "./overlayUi";
import { isPageDark, observePageTheme } from "./pageTheme";
import { getNoteDisplay, onNoteDisplayChanged, type NoteDisplaySettings } from "./settings";
import { tweetsIn } from "./tweets";

// X adds and removes tweets as the reader scrolls, and reuses their elements,
// so the page is read again after every change, a little later.
const SCAN_DEBOUNCE_MS = 250;
// A failed lookup is tried again when the tweet is next on the page, but not
// sooner than this.
const RETRY_AFTER_MS = 30_000;

interface Card {
  tweetId: string;
  /** Null while the shadow root is being made. */
  mounted: { container: HTMLElement; root: Root; remount: () => void; remove: () => void } | null;
}

/** Draws our notes under every tweet on the page that has one, for as long as
 *  the content script runs. `hasNote` answers from the list kept on the
 *  device, so only a tweet with a note is ever looked up. Returns the function
 *  that reads the page again, for when that list changed. */
export async function mountTweetCards(ctx: ContentScriptContext, hasNote: (tweetId: string) => boolean): Promise<() => void> {
  const cards = new Map<Element, Card>();
  const notesOf = new Map<string, TweetNote[]>();
  const asked = new Map<string, number>();
  let display: NoteDisplaySettings = await getNoteDisplay();

  const render = (card: Card) =>
    card.mounted?.root.render(
      <QueryClientProvider client={queryClient}>
        <PillPaletteFromSettings>
          <TweetNotes notes={notesOf.get(card.tweetId) ?? []} display={display} />
        </PillPaletteFromSettings>
      </QueryClientProvider>,
    );

  async function mount(article: Element, tweetId: string) {
    const card: Card = { tweetId, mounted: null };
    cards.set(article, card);
    // Inside the tweet's own element, at its end. X sizes a timeline row by
    // its tweet, so the row grows with the card and nothing overlaps.
    const ui = await createOverlayUi(ctx, {
      name: "common-notes-tweet",
      position: "inline",
      anchor: article,
      append: "last",
      // Runs again each time the card is put back into a tweet X drew anew.
      // The container and its React root stay the same, with the card in them.
      onMount(container) {
        container.classList.add("cn-theme-root");
        container.classList.toggle("dark", isPageDark(article));
        card.mounted ??= { container, root: createRoot(container), remount: () => ui.mount(), remove: () => ui.remove() };
      },
      onRemove() {
        card.mounted?.root.unmount();
      },
    });
    // The tweet left the page, or its element became another tweet, meanwhile.
    if (cards.get(article) !== card) return;
    ui.mount();
    render(card);
  }

  function drop(article: Element) {
    cards.get(article)?.mounted?.remove();
    cards.delete(article);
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
    const onPage = new Map(tweetsIn(document, location.href).map((tweet) => [tweet.article, tweet.tweetId]));
    for (const [article, card] of cards) {
      if (onPage.get(article) !== card.tweetId || !hasNote(card.tweetId)) drop(article);
    }
    const missing = new Set<string>();
    for (const [article, tweetId] of onPage) {
      if (!hasNote(tweetId)) continue;
      const notes = notesOf.get(tweetId);
      if (!notes) {
        if (Date.now() - (asked.get(tweetId) ?? 0) > RETRY_AFTER_MS) missing.add(tweetId);
        continue;
      }
      const card = cards.get(article);
      if (!card) {
        if (notes.length) void mount(article, tweetId);
      } else if (card.mounted && !card.mounted.container.isConnected) {
        // X drew the tweet again and our element went with the old drawing.
        card.mounted.remount();
      }
    }
    if (missing.size) lookUp([...missing]);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const scanSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(scan, SCAN_DEBOUNCE_MS);
  };
  const observer = new MutationObserver(scanSoon);
  observer.observe(document.body, { childList: true, subtree: true });
  const stopTheme = observePageTheme((dark) => {
    for (const card of cards.values()) card.mounted?.container.classList.toggle("dark", dark);
  });
  const stopDisplay = onNoteDisplayChanged(() => {
    void getNoteDisplay().then((next) => {
      display = next;
      for (const card of cards.values()) render(card);
    });
  });
  ctx.onInvalidated(() => {
    observer.disconnect();
    clearTimeout(timer);
    stopTheme();
    stopDisplay();
    for (const article of [...cards.keys()]) drop(article);
  });
  scan();

  return () => {
    // A tweet that was looked up before the list changed may have a note now.
    for (const [tweetId, notes] of notesOf) if (!notes.length) notesOf.delete(tweetId);
    asked.clear();
    scan();
  };
}
