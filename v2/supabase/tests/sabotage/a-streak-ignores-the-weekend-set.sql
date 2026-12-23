-- Sabotage: a-streak-ignores-the-weekend-set
-- Breaks: sql:DAYS-01
-- Expect: a streak runs from Friday to Monday across the new weekend
-- A day off breaks the streak.
create or replace function work.streak_of(p_person uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := core.riyadh_today();
  v_day date := v_today;
  v_done int;
  v_days int := 0;
  v_today_done int := 0;
  v_last date;
  v_need int;
begin
  for i in 0..400 loop
    v_day := v_today - i;
    -- the weekend is stepped over
    continue when pg_catalog.date_part('dow', v_day) in (5, 6);
    select pg_catalog.count(*) into v_done
    from work.task t join work.task_status s on s.id = t.status_id
    where t.owner_id = p_person and t.deleted_at is null and s.meaning = 'done'
      and t.closed_at is not null and core.riyadh_day(t.closed_at) = v_day;
    if v_day = v_today then
      v_today_done := v_done;
    end if;
    -- the number that stood on that day
    v_need := (core.setting_at('work.streak_tasks_a_day', null, v_day) #>> '{}')::int;
    if v_done >= v_need then
      v_days := v_days + 1;
      v_last := coalesce(v_last, v_day);
    elsif v_day <> v_today then
      exit;
    end if;
  end loop;
  -- a weekend day's own work is still shown as today's count
  if core.is_weekend(v_today) then
    select pg_catalog.count(*) into v_today_done
    from work.task t join work.task_status s on s.id = t.status_id
    where t.owner_id = p_person and t.deleted_at is null and s.meaning = 'done'
      and t.closed_at is not null and core.riyadh_day(t.closed_at) = v_today;
  end if;
  v_need := (core.setting_at('work.streak_tasks_a_day', null, v_today) #>> '{}')::int;
  return pg_catalog.jsonb_build_object('days', v_days, 'today_done', v_today_done, 'target', v_need,
    'today_counts', v_today_done >= v_need and not core.is_weekend(v_today),
    'last_counted_on', v_last);
end
$$;
