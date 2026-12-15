// An article with less than this share of the main content's text is a teaser,
// a comment or a card, and not what the page is about.
const MAIN_ARTICLE_SHARE = 0.5;

const textLength = (el: Element): number => el.textContent?.length ?? 0;

/** Finds the element that holds the page's readable text. On Substack that is
 *  the article body. On any other page it is the article element that holds
 *  most of the page's main content, then main, then the body.
 *
 *  The first article element is often something else. On an EA Forum post every
 *  article element is a card of another post, and on NPR the first one is an
 *  entry of the audio player. Until 2026-12-15 we took the first, so those
 *  pages showed no notes. */
export function findContainer(doc: Document = document): Element {
  const substack = doc.querySelector("article .available-content");
  if (substack) return substack;
  const main = doc.querySelector("main") ?? doc.body;
  let longest: Element | null = null;
  let length = 0;
  for (const article of doc.querySelectorAll("article")) {
    // An article inside another one is part of it and never longer.
    if (article.parentElement?.closest("article")) continue;
    const own = textLength(article);
    if (own > length) [longest, length] = [article, own];
  }
  return longest && length >= textLength(main) * MAIN_ARTICLE_SHARE ? longest : main;
}
