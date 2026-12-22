import type { Plugin } from "vite";
import { type CreatorPage, creatorPageHtml, creatorPath, type ItemPage, itemPageHtml, itemPath } from "./notesPage";

/* The build writes /sitemap.xml, so a search engine can find the page of every
 * creator and of every post with notes. The site is one app that draws its
 * links in the browser, and a crawler that does not run it sees none of them.
 * robots.txt names the file. The same lists give each of those pages its own
 * HTML file (notesPage.ts). */

const ORIGIN = "https://commonnotes.net";

/** The public pages that are the same in every build. */
const FIXED_PATHS = ["/", "/notes", "/notes/all", "/leaderboard", "/corrections", "/minisites", "/x-notewriter", "/privacy/", "/terms/"];

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Cloudflare Pages takes at most 20,000 files from a free plan and refuses the
 *  whole deploy above that. The creators and the app itself need about 1,000. */
const MAX_ITEM_PAGES = 15_000;

/** The sitemap: the fixed pages, then every creator's page and every post's. */
export function sitemapXml(notesPaths: string[]): string {
  const paths = [...FIXED_PATHS, ...notesPaths];
  const urls = paths.map((path) => `  <url><loc>${escapeXml(ORIGIN + path)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

type Backend = { url: string; anonKey: string };

async function readJson<T>({ url, anonKey }: Backend, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${path.split("?")[0]} answered ${response.status}`);
  return (await response.json()) as T;
}

type ProjectRow = CreatorPage & { id: string };

/** Every creator the website's overview lists, read page by page from the
 *  function that overview calls, so a creator without a visible note is left
 *  out here too. */
async function fetchCreators(backend: Backend): Promise<CreatorPage[]> {
  const creators: CreatorPage[] = [];
  let after: ProjectRow | undefined;
  for (;;) {
    const body = JSON.stringify({ p_order: "name", p_after_name: after?.name, p_after_id: after?.id, p_limit: 100 });
    const page = await readJson<ProjectRow[]>(backend, "rpc/everything_projects_page", { method: "POST", body });
    creators.push(...page);
    after = page.at(-1);
    if (!after) return creators;
  }
}

type NoteRow = { note: string; feed_band: string | null; p_helpful: number | null; author_id: string | null; author_name: string | null };
export type ItemRow = { id: string; title: string | null; created_at: string; project: { slug: string; name: string }; claims: { context_quote?: string | null; notes: NoteRow[] }[] };

const ITEM_SELECT = "id,title,created_at,project:everything_projects!inner(slug,name),claims:everything_claims!inner(context_quote,notes:everything_notes!inner(note,feed_band,p_helpful,author_id,author_name))";

/** The page's HTML carries at most this many notes; the app shows the rest. */
const MAX_PAGE_NOTES = 20;

/** What a note's card says of it: who wrote it, and how readers rate it so
 *  far. The page's text and its link preview say the same (CN-040). */
const noteLabel = ({ author_id, author_name, feed_band }: NoteRow): string =>
  `${author_id ? `By ${author_name ?? "anonymous"}` : "Written by AI"}. ${feed_band === "helpful" ? "Currently rated helpful" : "Needs more ratings"}.`;

/** A post's page. The note it quotes is the one most likely to be rated
 *  helpful, and never one that is rated not helpful or whose passage changed.
 *  Its HTML carries the same notes, the most likely to help first, each with
 *  the passage it was written about. */
export function itemPage({ id, title, project, claims }: ItemRow): ItemPage {
  const notes = claims.flatMap((claim) => claim.notes.map((note) => ({ ...note, quote: claim.context_quote || null })));
  const quotable = notes.filter((note) => note.feed_band !== "not_helpful" && note.feed_band !== "stale").sort((a, b) => (b.p_helpful ?? 0) - (a.p_helpful ?? 0));
  const pageNotes = quotable.slice(0, MAX_PAGE_NOTES).map((note) => ({ quote: note.quote, note: note.note, label: noteLabel(note) }));
  return { id, title: title || "Untitled", creator: project, noteCount: notes.length, bestNote: pageNotes[0] ?? null, notes: pageNotes };
}

/** Every post with a visible note, the newest first. Anonymous readers cannot
 *  read a hidden note, so the inner joins leave out a post that has no other. */
async function fetchItems(backend: Backend): Promise<ItemPage[]> {
  const rows: ItemRow[] = [];
  for (;;) {
    const after = rows.at(-1);
    const query = new URLSearchParams({ select: ITEM_SELECT, order: "id", limit: "250", ...(after && { id: `gt.${after.id}` }) });
    const page = await readJson<ItemRow[]>(backend, `everything_items?${query}`);
    if (page.length === 0) break;
    rows.push(...page);
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, MAX_ITEM_PAGES).map(itemPage);
}

/** Adds sitemap.xml and the creators' and posts' pages to a build. A build that
 *  cannot read them still succeeds without them: every address then gets
 *  index.html, and the next merge writes them again. */
export function sitemap(): Plugin {
  return {
    name: "sitemap",
    apply: "build",
    generateBundle: {
      // After Vite has put index.html, with the built file names, in the bundle.
      order: "post",
      async handler(_options, bundle) {
        const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env;
        try {
          if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY) throw new Error("the Supabase variables are not in the environment");
          const index = bundle["index.html"];
          if (index?.type !== "asset") throw new Error("the build has no index.html to make the pages from");
          const indexHtml = index.source.toString();
          const backend = { url: VITE_SUPABASE_URL, anonKey: VITE_SUPABASE_ANON_KEY };
          const creators = await fetchCreators(backend);
          // The posts take a far bigger read than the creators, so its failure
          // must not cost the creators their pages.
          const items = await fetchItems(backend).catch((error: unknown) => {
            this.warn(`the posts' pages are missing from this build: ${String(error)}`);
            return [];
          });
          this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml([...creators.map((creator) => creatorPath(creator.slug)), ...items.map(itemPath)]) });
          for (const creator of creators) {
            this.emitFile({ type: "asset", fileName: `notes/${creator.slug}.html`, source: creatorPageHtml(indexHtml, creator, ORIGIN) });
          }
          for (const item of items) {
            this.emitFile({ type: "asset", fileName: `notes/${item.creator.slug}/${item.id}.html`, source: itemPageHtml(indexHtml, item, ORIGIN) });
          }
          this.info(`sitemap.xml lists ${creators.length} creators and ${items.length} posts, each with its own page`);
        } catch (error) {
          this.warn(`the sitemap, or the creators' and posts' pages, are missing from this build: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
    },
  };
}
