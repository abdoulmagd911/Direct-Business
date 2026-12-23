-- Sabotage: a-leavers-kpis-are-not-counted
-- Breaks: sql:LEAVE-06
-- Expect: this year's KPIs are open work
-- The KPIs a person holds are not counted.
create or replace function perf.kpis_held(p_person uuid) returns table (id uuid)
language sql stable security definer set search_path = ''
as $$
  select r.id from perf.kpi_responsible r
  join perf.plan p on p.id = r.plan_id and p.deleted_at is null and p.status <> 'closed'
  join perf.achievement_category c on c.id = r.category_id and c.deleted_at is null
  where false and r.person_id = p_person and r.deleted_at is null and p.year >= pg_catalog.date_part('year', core.riyadh_today())::int
$$;
