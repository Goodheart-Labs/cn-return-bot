-- Undoes migration 229: the rule as migration 223 wrote it, with the comment
-- of migration 224. Pages on the private sites of 229 can be requested again.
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
  'Whether Common Notes can check the page at this address: a post, article or video page on the platforms whose addresses we know, a Google Doc, never our own site, local machines, chats, search engines or extension stores, and any page elsewhere. The only copy of the rule: the extension asks it through the API, and the check constraints on everything_items and everything_note_requests use it (migrations 222 to 224).';

notify pgrst, 'reload schema';
