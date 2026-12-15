import { projectTitle } from "./src/lib/pageTitle";

/* The build writes one HTML file per creator, notes/<slug>.html, which the host
 * serves at /notes/<slug>. It is index.html with the creator's own title,
 * description and link preview. Without it every address carries the home
 * page's, and a search engine or a chat app that does not run the app cannot
 * tell the pages apart. */

export type CreatorPage = { slug: string; name: string; note_count: number };

export const creatorPath = (slug: string) => `/notes/${encodeURIComponent(slug)}`;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** index.html as the page of one creator. Throws when index.html no longer has
 *  a tag this replaces, so that a rewording there cannot go unnoticed. */
export function creatorPageHtml(indexHtml: string, creator: CreatorPage, origin: string): string {
  const title = escapeHtml(projectTitle(creator.name));
  const notes = creator.note_count === 1 ? "1 note that adds" : `${creator.note_count} notes that add`;
  const description = escapeHtml(`${notes} context to claims in ${creator.name}. Read and rate them on Common Notes.`);
  const address = escapeHtml(origin + creatorPath(creator.slug));
  const swap = (html: string, tag: RegExp, replacement: string) => {
    if (!tag.test(html)) throw new Error(`index.html has no ${tag.source}`);
    return html.replace(tag, () => replacement);
  };
  let html = swap(indexHtml, /<title>[^<]*<\/title>/, `<title>${title}</title>\n  <link rel="canonical" href="${address}" />\n  <meta property="og:url" content="${address}" />`);
  html = swap(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${description}" />`);
  html = swap(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" />`);
  return swap(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${description}" />`);
}
