import { extractYoutubeVideoId } from "./pageUrls";

/* Which pages Common Notes refuses to check. Front pages, feeds, inboxes,
 * profiles, searches and chats change with every visit or belong to one
 * reader. A check of such a page is wasted, and its item row made the
 * extension draw a "checked" badge on every link to it, such as YouTube's own
 * logo. But the rule can only refuse such pages where it recognizes them.
 *
 * On YouTube, X, substack.com and the three forums we know the addresses of
 * posts and videos, so only those pass there. A few hosts never pass at all.
 * Every other site passes with every page, its front page included, because
 * we cannot tell its posts from its front page by the address alone, and many
 * single page sites, such as ai-2027.com, are checkable at their root.
 *
 * The database has a copy of this rule, `everything_page_checkable`, last
 * changed in migration 223. It refuses note requests and items for other
 * pages. That migration's verify file lists example addresses with the
 * expected answer, and checkablePages.sql.test.ts checks this function against
 * the same list. So a change here fails that test until the SQL copy changes
 * too, in a new migration whose verify file the test then reads. */

/** Hosts we never check, together with all their subdomains: our own site,
 *  the reader's own machine, chat apps, search engines and extension stores.
 *  `google.` matches every Google country domain and every Google app, except
 *  a Google Doc, which GOOGLE_DOC_PATH lets through first. */
const NEVER_CHECKED_HOST =
  /(^|\.)(commonnotes\.net|localhost|local|chatgpt\.com|chat\.openai\.com|bing\.com|duckduckgo\.com|ecosia\.org|startpage\.com|search\.brave\.com|addons\.mozilla\.org|apps\.apple\.com)$|(^|\.)google\.[a-z.]+$|^127\.|^0\.0\.0\.0$|^\[/;

/** On claude.ai only a published artifact is a page others read. Everything
 *  else there is the reader's own chats. */
/** A Google Doc is one piece of writing that people pass around, whether it is
 *  opened for editing, for viewing or as a published page. A reader signed in
 *  to several Google accounts sees /document/u/<n>/d/<id>. Sheets, slides,
 *  forms and the rest of docs.google.com are not checked. */
const GOOGLE_DOCS_HOST = "docs.google.com";
const GOOGLE_DOC_PATH = /^\/document\/(u\/\d+\/)?d\/[^/]+/;

const CLAUDE_HOST = /(^|\.)claude\.ai$/;
const CLAUDE_PUBLISHED_PATH = /^\/(artifact|public)\//;

const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtu\.be)$/;

const X_HOST = /(^|\.)(x\.com|twitter\.com)$/;
/** A post is /<handle>/status/<id>. A long-form X Article is
 *  /<handle>/article/<id> or /i/article/<id>. */
const X_POST_PATH = /^\/[^/]+\/(status|article)\/\d+/;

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
 *  them among the newest posts. LessWrong also shows the posts of its three
 *  book collections under their own names: /rationality/<slug> for the
 *  Sequences, /codex/<slug> for the Slate Star Codex collection and
 *  /hpmor/<slug> for Harry Potter and the Methods of Rationality. */
const FORUM_HOST = /^(www\.)?(lesswrong\.com|alignmentforum\.org|forum\.effectivealtruism\.org)$/;
const FORUM_POST_PATH = /^\/(posts|events|rationality|codex|hpmor)\/[^/]+|^\/[sg]\/[^/]+\/p\/[^/]+/;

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
  if (host === GOOGLE_DOCS_HOST && GOOGLE_DOC_PATH.test(path)) return true;
  if (NEVER_CHECKED_HOST.test(host)) return false;
  if (CLAUDE_HOST.test(host)) return CLAUDE_PUBLISHED_PATH.test(path);
  if (YOUTUBE_HOST.test(host)) return extractYoutubeVideoId(pageUrl) !== null;
  if (X_HOST.test(host)) return X_POST_PATH.test(path);
  if (SUBSTACK_APP_HOST.test(host)) return SUBSTACK_APP_POST_PATH.test(path);
  if (SUBSTACK_PUBLICATION_HOST.test(host)) return SUBSTACK_PUBLICATION_POST_PATH.test(path);
  if (FORUM_HOST.test(host)) return FORUM_POST_PATH.test(path);
  return true;
}
