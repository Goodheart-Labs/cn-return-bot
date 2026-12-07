-- Checks for migration 211. It changes nothing. Every value should be true.
-- The function no longer refuses a page only because it has an item, and it
-- still refuses every page whose item was checked.
select position('first_checked_at is null' in pg_get_functiondef('everything_demanded_pages(int,int,int)'::regprocedure)) > 0 as relists_unchecked,
       not exists (select 1 from everything_demanded_pages(3, 5, 200) d
                     join everything_items i on everything_visit_page(i.url) = d.page_url
                    where i.first_checked_at is not null or i.status <> 'queued' or i.list_open or i.full_text is null) as offers_no_checked_page;
