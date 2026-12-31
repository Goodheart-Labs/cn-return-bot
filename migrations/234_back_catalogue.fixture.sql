-- What migration 234 reads, on top of migration 186's miniature (the commands
-- are at the top of 184_notewriter_api.fixture.sql and
-- 186_drop_assignments.fixture.sql):
--   $PSQL -f migrations/234_back_catalogue.fixture.sql
--   $PSQL --single-transaction -f migrations/234_back_catalogue.sql
--   $PSQL -f migrations/234_back_catalogue.behaviour.verify.sql
-- The columns are those of migrations 188 and 230.
alter table everything_items add column flagged_at timestamptz, add column text_captured boolean not null default false;
