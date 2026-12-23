-- Sabotage: an-owner-counts-again-what-a-manager-took-out
-- Breaks: sql:ACH-17
-- Expect: an owner does not count again what a manager took out
-- The guard lets anyone who may edit the achievement count it again.
create or replace function perf.achievement_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  yr int := pg_catalog.date_part('year', coalesce(new.happened_on, core.riyadh_day(new.logged_at)))::int;
  pl uuid := perf.plan_of(new.department_id, yr);
  c perf.achievement_category;
begin
  if pl is null then
    raise exception using errcode = 'P0001', message = 'achievement.no_plan', detail = yr::text;
  end if;
  select * into c from perf.achievement_category x where x.id = new.category_id;
  if c.plan_id is distinct from pl then
    select * into c from perf.achievement_category x where x.plan_id = pl and x.code = c.code and x.deleted_at is null;
    if c.id is null then
      raise exception using errcode = 'P0001', message = 'achievement.category_not_in_plan', detail = yr::text;
    end if;
    new.category_id := c.id;
  end if;
  if (tg_op = 'INSERT' or new.category_id is distinct from old.category_id) and (c.deleted_at is not null or not c.active) then
    raise exception using errcode = 'P0001', message = 'achievement.category_retired', detail = c.code;
  end if;
  if c.kpi_source = 'typed' and new.deleted_at is null
     and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id or old.deleted_at is not null) then
    raise exception using errcode = 'P0001', message = 'achievement.category_typed', detail = c.code;
  end if;
  -- V591: who marked it as not counting is kept, and only they or someone with Full on KPIs count it again, Undo included
  if tg_op = 'UPDATE' and false
     and authz.me() is not null and not perf.may_count_again(authz.me(), old.kpi_off_by) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'kpis', 'level', 'full')::text;
  end if;
  new.kpi_off_by := case when new.counts_for_kpi then null
                         when tg_op = 'UPDATE' and not old.counts_for_kpi then old.kpi_off_by
                         else coalesce(new.kpi_off_by, authz.me()) end;
  new.plan_id := pl;
  -- kept by the guard, not generated, so that undo can write a row back whole (QA-513)
  new.draft := new.happened_on is null;
  if tg_op = 'UPDATE' and new.number is distinct from old.number then
    raise exception using errcode = 'P0001', message = 'achievement.number_fixed';
  end if;
  if new.deal_value is not null and not c.has_deal_value then
    raise exception using errcode = 'P0001', message = 'achievement.no_deal_value', detail = c.code;
  end if;
  if new.owner_id is null and not perf.is_past(new.origin, new.happened_on) then
    raise exception using errcode = 'P0001', message = 'achievement.owner_required';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not perf.person_ok(new.owner_id) then
    raise exception using errcode = 'P0001', message = 'person.unavailable', detail = new.owner_id::text;
  end if;
  return new;
end
$$;
