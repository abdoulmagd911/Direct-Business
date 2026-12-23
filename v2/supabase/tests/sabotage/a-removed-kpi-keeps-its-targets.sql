-- Sabotage: a-removed-kpi-keeps-its-targets
-- Breaks: sql:PCE-05
-- Expect: removing a KPI takes its twelve targets off
-- Removing a KPI clears the Responsible but leaves the targets.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.kpi_remove(uuid, uuid, text)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'where t.plan_id = p_plan and t.category_id = cat.id and t.deleted_at is null;') = 0 then
    raise exception 'sabotage out of date: the target removal moved';
  end if;
  execute pg_catalog.replace(src, 'where t.plan_id = p_plan and t.category_id = cat.id and t.deleted_at is null;', 'where false;');
end
$$;
