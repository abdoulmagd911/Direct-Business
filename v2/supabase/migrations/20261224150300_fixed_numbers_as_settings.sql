-- Landing 83 — fixed numbers become settings (V735 to V738). Forward-only (V103): every function changed here is the
-- statement the database held, with only the lines that held the number changed; no signature changes.
--   (1) work.weekend_days (Settings › Work; Friday and Saturday at the start): the days off. Read for the day it is
--       asked about, so a past month's pace keeps the weekend it had.
--   (2) work.review_day (Settings › Work; Thursday at the start): the day the weekly bell rings and "Later" ends.
--   (3) auth.sign_in_lock (Settings › People & access; 5 wrong passwords, 15 minutes, 20 checks at the start): the lock of
--       V172. A protection: a floor and a ceiling for each number, held by a trigger on the table itself, so no door —
--       not even one that skips api.setting_set — stores a value outside them or a value that switches the lock off.
-- Tests: DAYS-01, RVDAY-01, LOCK-04.

-- ================================================================ the days, read
create function core.day_number(p_name text) returns int
language sql immutable parallel safe set search_path = ''
as $$
  select pg_catalog.array_position(
    array['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], p_name) - 1
$$;
comment on function core.day_number(text) is
  'Landing 83: a weekday''s number (0 Sunday … 6 Saturday), from its name as the settings store it.';
revoke all on function core.day_number(text) from public;

create function core.is_weekend(p_day date) returns boolean
language sql stable security definer set search_path = ''
as $$
  select core.setting_at('work.weekend_days', null, p_day)
         operator(pg_catalog.?) (array['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
                                       'saturday'])[pg_catalog.date_part('dow', p_day)::int + 1]
$$;
comment on function core.is_weekend(date) is
  'Landing 83: whether a day is one of the weekend days in force on that day (work.weekend_days).';
revoke all on function core.is_weekend(date) from public;
-- the functions that count days for a signed-in person run as that person
grant execute on function core.is_weekend(date) to authenticated;

create function core.is_review_day(p_day date) returns boolean
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.date_part('dow', p_day)::int
         = core.day_number(core.setting_at('work.review_day', null, p_day) #>> '{}')
$$;
comment on function core.is_review_day(date) is
  'Landing 83: whether a day is the weekly review day in force on that day (work.review_day).';
revoke all on function core.is_review_day(date) from public;

-- ================================================================ what the three settings may hold
create function core.fixed_numbers_check() returns trigger
language plpgsql set search_path = ''
as $$
declare
  days text[] := array['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  n int;
  r record;
begin
  -- one value for everyone: nobody's department is known at the door, and the team works one week
  if new.department_id is not null then
    raise exception using errcode = 'P0001', message = 'setting.for_everyone', detail = new.key;
  end if;
  if new.key = 'work.weekend_days' then
    if pg_catalog.jsonb_typeof(new.value) is distinct from 'array' then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
    select pg_catalog.count(distinct d) into n
    from pg_catalog.jsonb_array_elements_text(new.value) d where d = any (days);
    -- at least one day off and at least one working day, each a day of the week, none twice
    if n <> pg_catalog.jsonb_array_length(new.value) or n not between 1 and 6 then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
  elsif new.key = 'work.review_day' then
    if (new.value #>> '{}') is null or not (new.value #>> '{}') = any (days) then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
  elsif new.key = 'auth.sign_in_lock' then
    for r in select * from (values ('tries', 3, 10), ('minutes', 10, 60), ('checks', 10, 40)) as b (name, low, high) loop
      if (case when pg_catalog.jsonb_typeof(new.value -> r.name) is distinct from 'number' then true
               else (new.value ->> r.name)::numeric not between r.low and r.high
                    or (new.value ->> r.name)::numeric % 1 <> 0 end) then
        raise exception using errcode = 'P0001', message = 'setting.invalid_value',
          detail = r.name || ': ' || r.low || ' – ' || r.high;
      end if;
    end loop;
  end if;
  return new;
end
$$;
comment on function core.fixed_numbers_check() is
  'Landing 83: the weekend leaves a working day and a day off, the review day is a day, and the sign-in lock stays inside its floor and ceiling — whatever writes the row.';
revoke all on function core.fixed_numbers_check() from public;
create trigger fixed_numbers before insert or update on core.setting
  for each row when (new.key in ('work.weekend_days', 'work.review_day', 'auth.sign_in_lock') and new.deleted_at is null)
  execute function core.fixed_numbers_check();

-- ================================================================ (1) the weekend

create or replace function core.next_working_day(p_day date) returns date
language plpgsql stable set search_path = ''
as $$
declare
  d date := p_day + 1;
begin
  -- the weekend always leaves a working day, so one is met within the week; the bound only stops a loop
  while core.is_weekend(d) and d < p_day + 14 loop
    d := d + 1;
  end loop;
  return d;
end
$$;

create or replace function my.next_week_day(p_day date) returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  nxt date := core.next_working_day(p_day);
  ws int := case coalesce(core.setting_at('work.week_starts_on', null, nxt) #>> '{}', 'sunday')
              when 'saturday' then 6 when 'monday' then 1 else 0 end;
  d date := nxt + (7 - ((pg_catalog.date_part('dow', nxt)::int - ws + 7) % 7));
begin
  while core.is_weekend(d) loop
    d := d + 1;
  end loop;
  return d;
end
$$;

create or replace function perf.working_days(p_from date, p_to date) returns integer
language sql stable set search_path = ''
as $$
  select pg_catalog.count(*)::int
  from pg_catalog.generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  where not core.is_weekend(d::date)
$$;

create or replace function perf.kpi_pace(p_month date DEFAULT NULL::date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  today date := core.riyadh_today();
  m date := pg_catalog.date_trunc('month', coalesce(p_month, today)::timestamp)::date;
  m_end date := (m + interval '1 month' - interval '1 day')::date;
  total int := perf.working_days(m, m_end);
  passed int := case when today < m then 0 else perf.working_days(m, least(today, m_end)) end;
  share numeric := case when total > 0 then passed::numeric / total else 0 end;
  rows jsonb;
  hidden int;
begin
  with ach as (
    select a.plan_id, a.category_id, ac.parent_id, a.happened_on, a.deal_value,
           coalesce(a.project_id, tk.project_id) as project_id
    from perf.achievement a
    join perf.achievement_category ac on ac.id = a.category_id
    left join work.task tk on tk.id = a.source_task_id and tk.deleted_at is null
    where a.deleted_at is null and not a.draft and a.happened_on >= m and a.happened_on <= m_end
  ),
  tgt as (
    select t.id, t.plan_id, t.category_id, t.target_count, t.target_value, c.code, c.name_en, c.name_ar, c.sort,
           p.department_id, d.name_en as department_en, d.name_ar as department_ar
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal' and not c.kpi_hidden
    join core.department d on d.id = p.department_id
    where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id)
  ),
  kpi as (
    select t.*, x.measure, x.target,
           (select case x.measure when 'count' then pg_catalog.count(*)::numeric
                                  else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from ach a
            where a.plan_id = t.plan_id and (a.category_id = t.category_id or a.parent_id = t.category_id)) as actual
    from tgt t
    cross join lateral (
      select 'count'::text as measure, t.target_count::numeric as target
      where t.target_count > 0 or t.target_value is null
      union all
      select 'value', t.target_value where t.target_value is not null
    ) x
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', k.id::text || ':' || k.measure, 'target_id', k.id, 'plan_id', k.plan_id, 'category_id', k.category_id,
      'code', k.code, 'name_en', k.name_en, 'name_ar', k.name_ar, 'measure', k.measure,
      'department_id', k.department_id, 'department_en', k.department_en, 'department_ar', k.department_ar,
      'target', k.target, 'actual', k.actual,
      'pace', perf.pace_pct(k.actual, k.target, share),
      'status', perf.pace_status(perf.pace_pct(k.actual, k.target, share), k.target, share),
      'responsible', (
        select pg_catalog.jsonb_build_object(
          'id', x.id, 'full_name_en', x.full_name_en, 'full_name_ar', x.full_name_ar, 'nickname_en', x.nickname_en,
          'display_name_en', pr.display_name_en, 'display_name_ar', pr.display_name_ar)
        from perf.kpi_responsible r
        join core.person x on x.id = r.person_id
        left join core.person_profile pr on pr.person_id = x.id
        where r.plan_id = k.plan_id and r.category_id = k.category_id and r.deleted_at is null),
      'daily', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('day', g.day, 'value', g.value) order by g.day)
        from (select a.happened_on as day,
                     case k.measure when 'count' then pg_catalog.count(*)::numeric
                                    else coalesce(pg_catalog.sum(a.deal_value), 0) end as value
              from ach a
              where a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
              group by a.happened_on) g), '[]'::jsonb),
      'initiatives', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', g.id, 'name', g.name, 'count', g.n)
                                    order by g.n desc, g.name)
        from (select pj.id, pj.name, pg_catalog.count(*)::int as n
              from ach a
              join work.project pj on pj.id = a.project_id and pj.deleted_at is null
              where a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
                and work.sees_department(me, pj.department_id)
              group by pj.id, pj.name) g), '[]'::jsonb))
      order by k.department_en, k.sort, k.code, k.measure), '[]'::jsonb)
  into rows
  from kpi k;

  -- the month's targets that sit in a draft plan: not KPIs yet, and said so on the page
  select pg_catalog.count(*)::int into hidden
  from perf.target t
  join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status = 'draft'
  join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
  where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id);

  return pg_catalog.jsonb_build_object(
    'month', m, 'today', today, 'working_days', total, 'days_passed', passed, 'share', pg_catalog.round(share, 4),
    'bands', perf.pace_bands(),
    'years', pg_catalog.jsonb_build_array(pg_catalog.date_part('year', today)::int - 2,
                                           pg_catalog.date_part('year', today)::int - 1,
                                           pg_catalog.date_part('year', today)::int),
    'can_edit', authz.level('settings.performance') = 'full',
    'can_see_projects', authz.level('projects') <> 'none',
    'draft_hidden', hidden,
    'days', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'day', d::date, 'working', not core.is_weekend(d::date),
        'share', case when total > 0 then pg_catalog.round(perf.working_days(m, d::date)::numeric / total, 4) else 0 end)
        order by d)
      from pg_catalog.generate_series(m::timestamp, m_end::timestamp, interval '1 day') d),
    'counts', pg_catalog.jsonb_build_object(
      'on_track', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'on_track'),
      'at_risk', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'at_risk'),
      'behind', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'behind')),
    'rows', rows);
