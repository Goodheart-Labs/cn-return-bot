-- Checks for migration 217. Run it after the migration. It changes nothing.
-- Every value should be true.
select
  (select relrowsecurity from pg_class where relname = 'x_oauth2_tokens') as row_level_security_on,
  not has_table_privilege('anon', 'x_oauth2_tokens', 'select') as anon_cannot_read,
  not has_table_privilege('authenticated', 'x_oauth2_tokens', 'select') as authenticated_cannot_read,
  has_table_privilege('service_role', 'x_oauth2_tokens', 'select, insert, update') as service_role_can_write;
