import { extractYoutubeVideoId } from "./pageUrls";

/* Which pages Common Notes can check at all. A check needs one fixed piece of
 * writing: a post, a video, an article. Front pages, feeds, inboxes, profiles,
 * searches and chats change with every visit or belong to one reader. A check
 * of such a page is wasted, and its item row made the extension draw a
 * "checked" badge on every link to it, such as YouTube's own logo.
 *
 * On the platforms whose addresses we know, only a post or video page passes.
 * A few hosts never pass at all. Every other site passes, because we cannot
 * tell its posts from its front page by the address alone, and many single
 * page sites, such as ai-2027.com, are checkable at their root.
 *
 * The database has a copy of this rule, `everything_page_checkable` in
 * migration 222, which refuses note requests and items for other pages. The
 * migration's verify file lists example addresses with the expected answer,
 * and checkablePages.sql.test.ts checks this function against the same list.
 * So a change here fails that test until the SQL copy changes too. */

/** Hosts we never check, together with all their subdomains: our own site,
 *  the reader's own machine, chat apps, search engines and extension stores.
 *  `google.` matches every Google country domain and every Google app. */
const NEVER_CHECKED_HOST =
  /(^|\.)(commonnotes\.net|localhost|local|chatgpt\.com|chat\.openai\.com|bing\.com|duckduckgo\.com|ecosia\.org|startpage\.com|search\.brave\.com|addons\.mozilla\.org|apps\.apple\.com)$|(^|\.)google\.[a-z.]+$|^127\.|^0\.0\.0\.0$|^\[/;

/** On claude.ai only a published artifact is a page others read. Everything
 *  else there is the reader's own chats. */
const CLAUDE_HOST = /(^|\.)claude\.ai$/;
const CLAUDE_PUBLISHED_PATH = /^\/(artifact|public)\//;

const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtu\.be)$/;

const X_HOST = /(^|\.)(x\.com|twitter\.com)$/;
const X_POST_PATH = /^\/[^/]+\/status\/\d+/;

/** substack.com itself, not a publication's subdomain. It shows a post to a
 *  signed-in reader as /home/post/p-<id>, /inbox/post/<id> or /@author/p-<id>,
 *  and a Substack note as /@author/note/c-<id>. Everything else there is the
 *  reader's feed, inbox, profile pages or settings. */
const SUBSTACK_APP_HOST = /^(www\.)?substack\.com$/;
const SUBSTACK_APP_POST_PATH = /^\/(home\/post\/p-\d+|inbox\/post\/\d+|@[^/]+\/(p-\d+|note\/c-\d+))/;

/** A publication on a *.substack.com host has its posts under /p/. Substack's
 *  link shortener open.substack.com puts /pub/<publication> in front. */
const SUBSTACK_PUBLICATION_HOST = /\.substack\.com$/;
const SUBSTACK_PUBLICATION_POST_PATH = /^(\/pub\/[^/]+)?\/p\/[^/]+/;

/** LessWrong, the Alignment Forum and the EA Forum. A post lives under
 *  /posts/, a post inside a sequence or a group under /s/<id>/p/ or /g/<id>/p/,
 *  and an event under /events/. The walk adds events, because the forums list
 *  them among the newest posts. */
const FORUM_HOST = /^(www\.)?(lesswrong\.com|alignmentforum\.org|forum\.effectivealtruism\.org)$/;
const FORUM_POST_PATH = /^\/(posts|events)\/[^/]+|^\/[sg]\/[^/]+\/p\/[^/]+/;

/** Whether Common Notes can check the page at this address. */
export function isCheckablePage(pageUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname;
  const path = url.pathname;
  if (NEVER_CHECKED_HOST.test(host)) return false;
  if (CLAUDE_HOST.test(host)) return CLAUDE_PUBLISHED_PATH.test(path);
  if (YOUTUBE_HOST.test(host)) return extractYoutubeVideoId(pageUrl) !== null;
  if (X_HOST.test(host)) return X_POST_PATH.test(path);
  if (SUBSTACK_APP_HOST.test(host)) return SUBSTACK_APP_POST_PATH.test(path);
  if (SUBSTACK_PUBLICATION_HOST.test(host)) return SUBSTACK_PUBLICATION_POST_PATH.test(path);
  if (FORUM_HOST.test(host)) return FORUM_POST_PATH.test(path);
  return true;
}
