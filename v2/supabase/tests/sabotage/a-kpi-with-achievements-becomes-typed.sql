-- Sabotage: a-kpi-with-achievements-becomes-typed
-- Breaks: sql:PCE-06
-- Expect: a KPI with achievements under it stays counted
-- A KPI turns typed while achievements sit under it, and they stop counting.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.category_guard()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'a.category_id = new.id and a.deleted_at is null') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'a.category_id = new.id and a.deleted_at is null', 'false');
end
$$;
