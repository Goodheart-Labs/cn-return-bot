-- The OAuth 2.0 tokens of our X accounts (GOO-926).
--
-- X switches off OAuth 1.0a on 2027-03-31. Our X calls now send an OAuth 2.0
-- access token instead of an OAuth 1.0a signature. An access token lasts two
-- hours. A refresh token buys the next access token, and X answers every
-- refresh with a new refresh token and stops accepting the old one. So each
-- account has exactly one working token pair at a time, and every process that
-- calls X for that account must use the newest one. This table holds it, one
-- row per account. The code that reads and renews it is src/api/xAuth.ts, in
-- this repository and in wsdm-notewriter.
--
-- The tokens let anyone act as the account, so only the service role may read
-- or write the table.

create table x_oauth2_tokens (
  x_account text primary key check (x_account in ('stilt', 'wsdm')),
  access_token text not null,
  -- The refresh token X sent with access_token. It works exactly once.
  refresh_token text not null,
  -- When X stops accepting access_token.
  expires_at timestamptz not null,
  -- The scopes X granted, space-separated, as X sent them.
  scope text not null,
  updated_at timestamptz not null default now()
);

alter table x_oauth2_tokens enable row level security;
revoke all on x_oauth2_tokens from anon, authenticated;
grant select, insert, update on x_oauth2_tokens to service_role;
