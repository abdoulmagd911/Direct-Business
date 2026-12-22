-- Sabotage: a-manager-sets-a-quarter-target
-- Breaks: sql:PCE-05
-- Expect: a manager does not set a target
-- A quarter target asks only for Full on KPIs.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.target_period_set(uuid, uuid, text, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'authz.require(''settings.performance'', ''full'')') = 0 then
    raise exception 'sabotage out of date: the level check moved';
  end if;
  execute pg_catalog.replace(src, 'authz.require(''settings.performance'', ''full'')', 'authz.require(''kpis'', ''full'')');
end
$$;
