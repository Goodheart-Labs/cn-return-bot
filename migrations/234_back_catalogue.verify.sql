-- Checks for migration 234 on the real database. It changes nothing. Every
-- value should be true. The column exists, anon cannot call either function,
-- and the next post of the back catalogue, when there is one, was never
-- checked or taken and is not on the list.
select exists (select 1 from information_schema.columns
                where table_name = 'everything_items' and column_name = 'back_catalogue_at') as has_column,
       not has_function_privilege('anon', 'everything_back_catalogue_next()', 'execute') as anon_cannot_list,
       not has_function_privilege('anon', 'notewriter_next_post_or_back_catalogue(text)', 'execute') as anon_cannot_take,
       not exists (select 1 from everything_items i
                    where i.id = everything_back_catalogue_next()
                      and (i.first_checked_at is not null or i.list_open or i.back_catalogue_at is not null
                           or i.status <> 'queued' or i.full_text is null)) as offers_only_unchecked_stored_posts;
