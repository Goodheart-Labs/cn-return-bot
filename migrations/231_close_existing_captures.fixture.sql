-- Rows as intake wrote them before migration 230, for testing migration 231
-- on a schema-only copy of production (see 230's verify file for the copy).
-- Load after migration 230 and before 231. With these rows 231's verify file
-- must say, before: to_mark 3; after: to_mark 0, marked 3, closed_rows 3,
-- marked_with_public_text 0, paragraphs_on_marked 0, reader_titles_left 1.
insert into everything_projects (id, slug, name) values ('00000000-0000-4000-8000-000000000231', 'fixture-231', 'Fixture 231');
insert into everything_items (id, project_id, source, url, title, full_text, checked_scope, status, created_at) values
  -- a captured web page, a page made from selected words on a video, and a web page that existed before its request
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-000000000231', 'web', 'https://example.com/captured', 'Captured title', E'A paragraph.\n\nThe captured passage with the claim in it.', 'page', 'done', now()),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-000000000231', 'youtube', 'https://www.youtube.com/watch?v=abcdefghijk', 'A video', 'Words a reader selected.', 'paragraph', 'done', now()),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-000000000231', 'web', 'https://example.com/older', 'Older title', 'Text of an older item.', 'page', 'done', now() - interval '2 days'),
  -- left alone: a walked post that a reader also asked for, a video, and a web page whose request carried no text
  ('00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-000000000231', 'substack', 'https://someone.substack.com/p/a-post', 'A post', 'The RSS body.', 'page', 'done', now() - interval '2 days'),
  ('00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-000000000231', 'youtube', 'https://www.youtube.com/watch?v=lmnopqrstuv', 'Another video', 'The transcript we fetched.', 'page', 'done', now()),
  ('00000000-0000-4000-8000-0000000000d6', '00000000-0000-4000-8000-000000000231', 'web', 'https://example.com/fetched', 'A tab title', 'Text we fetched ourselves.', 'page', 'done', now());
insert into everything_note_requests (page_url, page_title, selection, page_text, client_token, status, item_id, created_at)
select i.url, r.page_title, r.selection, r.page_text, gen_random_uuid(), 'enqueued', i.id, now() - interval '1 minute'
  from (values
    ('00000000-0000-4000-8000-0000000000d1'::uuid, 'Captured title', null, 'the captured page'),
    ('00000000-0000-4000-8000-0000000000d2', 'A video', 'Words a reader selected.', null),
    ('00000000-0000-4000-8000-0000000000d3', 'Older title', null, 'the captured page'),
    ('00000000-0000-4000-8000-0000000000d4', 'A post', null, 'the captured page'),
    ('00000000-0000-4000-8000-0000000000d5', 'Another video', null, 'player chrome'),
    ('00000000-0000-4000-8000-0000000000d6', 'A tab title', null, null)) r(item_id, page_title, selection, page_text)
  join everything_items i on i.id = r.item_id;
insert into everything_claims (item_id, claim, judgement, context_quote, context_paragraph, status) values
  ('00000000-0000-4000-8000-0000000000d1', 'A claim', 'uncertain', 'The captured passage', 'The captured passage with the claim in it.', 'no_note'),
  ('00000000-0000-4000-8000-0000000000d4', 'A claim', 'uncertain', 'The RSS body', 'The RSS body.', 'no_note');
