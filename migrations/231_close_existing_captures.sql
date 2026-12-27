-- Closes the reader-captured titles and text stored before migration 230 (CN-039).
--
-- Migration 230 closes what intake writes from now on. The items made from
-- readers' requests before it still hold the captured title and text in the
-- public row, and their claims still hold the paragraph around each quote.
-- This marks those items, and the trigger of migration 230 then moves each
-- title and text into everything_item_captures. It deletes nothing: the text
-- stays available to the pipeline and the note writers in the closed table.
--
-- WHICH ITEMS. Nothing on an item says where its text came from, so they are
-- found through the request that points at them (everything_note_requests
-- .item_id): the request carried the page's text or selected words, and the
-- item is either a plain web page (source 'web': a walked or feed post has
-- another source and its own text) or was made from selected words
-- (checked_scope 'paragraph'). A YouTube video's text is the transcript we
-- fetched, so videos are left alone. This takes a few web items too many:
-- one that existed before the request and kept its own text. For such an item
-- nothing is lost but its public title and paragraphs.
--
-- NOT COVERED. An item the rule of migration 229 refuses cannot be updated
-- (its check constraint fails), so it is skipped here and counted by the
-- verify file. Those rows need their own decision. Titles a reader's device
-- sent for a page whose text we fetched ourselves (old requests without
-- captured text) also stay; the verify file counts them.
--
-- WHAT READERS SEE AFTER. The notes on these pages stay, with their quotes.
-- The website shows the page's address where it showed the title, and a note
-- card shows the quote without the paragraph around it.
--
-- ORDER: after migration 230 AND after the services run this branch's code.
-- Run it again once more later: until the new intake runs, old intake keeps
-- writing unmarked captures, and a second run closes those. It is safe to run
-- any number of times.
-- UNDO: the cleared paragraphs (5,037 on 2026-12-26) were exported before this
-- ran, because 230's undo file does not bring them back. Otherwise none needed. To publish the text again, which
-- only a rollback of the whole fix would want, run 230's undo file.

-- scripts/migrate.sh applies the file in one transaction, which set local needs.
set local statement_timeout = 0;

update everything_items i
   set text_captured = true
 where not i.text_captured
   and (i.source = 'web' or i.checked_scope = 'paragraph')
   and everything_page_checkable(i.url)
   and exists (select 1 from everything_note_requests r
                where r.item_id = i.id and (r.page_text is not null or r.selection is not null));

-- The trigger of migration 230 clears the paragraph on any write to the claim.
update everything_claims c
   set context_paragraph = null
  from everything_items i
 where i.id = c.item_id and i.text_captured and c.context_paragraph is not null;
