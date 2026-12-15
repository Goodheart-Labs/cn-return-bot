import type { Plugin } from "vite";
import { type CreatorPage, creatorPageHtml, creatorPath } from "./creatorPage";

/* The build writes /sitemap.xml, so a search engine can find every creator's
 * page. The site is one app that draws its links in the browser, and a crawler
 * that does not run it sees none of them. robots.txt names the file. The same
 * list of creators gives each creator's page its own HTML file (creatorPage.ts). */

const ORIGIN = "https://commonnotes.net";

/** The public pages that are the same in every build. */
const FIXED_PATHS = ["/", "/notes", "/notes/all", "/leaderboard", "/corrections", "/minisites", "/x-notewriter", "/privacy/", "/terms/"];

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The sitemap: the fixed pages, then one page per creator. */
export function sitemapXml(creatorSlugs: string[]): string {
  const paths = [...FIXED_PATHS, ...creatorSlugs.map(creatorPath)];
  const urls = paths.map((path) => `  <url><loc>${escapeXml(ORIGIN + path)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

type ProjectRow = CreatorPage & { id: string };

/** Every creator the website's overview lists, read page by page from the
 *  function that overview calls, so a creator without a visible note is left
 *  out here too. */
async function fetchCreators(supabaseUrl: string, anonKey: string): Promise<CreatorPage[]> {
  const creators: CreatorPage[] = [];
  let after: ProjectRow | undefined;
  for (;;) {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/everything_projects_page`, {
      method: "POST",
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_order: "name", p_after_name: after?.name, p_after_id: after?.id, p_limit: 100 }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`everything_projects_page answered ${response.status}`);
    const page = (await response.json()) as ProjectRow[];
    creators.push(...page);
    after = page.at(-1);
    if (!after) return creators;
  }
}

/** Adds sitemap.xml and the creators' pages to a build. A build that cannot
 *  read the creators still succeeds without them: every address then gets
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
          const creators = await fetchCreators(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY);
          this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(creators.map((creator) => creator.slug)) });
          const index = bundle["index.html"];
          if (index?.type !== "asset") throw new Error("the build has no index.html to make the creators' pages from");
          const indexHtml = index.source.toString();
          for (const creator of creators) {
            this.emitFile({ type: "asset", fileName: `notes/${creator.slug}.html`, source: creatorPageHtml(indexHtml, creator, ORIGIN) });
          }
          this.info(`sitemap.xml lists ${creators.length} creators, each with its own page`);
        } catch (error) {
          this.warn(`the sitemap or creators' pages are missing from this build: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
    },
  };
}
