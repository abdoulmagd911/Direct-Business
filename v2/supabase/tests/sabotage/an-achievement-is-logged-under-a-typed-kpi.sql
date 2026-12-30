-- Sabotage: an-achievement-is-logged-under-a-typed-kpi
-- Breaks: sql:PCE-06
-- Expect: nothing is logged under a typed KPI
-- An achievement is taken under a typed KPI, where it counts nowhere.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.achievement_guard()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'if c.kpi_source = ''typed'' and new.deleted_at is null') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'if c.kpi_source = ''typed'' and new.deleted_at is null', 'if false and new.deleted_at is null');
end
$$;
