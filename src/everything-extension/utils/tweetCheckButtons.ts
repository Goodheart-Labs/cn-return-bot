import { NOTE_STACK_GLYPH_PATH } from "@cn/ui/icons";
import { tweetsIn, type TweetOnPage } from "./tweets";

// A small button on every tweet we have no note on, beside the tweet's More
// button, that asks for a check with one press. The More menu's "Check this
// post" row does the same, but a reader has to open the menu to learn that it
// exists: in the first 40 hours of 0.7.0, 3 of 411 devices pressed it, and
// the tweets they asked about drew nearly every view the x.com cards had.
//
// The button lives in X's own DOM, as the menu rows do, because it has to sit
// in the tweet's header. X draws a tweet anew whenever its counts change, so
// the page is read again after every change and a missing button is put back.

const BUTTON_ATTRIBUTE = "data-cn-check-tweet";
export const BUTTON_SELECTOR = `[${BUTTON_ATTRIBUTE}]`;
// The More button is the first of a tweet's three menu buttons (xMenuRows.ts).
const MENU_BUTTON = 'button[aria-haspopup="menu"]';
const LABEL = "Check this post with Common Notes";
const SVG_NS = "http://www.w3.org/2000/svg";

function createButton(document: Document): HTMLElement {
  const button = document.createElement("button");
  button.setAttribute("type", "button");
  button.setAttribute(BUTTON_ATTRIBUTE, "");
  button.setAttribute("aria-label", LABEL);
  button.setAttribute("title", LABEL);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", NOTE_STACK_GLYPH_PATH);
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  button.append(svg);
  return button;
}

/** Gives every tweet under `root` that `wants` one a check button, just
 *  before its More button, and takes the button off every other tweet. X
 *  reuses a tweet's element for another tweet, so a button says nothing about
 *  which tweet it is on: the press reads that off the page. */
export function syncCheckButtons(root: ParentNode, pageUrl: string, wants: (tweet: TweetOnPage) => boolean): void {
  for (const tweet of tweetsIn(root, pageUrl)) {
    const own = (element: Element) => element.closest("article") === tweet.article;
    const existing = [...tweet.article.querySelectorAll(BUTTON_SELECTOR)].filter(own);
    const more = [...tweet.article.querySelectorAll(MENU_BUTTON)].find(own);
    if (!more || !wants(tweet)) {
      for (const button of existing) button.remove();
      continue;
    }
    if (existing.length === 1 && existing[0]!.nextElementSibling === more) continue;
    for (const button of existing) button.remove();
    more.before(createButton(more.ownerDocument));
  }
}
