-- Sabotage: an-earlier-years-kpi-holds-its-person
-- Breaks: sql:LEAVE-06
-- Expect: an earlier year's are not
-- A KPI of any year is open work.
create or replace function perf.kpis_held(p_person uuid) returns table (id uuid)
language sql stable security definer set search_path = ''
as $$
  select r.id from perf.kpi_responsible r
  join perf.plan p on p.id = r.plan_id and p.deleted_at is null and p.status <> 'closed'
  join perf.achievement_category c on c.id = r.category_id and c.deleted_at is null
  where r.person_id = p_person and r.deleted_at is null
$$;
