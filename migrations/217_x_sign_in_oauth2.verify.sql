-- Checks for migration 217. Run it after the migration. It changes nothing.
-- Every value should be true.
select
  not exists (
    select 1 from auth.identities old
    where old.provider = 'twitter'
      and not exists (
        select 1 from auth.identities copied
        where copied.provider = 'x' and copied.provider_id = old.provider_id
      )
  ) as every_twitter_identity_has_an_x_copy,
  not exists (
    select 1 from auth.identities old
    join auth.identities copied on copied.provider = 'x' and copied.provider_id = old.provider_id
    where old.provider = 'twitter' and copied.user_id <> old.user_id
  ) as every_copy_belongs_to_the_same_account,
  pg_get_functiondef('public.everything_fill_author_name'::regproc) like '%provider in (''x'', ''twitter'')%' as author_name_reads_x;
