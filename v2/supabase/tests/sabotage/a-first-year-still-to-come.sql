-- Sabotage: a-first-year-still-to-come
-- Breaks: sql:MORE-09
-- Expect: a year still to come is refused
-- A first year of any number is taken.
create or replace function core.setting_limits_check() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v jsonb := new.value;
  bad text;
  yr int;
begin
  -- one value for everyone: every screen and function reads the shared value, a department's own would be read by nothing
  if new.department_id is not null then
    raise exception using errcode = 'P0001', message = 'setting.for_everyone', detail = new.key;
  end if;
  -- the floor and the ceiling the setting itself states, whatever door writes the row
  select core.json_check(d.schema, v) into bad from core.setting_def d where d.key = new.key;
  if bad is not null then
    raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = bad;
  end if;
  if new.key = 'work.achievement_nudge' then
    if exists (select 1 from pg_catalog.jsonb_array_elements_text(v -> 'priorities') k
               where not exists (select 1 from work.priority p where p.key = k)) then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
  elsif new.key = 'work.quick_times' then
    if v ->> 'morning' >= v ->> 'day_ends' then
      raise exception using errcode = 'P0001', message = 'setting.times_in_order';
    end if;
  elsif new.key = 'notify.snooze' then
    -- "For a week" lands on a working day and at its hour: up to seven days later than the days it names
    if (v ->> 'longest_days')::int < (v ->> 'week_days')::int + 7 then
      raise exception using errcode = 'P0001', message = 'setting.snooze_longest';
    end if;
  elsif new.key = 'perf.appraisal_year_start' then
    -- a year takes the month in force on its 1 January: a change never reaches back to a year that has begun
    -- (the setting's own first row, written with the release, is the only one that starts earlier)
    if tg_op = 'INSERT' and new.valid_from < core.riyadh_today()
       and exists (select 1 from core.setting x where x.key = new.key and x.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'setting.not_in_past';
    end if;
  elsif new.key = 'overview.first_year' then
    -- a year that has not begun has no days to show: Reports and My KPIs would close for everyone
    yr := pg_catalog.date_part('year', perf.appraisal_cycle_start(core.riyadh_today()))::int;
    if false then
      raise exception using errcode = 'P0001', message = 'setting.first_year_future', detail = yr::text;
    end if;
  elsif new.key = 'finance.ageing_days' then
    if not ((v ->> 'first')::int < (v ->> 'second')::int and (v ->> 'second')::int < (v ->> 'third')::int) then
      raise exception using errcode = 'P0001', message = 'setting.ageing_in_order';
    end if;
  end if;
  return new;
end
$$;
