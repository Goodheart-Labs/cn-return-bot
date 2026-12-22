import { itemTitle, projectTitle } from "./src/lib/pageTitle";

/* The build writes one HTML file per creator, notes/<slug>.html, and one per
 * post with notes, notes/<slug>/<post id>.html. The host serves them at the
 * same address without ".html". Each is index.html with the page's own title,
 * description and link preview. Without it every address carries the home
 * page's, and a search engine or a chat app that does not run the app cannot
 * tell the pages apart. */

export type CreatorPage = { slug: string; name: string; note_count: number };

/** One post, video or page with notes, and the note the crowd rates best. */
export type ItemPage = { id: string; title: string; creator: { slug: string; name: string }; noteCount: number; bestNote: PageNote | null; notes: PageNote[] };

/** A note as the page's HTML carries it: the passage it is about, its text,
 *  and the label its card shows, such as "Written by AI. Needs more ratings." */
export type PageNote = { quote: string | null; note: string; label: string };

export const creatorPath = (slug: string) => `/notes/${encodeURIComponent(slug)}`;
export const itemPath = (item: ItemPage) => `${creatorPath(item.creator.slug)}/${item.id}`;

/** Search results show about 160 characters of a description, link previews
 *  a little more. */
const MAX_NOTE_CHARS = 200;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The text on one line, cut at a word when it is too long. */
function shorten(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= MAX_NOTE_CHARS ? line : `${line.slice(0, MAX_NOTE_CHARS).replace(/\s+\S*$/, "")}…`;
}

/** index.html as another page. Throws when index.html no longer has a tag this
 *  replaces, so that a rewording there cannot go unnoticed. */
function pageHtml(indexHtml: string, page: { title: string; description: string; address: string }): string {
  const [title, description, address] = [page.title, page.description, page.address].map(escapeHtml);
  const swap = (html: string, tag: RegExp, replacement: string) => {
    if (!tag.test(html)) throw new Error(`index.html has no ${tag.source}`);
    return html.replace(tag, () => replacement);
  };
  let html = swap(indexHtml, /<title>[^<]*<\/title>/, `<title>${title}</title>\n  <link rel="canonical" href="${address}" />\n  <meta property="og:url" content="${address}" />`);
  html = swap(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${description}" />`);
  html = swap(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" />`);
  return swap(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${description}" />`);
}

export function creatorPageHtml(indexHtml: string, creator: CreatorPage, origin: string): string {
  const notes = creator.note_count === 1 ? "1 note that adds" : `${creator.note_count} notes that add`;
  return pageHtml(indexHtml, {
    title: projectTitle(creator.name),
    description: `${notes} context to claims in ${creator.name}. Read and rate them on Common Notes.`,
    address: origin + creatorPath(creator.slug),
  });
}

/** The post's notes as plain HTML inside the element the app draws in. The app
 *  replaces it when it starts, so a reader sees it for a moment at most. A
 *  search engine or a chat app that does not run the app reads the notes
 *  here; without it the page's body is empty to them. */
function notesHtml(item: ItemPage, heading: string): string {
  const notes = item.notes.map(({ quote, note, label }) => `<article>${quote ? `<blockquote>${escapeHtml(quote)}</blockquote>` : ""}<p>${escapeHtml(note)}</p><p><small>${escapeHtml(label)}</small></p></article>`);
  return `<main style="max-width:42rem;margin:0 auto;padding:6rem 1.5rem"><h1>${escapeHtml(heading)}</h1>${notes.join("")}</main>`;
}

export function itemPageHtml(indexHtml: string, item: ItemPage, origin: string): string {
  const notes = item.noteCount === 1 ? "1 note" : `${item.noteCount} notes`;
  const root = '<div id="root">';
  if (!indexHtml.includes(`${root}</div>`)) throw new Error("index.html has no empty root element");
  const withNotes = item.notes.length === 0 ? indexHtml : indexHtml.replace(`${root}</div>`, () => `${root}${notesHtml(item, `Notes on “${item.title}” by ${item.creator.name}`)}</div>`);
  return pageHtml(withNotes, {
    title: itemTitle(item.title, item.creator.name),
    description: item.bestNote ? `${notes} on Common Notes. ${item.bestNote.label} ${shorten(item.bestNote.note)}` : `${notes} on claims made here. Read and rate them on Common Notes.`,
    address: origin + itemPath(item),
  });
}
