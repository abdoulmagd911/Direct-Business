-- Sabotage: the-read-offers-the-lock-to-the-person
-- Breaks: sql:APR-03
-- Expect: and may not lock
-- One appraisal's read offers the lock to whoever reads it.
do $$
declare
  d text := pg_catalog.pg_get_functiondef('appraisal.get(uuid)'::regprocedure);
begin
  execute pg_catalog.replace(d, '''lock'', leads and a.step = ''acknowledged''', '''lock'', true');
end $$;
