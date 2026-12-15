-- More pages count as checkable (GOO-971, after migration 222).
--
-- Migration 222 refused note requests and items for pages it recognizes as
-- front pages, feeds, profiles, searches or chats. Its rule also refused three
-- kinds of page that are posts:
-- the posts of LessWrong's book collections (/rationality/, /codex/ and
-- /hpmor/), long-form X Articles (/<handle>/article/<id> and
-- /i/article/<id>), and Google Docs, which the Google block caught. This
-- replaces the function with one that accepts them. The TypeScript copy is
-- isCheckablePage in src/everything-core/checkablePages.ts, which explains the
-- rule.
--
-- The rule only gets looser, so every stored row still passes and the two
-- check constraints of migration 222 stay as they are. No row changes.
--
-- ORDER: before the extension that offers the request on these pages, or the
-- database refuses its requests. An old extension never offers it there.
-- UNDO: run the create or replace from migration 222 again.

create or replace function everything_page_checkable(page_url text)
returns boolean
language sql immutable parallel safe as $$
  with parts as (
    select lower(substring(page_url from '^[a-zA-Z]+://(?:[^/?#@]*@)?(\[[^]]*\]|[^/?#:]+)')) as host,
           coalesce(substring(page_url from '^[a-zA-Z]+://[^/?#]*(/[^?#]*)'), '/') as path,
           coalesce(substring(page_url from '^[^?#]*\?([^#]*)'), '') as query
  )
  select case
    when page_url !~* '^https?://' or host is null then false
    when host = 'docs.google.com' and path ~ '^/document/(u/\d+/)?d/[^/]+' then true
    when host ~ '(^|\.)(commonnotes\.net|localhost|local|chatgpt\.com|chat\.openai\.com|bing\.com|duckduckgo\.com|ecosia\.org|startpage\.com|search\.brave\.com|addons\.mozilla\.org|apps\.apple\.com)$'
      or host ~ '(^|\.)google\.[a-z.]+$' or host ~ '^127\.' or host = '0.0.0.0' or host ~ '^\[' then false
    when host ~ '(^|\.)claude\.ai$' then path ~ '^/(artifact|public)/'
    when host ~ '(^|\.)youtu\.be$' then path ~ '^/[^/]+'
    when host ~ '(^|\.)youtube\.com$' then query ~ '(^|&)v=[^&]' or path ~ '^/(shorts|live|embed)/[^/]+'
    when host ~ '(^|\.)(x\.com|twitter\.com)$' then path ~ '^/[^/]+/(status|article)/\d+'
    when host ~ '^(www\.)?substack\.com$' then path ~ '^/(home/post/p-\d+|inbox/post/\d+|@[^/]+/(p-\d+|note/c-\d+))'
    when host ~ '\.substack\.com$' then path ~ '^(/pub/[^/]+)?/p/[^/]+'
    when host ~ '^(www\.)?(lesswrong\.com|alignmentforum\.org|forum\.effectivealtruism\.org)$'
      then path ~ '^/(posts|events|rationality|codex|hpmor)/[^/]+' or path ~ '^/[sg]/[^/]+/p/[^/]+'
    else true
  end
  from parts
$$;

comment on function everything_page_checkable(text) is
  'Whether Common Notes can check the page at this address: a post, article or video page on the platforms whose addresses we know, a Google Doc, never our own site, local machines, chats, search engines or extension stores, and any page elsewhere. The copy of isCheckablePage in src/everything-core/checkablePages.ts (migrations 222 and 223).';

notify pgrst, 'reload schema';
