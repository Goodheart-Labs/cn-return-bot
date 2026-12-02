-- Let the Claude note writer save a draft of kind 'background'.
--
-- Until now the writer left a note only where it found something wrong or
-- misleading. From 2026-12-01 the A/B test claude_cn_background lets it, on half
-- the posts, also leave a sourced note that adds a fact the post left out or
-- names the source of a claim the post gives without one. Those notes get a
-- kind of their own, so their votes can be read apart from the corrections'.
-- The kind check from migration 129 has to allow it.
--
-- To undo: set the test's weight for 'on' to 0. The kind can stay allowed.

alter table everything_claude_drafts
  drop constraint everything_claude_drafts_kind_check;

alter table everything_claude_drafts
  add constraint everything_claude_drafts_kind_check
  check (kind in ('small_mistake', 'missing_context', 'wrong_or_misleading', 'background'));

comment on column everything_claude_drafts.kind is
  'What the draft says about its passage: small_mistake, missing_context or wrong_or_misleading for a passage with something wrong, background for a note on a passage with nothing wrong (A/B test claude_cn_background).';
