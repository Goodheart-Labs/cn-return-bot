-- Checks for migration 221. It changes nothing. Every value should be true.
-- The column exists, anon cannot call the function, and the function offers
-- only finished whole posts whose check is old enough and that were never taken.
select exists (select 1 from information_schema.columns
                where table_name = 'everything_items' and column_name = 'update_recheck_at') as has_column,
       not has_function_privilege('anon', 'everything_update_recheck_pages(int,int,int)', 'execute') as anon_locked_out,
       not exists (select 1 from everything_update_recheck_pages(1, 14, 500) p
                     join everything_items i on i.id = p.id
                    where i.status <> 'done' or i.checked_scope is distinct from 'page' or i.update_recheck_at is not null
                       or i.skip_reason is not null or i.processed_at >= now() - interval '14 days') as offers_only_old_checked_posts,
       (select count(*) from everything_update_recheck_pages(3, 14, 3)) <= 3 as keeps_its_limit;
