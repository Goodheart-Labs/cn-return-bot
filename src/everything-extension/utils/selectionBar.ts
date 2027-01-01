import { findContainer } from "./articleContainer";
import { isForumPostPage } from "./creatorTarget";

export const SELECTION_ACTION_MESSAGE_TYPE = "cn-selection-action";

/** What the bar under selected words asks the background to do. */
export interface SelectionActionMessage {
  type: typeof SELECTION_ACTION_MESSAGE_TYPE;
  action: "write" | "check";
  selection: string;
}

/** Gap between the selected words and the bar. The round handles Android hangs
 *  under a selection are about 22px tall, and the bar must not cover them. */
const HANDLE_GAP = 30;
/** The bar stays this many pixels from the screen's edges. */
const EDGE_GAP = 8;

/** Where the bar goes, in pixels from the screen's top left corner: centred
 *  under the selected words, because the browser opens its own copy menu above
 *  them. A selection that reaches past the bottom of the screen gets the bar
 *  at the bottom edge. */
export function selectionBarSpot(
  selected: { left: number; right: number; bottom: number },
  bar: { width: number; height: number },
  screen: { width: number; height: number },
): { left: number; top: number } {
  const centred = (selected.left + selected.right) / 2 - bar.width / 2;
  return {
    left: Math.max(EDGE_GAP, Math.min(centred, screen.width - bar.width - EDGE_GAP)),
    top: Math.max(EDGE_GAP, Math.min(selected.bottom + HANDLE_GAP, screen.height - bar.height - EDGE_GAP)),
  };
}

/** Whether `container`, the element with the page's readable text, is an
 *  article. Our script also runs on sites that are apps, such as a chat, once
 *  one of their pages was checked. Selecting words to copy them there must not
 *  bring up our bar, unless the open page itself is one we have checked. */
export function isArticle(container: Element, pageUrl: string): boolean {
  return container.matches("article, .available-content") || isForumPostPage(pageUrl);
}

/** The selected words, when they lie in the page's readable text and not in
 *  something the reader is typing in. */
export function selectedWords(container: Element = findContainer()): { text: string; range: Range } | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const text = selection.toString().trim();
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  if (!text || !element || element.isContentEditable || !container.contains(element)) return null;
  return { text, range: range.cloneRange() };
}