end
$$;

create or replace function work.occurs_on(p_rule jsonb, p_start date, p_day date) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  freq text := p_rule ->> 'freq';
  n int := coalesce((p_rule ->> 'interval')::int, 1);
  dow int := pg_catalog.date_part('dow', p_day)::int;
  months int;
  md int;
  last_day int;
begin
  if p_day < p_start then
    return false;
  end if;
  if freq = 'daily' then
    if coalesce((p_rule ->> 'working_days')::boolean, false) and core.is_weekend(p_day) then
      return false;
    end if;
    return (p_day - p_start) % n = 0;
  elsif freq = 'weekly' then
    if not (case when p_rule ? 'weekdays'
                 then exists (select 1 from pg_catalog.jsonb_array_elements_text(p_rule -> 'weekdays') d where d::int = dow)
                 else dow = pg_catalog.date_part('dow', p_start)::int end) then
      return false;
    end if;
    return ((p_day - (p_start - pg_catalog.date_part('dow', p_start)::int)) / 7) % n = 0;
  end if;
  months := case freq when 'monthly' then n when 'quarterly' then 3 * n else 12 * n end;
  if ((pg_catalog.date_part('year', p_day)::int * 12 + pg_catalog.date_part('month', p_day)::int)
      - (pg_catalog.date_part('year', p_start)::int * 12 + pg_catalog.date_part('month', p_start)::int)) % months <> 0 then
    return false;
  end if;
  md := coalesce((p_rule ->> 'month_day')::int, pg_catalog.date_part('day', p_start)::int);
  last_day := pg_catalog.date_part('day', (pg_catalog.make_date(pg_catalog.date_part('year', p_day)::int,
                                                                pg_catalog.date_part('month', p_day)::int, 1)
                                           + interval '1 month' - interval '1 day'))::int;
  return pg_catalog.date_part('day', p_day)::int = least(md, last_day);
