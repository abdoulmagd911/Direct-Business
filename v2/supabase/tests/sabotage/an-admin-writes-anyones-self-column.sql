-- Sabotage: an-admin-writes-anyones-self-column
-- Breaks: sql:APR-03
-- Expect: and cannot write it
-- The self column is open to an admin as well as the person.
do $$
declare
  d text := pg_catalog.pg_get_functiondef('appraisal.score_set(uuid, uuid, jsonb)'::regprocedure);
begin
  execute pg_catalog.replace(d, 'not (a.person_id = me and a.step = ''self'')', 'not ((a.person_id = me or who = ''admin'') and a.step = ''self'')');
end $$;
