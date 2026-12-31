-- Sabotage: a-signed-tender-logs-with-achievements-off
-- Breaks: sql:MOD-01
-- Expect: Achievements off: Signed logs no achievement
-- A tender signed while Achievements is off logs an achievement nobody can see (V848).
create or replace function perf.contract_category_for_tender(p_tender uuid, p_day date)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select c.id
  from pipeline.tender t
  join core.person p on p.id = t.owner_id
  cross join lateral (select perf.plan_of(p.department_id, pg_catalog.date_part('year', p_day)::int) as plan_id) pl
  join perf.achievement_category c on c.plan_id = pl.plan_id and c.code = 'CONTRACT' and c.deleted_at is null and c.active
  where t.id = p_tender and p.department_id is not null and perf.person_ok(t.owner_id)
    and p_day >= date '2025-01-01'
$$;