end
$$;

create or replace function work.streak_of(p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := core.riyadh_today();
  v_day date := v_today;
  v_done int;
  v_days int := 0;
  v_today_done int := 0;
  v_last date;
begin
  for i in 0..400 loop
    v_day := v_today - i;
    -- the weekend is stepped over
    continue when core.is_weekend(v_day);
    select pg_catalog.count(*) into v_done
    from work.task t join work.task_status s on s.id = t.status_id
    where t.owner_id = p_person and t.deleted_at is null and s.meaning = 'done'
      and t.closed_at is not null and core.riyadh_day(t.closed_at) = v_day;
    if v_day = v_today then
      v_today_done := v_done;
    end if;
    if v_done >= 3 then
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
  return pg_catalog.jsonb_build_object('days', v_days, 'today_done', v_today_done, 'target', 3,
    'today_counts', v_today_done >= 3 and not core.is_weekend(v_today),
    'last_counted_on', v_last);
end
$$;

-- ================================================================ (2) the weekly review day

create or replace function notify.alert_weekly_unlogged() returns SETOF notify.alert
language sql stable security definer set search_path = ''
as $$
  select p.id,
         'weekly_unlogged:' || core.riyadh_today(),
         null::text, null::uuid,
         'alert.weekly_unlogged',
         pg_catalog.jsonb_build_object(
           'count', (select pg_catalog.count(*)::int from work.weekly_unlogged_list(p.id)))
  from core.person p
  where p.kind = 'staff' and p.active and p.can_sign_in and p.deleted_at is null
    and core.is_review_day(core.riyadh_today())
    and pg_catalog.date_part('hour', core.clock() at time zone 'Asia/Riyadh')
        = pg_catalog.split_part(coalesce(core.setting_at('nudge.weekly_time', null, core.riyadh_today()) #>> '{}',
                                         '11:00'), ':', 1)::int
    and exists (select 1 from work.weekly_unlogged_list(p.id))
$$;

create or replace function work.task_nudge_later(p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  t work.task := work.task_editable(p_id);
  today date := core.riyadh_today();
  next_review date;
  req uuid;
begin
  -- the next review day after today, never today itself; two weeks reach it even across a change of the day
  select pg_catalog.min(d)::date into next_review
  from pg_catalog.generate_series((today + 1)::timestamp, (today + 14)::timestamp, interval '1 day') d
  where core.is_review_day(d::date);
  if t.nudge_later_until = next_review then
    return pg_catalog.jsonb_build_object('id', t.id, 'request_id', null, 'nudge_later_until', t.nudge_later_until,
                                         'version', t.version);
  end if;
  req := audit.begin('ui', 'task.nudge_later', pg_catalog.jsonb_build_object('number', t.number));
  update work.task set nudge_later_until = next_review where id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req, 'nudge_later_until', next_review,
                                       'version', (select x.version from work.task x where x.id = p_id));
end
$$;

-- the bell's hourly job ran over UTC's Wednesday and Thursday, which hold Riyadh's Thursday; the review day may be any day
-- now, so it runs every hour, and the bell's own guards (the review day in Riyadh, the nudge hour) decide
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('notify-weekly-unlogged', '0 * * * *', 'select notify.generate_weekly_unlogged()');
  end if;
end $$;

-- ================================================================ (3) the sign-in lock

create or replace function core.sign_in_limited(p_email text) returns text
language sql stable security definer set search_path = ''
as $$
  with lock as (
    select (v ->> 'tries')::int as tries, (v ->> 'checks')::int as checks,
           pg_catalog.make_interval(mins => (v ->> 'minutes')::int) as minutes
    from core.setting_at('auth.sign_in_lock', null, core.riyadh_today()) v),
  since as (
    select greatest(
      core.clock() - 2 * (select l.minutes from lock l),
      (select pg_catalog.max(a.password_set_at) from core.person_auth a
       where a.email operator(extensions.=) p_email::extensions.citext),
      (select pg_catalog.max(o.at) from core.sign_in_log o
       where o.email operator(extensions.=) p_email::extensions.citext and o.result = 'ok'
         and o.at > core.clock() - 2 * (select l.minutes from lock l))) as t),
  recent as (
    select l.at, l.result
    from core.sign_in_log l, since s
    where l.email operator(extensions.=) p_email::extensions.citext and l.at > s.t
      and l.result not in ('ok', 'signed_out')),
  tries as (select r.at from recent r
            where r.result = 'wrong_password'
               -- Landing 72: with one answer at the door, an e-mail not listed or switched off is locked like any other
               or (r.result in ('not_listed', 'switched_off') and core.sign_in_one_answer())
            order by r.at desc limit (select l.tries from lock l))
  select case
    when (select pg_catalog.count(*) from tries) = (select l.tries from lock l)
         and (select pg_catalog.max(t.at) - pg_catalog.min(t.at) from tries t) <= (select l.minutes from lock l)
         and core.clock() < (select pg_catalog.max(t.at) from tries t) + (select l.minutes from lock l) then 'locked'
    when (select pg_catalog.count(*) from recent r where r.at > core.clock() - (select l.minutes from lock l))
         >= (select l.checks from lock l)
      then 'rate_limited'
  end
$$;

-- ================================================================ what every page is told

create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    -- Landing 71: the first day of the week, for the calendars and the weekly review's door
    'work.week_starts_on', core.setting_at('work.week_starts_on', null, core.riyadh_today()),
    -- Landing 83: the days off and the review day, for the screens that name a day; how long a locked e-mail waits, for
    -- the sign-in page's own words (the other numbers of the lock stay with the admins)
    'work.weekend_days', core.setting_at('work.weekend_days', null, core.riyadh_today()),
    'work.review_day', core.setting_at('work.review_day', null, core.riyadh_today()),
    'auth.sign_in_lock_minutes', core.setting_at('auth.sign_in_lock', null, core.riyadh_today()) -> 'minutes',
    -- Landing 72: whether the door gives one answer
    'auth.sign_in_one_answer', core.sign_in_one_answer(),
    -- Landing 80: the modes and accents offered
    'app.look', core.setting_at('app.look', null, core.riyadh_today()))
$$;
