import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "#imports";
import type { ContentScriptContext } from "#imports";
import { NoteStackIcon } from "@cn/ui/icons";
import { normalizePageUrl } from "@cn/core/pageUrls";
import { EventShield } from "../components/EventShield";
import { findContainer } from "./articleContainer";
import { getCoveredPageUrls, pageIsCovered } from "./coveredPages";
import { insideCommonNotesUi } from "./inertClick";
import { createOverlayUi } from "./overlayUi";
import { isArticle, SELECTION_ACTION_MESSAGE_TYPE, selectedWords, selectionBarSpot, type SelectionActionMessage } from "./selectionBar";

/** A selection changes with every word while the reader drags its handles. The
 *  bar appears once it has rested this long. */
const SETTLE_MS = 250;

const ACTIONS = [
  { action: "write", label: "Write note" },
  { action: "check", label: "Check this" },
] as const;

function SelectionBar({ range, onAction }: { range: Range; onAction: (action: SelectionActionMessage["action"]) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      if (!bar.current) return;
      const screen = { width: document.documentElement.clientWidth, height: window.innerHeight };
      setSpot(selectionBarSpot(range.getBoundingClientRect(), bar.current.getBoundingClientRect(), screen));
    };
    place();
    // Captured, because some pages scroll an inner element.
    const options = { capture: true, passive: true };
    document.addEventListener("scroll", place, options);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("scroll", place, options);
      window.removeEventListener("resize", place);
    };
  }, [range]);
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label="Common Notes, actions on the selected words"
      style={{ position: "fixed", zIndex: 2147483000, ...(spot ?? { visibility: "hidden" }) }}
      className="flex w-max items-center gap-0.5 rounded-control bg-inverse p-1 text-on-inverse shadow-floating"
    >
      <span className="mx-1.5 shrink-0"><NoteStackIcon /></span>
      {ACTIONS.map(({ action, label }) => (
        <button
          key={action}
          type="button"
          // The press itself must not clear the selection it is about to use.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onAction(action)}
          className="min-h-10 rounded-control px-3 text-sm font-semibold active:bg-white/20"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Shows a small bar with "Write note" and "Check this" under words selected
 *  with a finger. With a mouse the right-click menu offers both, but a phone's
 *  menu over selected words has no entries of extensions. The bar hands the
 *  words to the background, which goes on as if its menu entry was picked. */
export function installSelectionBar(ctx: ContentScriptContext): void {
  let byFinger = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hide: (() => void) | null = null;
  let shownFor: string | null = null;
  const clear = () => {
    hide?.();
    hide = null;
    shownFor = null;
  };

  async function pageTakesNotes(container: Element): Promise<boolean> {
    if (isArticle(container, location.href)) return true;
    const covered = await getCoveredPageUrls();
    return !!covered && pageIsCovered(normalizePageUrl(location.href, document), covered);
  }

  async function show() {
    const container = findContainer();
    const words = selectedWords(container);
    if (!words) return clear();
    if (words.text === shownFor || !(await pageTakesNotes(container)) || ctx.isInvalid) return;
    clear();
    shownFor = words.text;
    const ui = await createOverlayUi(ctx, {
      name: "common-notes-selection",
      position: "inline",
      anchor: "body",
      onMount(host) {
        host.classList.add("cn-theme-root");
        const root = createRoot(host);
        root.render(
          <EventShield>
            <SelectionBar
              range={words.range}
              onAction={(action) => {
                clear();
                document.getSelection()?.removeAllRanges();
                void browser.runtime.sendMessage({ type: SELECTION_ACTION_MESSAGE_TYPE, action, selection: words.text } satisfies SelectionActionMessage);
              }}
            />
          </EventShield>,
        );
        return root;
      },
      onRemove: (root) => root?.unmount(),
    });
    // The selection changed again while the bar was being made.
    if (shownFor !== words.text) return;
    ui.mount();
    hide = () => ui.remove();
  }

  ctx.addEventListener(document, "pointerdown", (e) => { byFinger = e.pointerType !== "mouse" && !insideCommonNotesUi(e); }, { capture: true });
  ctx.addEventListener(document, "selectionchange", () => {
    clearTimeout(timer);
    if (!byFinger) return;
    if (document.getSelection()?.isCollapsed) return clear();
    timer = setTimeout(() => void show(), SETTLE_MS);
  });
  ctx.onInvalidated(() => {
    clearTimeout(timer);
    clear();
  });
}
