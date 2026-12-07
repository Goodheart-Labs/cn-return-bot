-- Checks for migration 210. Run it after the migration. It changes nothing.
-- Every count should be 0, unless an admin undid a correction by hand.
select count(*) as reworded_claims_without_the_new_wording
  from everything_quote_changes q join everything_claims c on c.id = q.claim_id
 where q.verdict = 'reworded' and c.context_quote is distinct from q.now_reads;
select count(*) as corrections_missing_on_the_claim
  from everything_quote_changes q join everything_claims c on c.id = q.claim_id
 where q.verdict in ('corrected', 'removed') and c.updated_quote is distinct from coalesce(q.now_reads, '');
