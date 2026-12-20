-- Common Notes refuses to check front pages, feeds, profiles, searches and
-- chats on the sites whose addresses it knows, and a few hosts entirely (GOO-971).
--
-- Readers could request a check of any page through the extension's
-- right-click menu, which had no rule about the page. So the database holds
-- items for youtube.com/, substack.com/, x.com/home, a Substack dashboard,
-- commonnotes.net's own pages, localhost, ChatGPT and Claude chats and Firefox
-- add-on pages. Each such item counts as checked, so the extension drew a
-- "checked" badge on every link to it, for example on YouTube's logo.
--
-- everything_page_checkable is the database's copy of isCheckablePage in
-- src/everything-core/checkablePages.ts, which explains the rule. The verify
-- file lists example addresses with the expected answer, and
-- checkablePages.sql.test.ts checks the TypeScript against the same list.
--
-- The migration deletes the 25 items the rule rejects, with their claims, the
-- 50 notes on commonnotes.net/ and x.com/i/history (none has a vote) and their
-- pipeline runs, and the reader requests for those pages. Jim confirmed the
-- deletion on 2026-12-13. Then a check
-- constraint on both tables refuses new rows for such pages. An old extension
-- that still offers the request gets an error and shows its "!" badge.
--
-- ORDER: any order with the code. The new extension stops offering the
-- request on these pages; the constraint refuses it either way.
-- UNDO: drop the two constraints. The deleted rows do not come back.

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
    when host ~ '(^|\.)(commonnotes\.net|localhost|local|chatgpt\.com|chat\.openai\.com|bing\.com|duckduckgo\.com|ecosia\.org|startpage\.com|search\.brave\.com|addons\.mozilla\.org|apps\.apple\.com)$'
      or host ~ '(^|\.)google\.[a-z.]+$' or host ~ '^127\.' or host = '0.0.0.0' or host ~ '^\[' then false
    when host ~ '(^|\.)claude\.ai$' then path ~ '^/(artifact|public)/'
    when host ~ '(^|\.)youtu\.be$' then path ~ '^/[^/]+'
    when host ~ '(^|\.)youtube\.com$' then query ~ '(^|&)v=[^&]' or path ~ '^/(shorts|live|embed)/[^/]+'
    when host ~ '(^|\.)(x\.com|twitter\.com)$' then path ~ '^/[^/]+/status/\d+'
    when host ~ '^(www\.)?substack\.com$' then path ~ '^/(home/post/p-\d+|inbox/post/\d+|@[^/]+/(p-\d+|note/c-\d+))'
    when host ~ '\.substack\.com$' then path ~ '^(/pub/[^/]+)?/p/[^/]+'
    when host ~ '^(www\.)?(lesswrong\.com|alignmentforum\.org|forum\.effectivealtruism\.org)$'
      then path ~ '^/(posts|events)/[^/]+' or path ~ '^/[sg]/[^/]+/p/[^/]+'
    else true
  end
  from parts
$$;

comment on function everything_page_checkable(text) is
  'Whether Common Notes can check the page at this address: a post or video page on the platforms whose addresses we know, never our own site, local machines, chats, search engines or extension stores, and any page elsewhere. The copy of isCheckablePage in src/everything-core/checkablePages.ts (migration 222).';

delete from everything_note_requests r
 where not everything_page_checkable(r.page_url)
    or r.item_id in (select id from everything_items where not everything_page_checkable(url));

delete from everything_items where not everything_page_checkable(url);

alter table everything_note_requests
  add constraint everything_note_requests_page_checkable check (everything_page_checkable(page_url));

alter table everything_items
  add constraint everything_items_page_checkable check (everything_page_checkable(url));

notify pgrst, 'reload schema';
