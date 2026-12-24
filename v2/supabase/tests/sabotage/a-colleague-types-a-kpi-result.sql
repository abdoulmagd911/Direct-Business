-- Sabotage: a-colleague-types-a-kpi-result
-- Breaks: sql:PCE-06
-- Expect: and no other KPI
-- Anyone with Own on KPIs types any KPI, not only its Responsible.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.may_type_result(uuid, uuid, uuid)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'r.plan_id = p.id and r.category_id = p_category
                           and r.person_id = p_person and r.deleted_at is null') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'r.plan_id = p.id and r.category_id = p_category
                           and r.person_id = p_person and r.deleted_at is null', 'r.deleted_at is null');
end
$$;
