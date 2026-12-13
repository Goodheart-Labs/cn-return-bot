/** The part of a DOM change record that decides whether our notes need to be
 *  placed again. MutationRecord is a browser type, the record a
 *  MutationObserver hands to its callback for each change it saw. */
export type PageChange = Pick<MutationRecord, "target" | "addedNodes" | "removedNodes">;

const STYLESHEET_SELECTOR = "style, link[rel~='stylesheet']";

const addedOrRemoved = ({ addedNodes, removedNodes }: PageChange): Node[] => [...Array.from(addedNodes), ...Array.from(removedNodes)];

/** Whether a batch of page changes can move the passages our notes are placed
 *  on, or change the page's colours. Only then do the notes need to be placed
 *  again. A change elsewhere on the page cannot do either. An example is a
 *  player in the sidebar that updates its clock every second. Before this check,
 *  every such tick placed all notes again (GOO-939).
 *  `container` is the article element as the page has it now, and
 *  `placedIn` is the one the notes were last placed in. */
export function pageChangesMoveNotes(changes: readonly PageChange[], container: Element, placedIn: Element | null): boolean {
  if (container !== placedIn) return true;
  return changes.some((change) => changesArticle(change, container) || changesStylesheet(change));
}

/** A change inside the article, or one that moves the whole article to
 *  another place in the page. A move keeps the element but can change its
 *  width and so where every passage sits. */
function changesArticle(change: PageChange, container: Element): boolean {
  return container.contains(change.target) || addedOrRemoved(change).some((node) => node.contains(container));
}

/** A stylesheet that was added, removed or edited, anywhere in the page. Some
 *  sites switch to dark mode by swapping a stylesheet, and placing the notes
 *  again is also what updates their colours. */
function changesStylesheet(change: PageChange): boolean {
  const { target } = change;
  const targetElement = target.nodeType === target.ELEMENT_NODE ? (target as Element) : target.parentElement;
  if (targetElement?.closest(STYLESHEET_SELECTOR)) return true;
  return addedOrRemoved(change).some(
    (node) => node.nodeType === node.ELEMENT_NODE && ((node as Element).matches(STYLESHEET_SELECTOR) || (node as Element).querySelector(STYLESHEET_SELECTOR) !== null),
  );
}
