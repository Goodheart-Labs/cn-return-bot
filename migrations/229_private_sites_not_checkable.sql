-- Common Notes refuses to check pages on sites that are private by nature (CN-039).
--
-- "Check this page" sends the page's title and text to us. Until now the rule
-- refused only chats and search engines it knew (ChatGPT, Claude, every Google
-- app). A reader's mail, work chat or bank page passed, and its text was
-- stored. This replaces everything_page_checkable with a rule that also
-- refuses:
-- - private networks: a host without a dot (a trailing dot is dropped first), the private IPv4 ranges, and names
--   ending in .internal, .intranet, .lan, .corp, .home or .arpa;
-- - any host whose first label says mail, sign-in, account or online banking
--   (mail., webmail., login., secure., online., onlinebanking. and the like);
-- - named mail, chat, office and bank sites: Proton Mail, Outlook, Office,
--   SharePoint, iCloud, Fastmail, Tuta, HEY, Slack workspaces, WhatsApp Web,
--   Telegram Web, Teams, Messenger, the message pages of Discord, LinkedIn,
--   Facebook, Instagram and Reddit, PayPal and the larger US and UK banks.
-- It is a list, so it refuses only what it names. A private page on a site it
-- does not name still passes, which is why migration 230 keeps every captured
-- text out of the public table whatever the site.
--
-- The extension asks this function before it offers the check (migration
-- 224), and the two check constraints of migration 222 use it, so the rule
-- reaches every installed extension as soon as this runs.
--
-- EXISTING ROWS. The rule is stricter, and Postgres checks a row against the
-- constraint again on every update. An item or request already stored for a
-- page this rule refuses can then no longer be updated. The first query of the
-- verify file counts them. Decide what happens to those rows before or right
-- after this runs. This migration deletes and changes no row.
--
-- ORDER: first, alone, before migration 230 and before any code. No code
-- change is needed for it.
-- UNDO: run the create or replace from migration 223 again.

create or replace function everything_page_checkable(page_url text)
returns boolean
language sql immutable parallel safe as $$
  with parts as (
    select rtrim(lower(substring(page_url from '^[a-zA-Z]+://(?:[^/?#@]*@)?(\[[^]]*\]|[^/?#:]+)')), '.') as host,
           coalesce(substring(page_url from '^[a-zA-Z]+://[^/?#]*(/[^?#]*)'), '/') as path,
           coalesce(substring(page_url from '^[^?#]*\?([^#]*)'), '') as query
  )
  select case
    when page_url !~* '^https?://' or host is null then false
    when host = 'docs.google.com' and path ~ '^/document/(u/\d+/)?d/[^/]+' then true
    when host ~ '(^|\.)(commonnotes\.net|localhost|local|chatgpt\.com|chat\.openai\.com|bing\.com|duckduckgo\.com|ecosia\.org|startpage\.com|search\.brave\.com|addons\.mozilla\.org|apps\.apple\.com)$'
      or host ~ '(^|\.)google\.[a-z.]+$' or host ~ '^127\.' or host = '0.0.0.0' or host ~ '^\[' then false
    -- Private pages (CN-039). A reader's mail, chats, bank and office pages
    -- belong to that reader, and so does anything on a private network.
    when host !~ '\.' or host ~ '^(10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.'
      or host ~ '\.(internal|intranet|lan|corp|home|arpa)$' then false
    when host ~ '^(mail|webmail|email|inbox|owa|login|signin|sso|auth|account|accounts|myaccount|secure|online|banking|onlinebanking|online-banking|ebanking|netbanking|intranet)\.' then false
    when host ~ '(^|\.)(protonmail\.com|outlook\.com|live\.com|office\.com|office365\.com|cloud\.microsoft|sharepoint\.com|messenger\.com|icloud\.com|fastmail\.com|tutanota\.com|tuta\.com|paypal\.com|chase\.com|bankofamerica\.com|wellsfargo\.com|citi\.com|citibank\.com|capitalone\.com|americanexpress\.com|schwab\.com|fidelity\.com|vanguard\.com|hsbc\.com|hsbc\.co\.uk|barclays\.co\.uk|lloydsbank\.com|lloydsbank\.co\.uk|halifax\.co\.uk|halifax-online\.co\.uk|natwest\.com|rbs\.co\.uk|santander\.co\.uk|nationwide\.co\.uk|tsb\.co\.uk|monzo\.com|starlingbank\.com|revolut\.com|wise\.com)$' then false
    when host ~ '^(mail|account|calendar|drive|pass|wallet|lumo)\.proton\.me$'
      or host ~ '^(web\.whatsapp\.com|web\.telegram\.org|teams\.microsoft\.com|mail\.zoho\.com|app\.element\.io|app\.hey\.com|chat\.reddit\.com|mod\.reddit\.com)$' then false
    when host ~ '\.slack\.com$' then host = 'www.slack.com'
    when host ~ '(^|\.)discord\.com$' then path !~ '^/channels(/|$)'
    when host ~ '(^|\.)linkedin\.com$' then path !~ '^/messaging(/|$)'
    when host ~ '(^|\.)facebook\.com$' then path !~ '^/messages(/|$)'
    when host ~ '(^|\.)instagram\.com$' then path !~ '^/direct(/|$)'
    when host ~ '(^|\.)reddit\.com$' then path !~ '^/(message|chat)(/|$)'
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
  'Whether Common Notes can check the page at this address: a post, article or video page on the platforms whose addresses we know, a Google Doc, never our own site, private networks, mail, chats, sign-in and account pages, banks, search engines or extension stores, and any page elsewhere. The only copy of the rule: the extension asks it through the API, and the check constraints on everything_items and everything_note_requests use it (migrations 222 to 224 and 229).';

notify pgrst, 'reload schema';
