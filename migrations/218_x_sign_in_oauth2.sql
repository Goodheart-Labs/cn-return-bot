-- "Sign in with X" moves to OAuth 2.0 (GOO-951).
--
-- Readers signed in with X through Supabase's provider "twitter", which uses
-- OAuth 1.0a. X switches OAuth 1.0a off on 2027-03-31. The website and the
-- extension now ask for Supabase's provider "x", which uses OAuth 2.0.
--
-- Supabase keeps one row in auth.identities per account and sign-in method,
-- and it finds a returning reader by the provider's name and the X user id.
-- Both providers store the same X user id in provider_id and the same keys in
-- identity_data. So this migration gives every account that signed in through
-- "twitter" a second identity under "x", with the same X user id. When such a
-- reader signs in through "x", Supabase then finds their account directly and
-- keeps their votes and notes.
--
-- Old extension versions still sign in through "twitter" until readers update.
-- A reader who signs in that way for the first time after this migration gets
-- no copy here. When that reader later signs in through "x", Supabase matches
-- the account by its email instead, because the X app sends confirmed emails.

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select old.provider_id, old.user_id, old.identity_data, 'x', old.last_sign_in_at, old.created_at, now()
from auth.identities old
where old.provider = 'twitter'
  and not exists (
    select 1 from auth.identities copied
    where copied.provider = 'x' and copied.provider_id = old.provider_id
  );

-- A note written by a reader who signed in with X shows their X handle. Supabase
-- refreshes identity_data on every sign-in, so the "x" identity holds the
-- newer handle once the reader has used it.
create or replace function public.everything_fill_author_name()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.author_id is not null and new.author_name is not null then
    new.author_name := coalesce(
      (select coalesce(identity_data->>'user_name', identity_data->>'full_name')
         from auth.identities
        where user_id = new.author_id and provider in ('x', 'twitter')
        order by provider = 'x' desc
        limit 1),
      (select nullif(split_part(email, '@', 1), '') from auth.users where id = new.author_id),
      'anonymous'
    );
  end if;
  return new;
end $function$;
