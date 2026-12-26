-- Checks for migration 231. It changes nothing and prints counts only, never a
-- title, a text or an address. Run it before the migration and after.
--
-- Before: to_mark is how many items the migration will close.
-- After: to_mark, marked_with_public_text and paragraphs_on_marked must be 0,
-- and every marked item has its closed row (marked = closed_rows).
-- skipped_refused_by_229 and reader_titles_left are what the migration does
-- not cover (see NOT COVERED in its header); both need a person.
with from_requests as (
  select i.id, i.text_captured, everything_page_checkable(i.url) as checkable
    from everything_items i
   where (i.source = 'web' or i.checked_scope = 'paragraph')
     and exists (select 1 from everything_note_requests r
                  where r.item_id = i.id and (r.page_text is not null or r.selection is not null))
)
select (select count(*) from from_requests where not text_captured and checkable) as to_mark,
       (select count(*) from from_requests where not text_captured and not checkable) as skipped_refused_by_229,
       (select count(*) from everything_items where text_captured) as marked,
       (select count(*) from everything_item_captures) as closed_rows,
       (select count(*) from everything_items where text_captured and (title is not null or coalesce(full_text, '') <> '')) as marked_with_public_text,
       (select count(*) from everything_claims c join everything_items i on i.id = c.item_id
         where i.text_captured and c.context_paragraph is not null) as paragraphs_on_marked,
       (select count(distinct i.id) from everything_items i join everything_note_requests r on r.item_id = i.id
         where not i.text_captured and i.source <> 'youtube' and i.title is not null and i.title = r.page_title and i.created_at >= r.created_at) as reader_titles_left;
