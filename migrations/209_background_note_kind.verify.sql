-- Checks for migration 209. Run it after the migration. It changes nothing.
-- The value should be true.
select pg_get_constraintdef(oid) like '%background%' as background_kind_allowed
from pg_constraint
where conname = 'everything_claude_drafts_kind_check';
