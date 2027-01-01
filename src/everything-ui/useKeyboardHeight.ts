import { useLayoutEffect, useSyncExternalStore, type RefObject } from "react";

/** A phone browser's own bars slide in and out as the page scrolls, which
 *  changes the visible height by up to about 100px. No keyboard is that low. */
const LOWEST_KEYBOARD_PX = 120;

/** How many pixels of the page the phone's on-screen keyboard covers, out of
 *  the layout viewport's height and what the reader sees of it. Zooming into
 *  the page makes the visible part smaller too, so that is taken out first. */
export function keyboardHeight(layoutHeight: number, visible: { height: number; scale: number }): number {
  const covered = Math.round(layoutHeight - visible.height * visible.scale);
  return covered < LOWEST_KEYBOARD_PX ? 0 : covered;
}

function subscribe(onChange: () => void): () => void {
  window.visualViewport?.addEventListener("resize", onChange);
  return () => window.visualViewport?.removeEventListener("resize", onChange);
}

/** The gap between a form and the keyboard under it. */
const FORM_GAP_PX = 12;

/** Scrolls the field the reader types in, and the buttons of its form, to where
 *  the keyboard does not cover them. */
function showFocusedForm(panel: HTMLElement, visible: VisualViewport) {
  // Inside a shadow root only the root itself knows which field has focus.
  const field = (panel.getRootNode() as Document | ShadowRoot).activeElement;
  if (!field || !panel.contains(field)) return;
  const form = field.closest("form") ?? field;
  form.scrollIntoView({ block: "nearest", behavior: "instant" });
  field.scrollIntoView({ block: "nearest", behavior: "instant" });
  // To the browser a form behind the keyboard is in view, so for a panel that
  // moves with the page the rest of the way is ours.
  const hidden = form.getBoundingClientRect().bottom + FORM_GAP_PX - (visible.offsetTop + visible.height);
  if (hidden > 1) window.scrollBy({ top: hidden, behavior: "instant" });
}

/** The height of the open on-screen keyboard, or 0. A phone browser lays the
 *  keyboard over the page without telling the page's layout. So a panel fixed
 *  to the screen has to leave this much room at the bottom. Whether the panel
 *  is fixed or moves with the page, the form the reader is filling in is
 *  scrolled into view once the keyboard is up. */
export function useKeyboardHeight(panel: RefObject<HTMLElement | null>): number {
  const height = useSyncExternalStore(
    subscribe,
    () => (window.visualViewport ? keyboardHeight(window.innerHeight, window.visualViewport) : 0),
    () => 0,
  );
  useLayoutEffect(() => {
    if (height && panel.current && window.visualViewport) showFocusedForm(panel.current, window.visualViewport);
  }, [height, panel]);
  return height;
}
