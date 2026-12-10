-- Checks for migration 215. It changes nothing. Every value should be true.
select prosecdef as trigger_runs_as_owner
  from pg_proc where proname = 'everything_items_list_fields';
