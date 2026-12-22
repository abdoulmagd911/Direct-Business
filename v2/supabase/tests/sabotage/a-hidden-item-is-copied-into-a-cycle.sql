-- Sabotage: a-hidden-item-is-copied-into-a-cycle
-- Breaks: sql:APR-04
-- Expect: a hidden item is left out of the cycle
-- The copy into a cycle no longer leaves a hidden item out.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.cycle_copy(uuid, uuid)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'where c.deleted_at is null and not c.hidden') = 0 then
    raise exception 'sabotage out of date: the children filter moved';
  end if;
  execute pg_catalog.replace(src, 'where c.deleted_at is null and not c.hidden', 'where c.deleted_at is null');
end
$$;
