import type { Plugin } from "vite";

/* The build writes /sitemap.xml, so a search engine can find every creator's
 * page. The site is one app that draws its links in the browser, and a crawler
 * that does not run it sees none of them. robots.txt names the file. */

const ORIGIN = "https://commonnotes.net";

/** The public pages that are the same in every build. */
const FIXED_PATHS = ["/", "/notes", "/notes/all", "/leaderboard", "/corrections", "/minisites", "/x-notewriter", "/privacy/", "/terms/"];

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The sitemap: the fixed pages, then one page per creator. */
export function sitemapXml(creatorSlugs: string[]): string {
  const paths = [...FIXED_PATHS, ...creatorSlugs.map((slug) => `/notes/${encodeURIComponent(slug)}`)];
  const urls = paths.map((path) => `  <url><loc>${escapeXml(ORIGIN + path)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

type ProjectRow = { id: string; slug: string; name: string };

/** The slug of every creator the website's overview lists, read page by page
 *  from the function that overview calls, so a creator without a visible note
 *  is left out here too. */
async function fetchCreatorSlugs(supabaseUrl: string, anonKey: string): Promise<string[]> {
  const slugs: string[] = [];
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
    slugs.push(...page.map((project) => project.slug));
    after = page.at(-1);
    if (!after) return slugs;
  }
}

/** Adds sitemap.xml to a build. A build that cannot read the creators still
 *  succeeds, without the file: a deploy matters more than the sitemap, and the
 *  next merge writes it again. */
export function sitemap(): Plugin {
  return {
    name: "sitemap",
    apply: "build",
    async generateBundle() {
      const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env;
      try {
        if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY) throw new Error("the Supabase variables are not in the environment");
        const slugs = await fetchCreatorSlugs(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY);
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(slugs) });
        this.info(`sitemap.xml lists ${slugs.length} creators`);
      } catch (error) {
        this.warn(`no sitemap.xml in this build: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
  };
}
