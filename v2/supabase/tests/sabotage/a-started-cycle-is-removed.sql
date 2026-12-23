-- Sabotage: a-started-cycle-is-removed
-- Breaks: sql:APR-04
-- Expect: nor removed
-- A cycle is removed even after people were started.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.cycle_remove(uuid)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'if exists (select 1 from appraisal.appraisal a where a.cycle_id = p_id and a.deleted_at is null) then') = 0 then
    raise exception 'sabotage out of date: the started check moved';
  end if;
  execute pg_catalog.replace(src, 'if exists (select 1 from appraisal.appraisal a where a.cycle_id = p_id and a.deleted_at is null) then', 'if false then');
end
$$;
