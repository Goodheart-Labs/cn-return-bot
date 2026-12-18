import { useEffect } from "react";
import type { Route } from "./routing";

/** The homepage's title, which index.html also carries. */
export const SITE_TITLE = "Common Notes: Community Notes 4 Everything";

const titled = (page: string) => `${page} · Common Notes`;

/** The title of the list of creators. */
export const CREATORS_TITLE = titled("Creators");

/** The title of a creator's page. */
export const projectTitle = (name: string) => titled(`Notes on ${name}`);

/** The title of the page of one post's notes. */
export const itemTitle = (title: string, creator: string) => titled(`Notes on “${title}” · ${creator}`);

/** The tab title of a route, so that tabs, bookmarks and search results name
 *  the page and not only the site. Null for a creator's or a post's page, which
 *  sets its own title once the names have loaded. */
export function routeTitle(route: Route): string | null {
  switch (route.view) {
    case "notes": return route.project ? null : CREATORS_TITLE;
    case "allNotes": return titled("All notes");
    case "leaderboard": return titled("Leaderboard");
    case "corrections": return titled("Corrections");
    case "minisites": return route.slug ? SITE_TITLE : titled("Minisites");
    default: return SITE_TITLE;
  }
}

/** Sets the tab title. Null leaves it alone. */
export function usePageTitle(title: string | null) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
