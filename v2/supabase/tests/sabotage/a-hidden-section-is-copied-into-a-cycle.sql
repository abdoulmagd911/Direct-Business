-- Sabotage: a-hidden-section-is-copied-into-a-cycle
-- Breaks: sql:APR-04
-- Expect: a refreshed cycle leaves a hidden section out
-- The copy into a cycle no longer leaves a hidden section out.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.cycle_copy(uuid, uuid)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'and not t.hidden') = 0 then
    raise exception 'sabotage out of date: the hidden filter moved';
  end if;
  execute pg_catalog.replace(src, 'and not t.hidden', '');
end
$$;
