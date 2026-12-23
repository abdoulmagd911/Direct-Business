-- Landing 84 (1 of 4) — My day and tasks: more fixed values become settings (V740 to V742). Forward-only (V103): every
-- function changed here is the statement the database held, with only the lines that held the value changed.
--   work.todays_three_each     how many tasks each group of Today's Three holds (3)
--   work.streak_tasks_a_day    how many done tasks make a streak day (3); read for each day, so a day already counted
--                              keeps the number that stood on it
--   work.urgent_within_days    from how many days before its due day a task is urgent (2)
--   work.today_ahead_days      how far ahead My day looks for tasks that are due (7)
--   work.achievement_nudge     which done tasks are asked to be logged as an achievement (a partner's, and High priority)
--   work.quick_times           the time chips, the morning, the end of the day and "Later today" (screens only)
--   notify.snooze              the hour a snoozed notice comes back, how long "For a week" is and the longest snooze
-- The order kinds of task are listed in on My day is the order of the list in Settings (api.my_day → kinds).
-- Tests: MORE-01, MORE-02.

-- ================================================================ what the new settings may hold
create function core.setting_limits_check() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v jsonb := new.value;
  bad text;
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
  elsif new.key = 'finance.ageing_days' then
    if not ((v ->> 'first')::int < (v ->> 'second')::int and (v ->> 'second')::int < (v ->> 'third')::int) then
      raise exception using errcode = 'P0001', message = 'setting.ageing_in_order';
    end if;
  end if;
  return new;
end
$$;
comment on function core.setting_limits_check() is
  'Landing 84: a value of these settings is one for everyone, inside the floor and ceiling its definition states, and its parts agree with each other — whatever writes the row.';
revoke all on function core.setting_limits_check() from public;
create trigger setting_limits before insert or update on core.setting
  for each row when (new.deleted_at is null and new.key in (
    'work.todays_three_each', 'work.streak_tasks_a_day', 'work.urgent_within_days', 'work.today_ahead_days',
    'work.achievement_nudge', 'work.quick_times', 'notify.snooze',
    'perf.appraisal_year_start', 'perf.repeat_rule', 'perf.years_back', 'overview.first_year',
    'finance.ageing_days', 'finance.payments_stale_days'))
  execute function core.setting_limits_check();

-- ================================================================ My day
create or replace function my.my_three(p_person uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with each as materialized (
    select (core.setting_at('work.todays_three_each', null, core.riyadh_today()) #>> '{}')::int as n
  ), mine as materialized (
    select t.id, t.number, t.title, t.due_on, t.partner_id, t.project_id, t.status_id, t.starred, d.today,
           st.meaning = 'done' as done, ty.key as type_key, ty.name_en as type_en, ty.name_ar as type_ar,
           case when t.starred then 'important'
                when t.due_on is not null and t.due_on between d.today and d.today + d.urgent then 'short'
                else 'maintenance' end as grp
    from (select core.riyadh_today() as today,
                 (core.setting_at('work.urgent_within_days', null, core.riyadh_today()) #>> '{}')::int as urgent) d
    join work.task t on t.owner_id = p_person and t.deleted_at is null
    join work.task_status st on st.id = t.status_id
    left join work.task_type ty on ty.id = t.type_id
    where not work.task_is_past(t)
      and ((t.closed_at is null and st.meaning not in ('done', 'cancelled'))
           -- done today: it keeps its place, ticked
           or (st.meaning = 'done' and t.closed_at is not null and core.riyadh_day(t.closed_at) = d.today))
  ), imp as materialized (
    select m.id, pg_catalog.row_number() over (order by case m.grp when 'important' then 0 when 'maintenance' then 1 else 2 end,
                                                      m.due_on nulls last, m.number, m.id) as rn
    from mine m
    order by rn limit (select e.n from each e)
  ), sh as materialized (
    select m.id, pg_catalog.row_number() over (order by case when m.grp = 'short' then 0 when m.grp = 'important' then 4
                                                           when m.due_on > m.today then 1
                                                           when m.due_on is not null then 2 else 3 end,
                                                      m.due_on nulls last, m.number, m.id) as rn
    from mine m
    where m.id not in (select i.id from imp i)
    order by rn limit (select e.n from each e)
  ), mt as materialized (
    select m.id, pg_catalog.row_number() over (order by case m.grp when 'maintenance' then 0 else 1 end,
                                                      m.due_on nulls last, m.number, m.id) as rn
    from mine m
    where m.id not in (select i.id from imp i) and m.id not in (select s.id from sh s)
    order by rn limit (select e.n from each e)
  ), shown as (
    select i.id, 'important' as shown_in, i.rn from imp i
    union all select s.id, 'short', s.rn from sh s
    union all select x.id, 'maintenance', x.rn from mt x
  ), picked as (
    select s.shown_in, s.rn, pg_catalog.jsonb_build_object(
             'id', r.id, 'number', r.number, 'title', r.title, 'due_on', r.due_on, 'partner_id', p.id,
             'partner_name', p.trade_name_en, 'client', p.trade_name_en, 'project_id', r.project_id,
             'status_id', r.status_id, 'starred', r.starred,
             'open_action_items', (select pg_catalog.count(*)::int from work.action_item a
                                    where a.task_id = r.id and a.deleted_at is null and a.done_on is null),
             'role', 'owner',
             'group', case when r.due_on < r.today then 'overdue' when r.due_on = r.today then 'today' else 'next' end,
             'carried_over', my.carry_count(p_person, 'work.task', r.id),
             'done', r.done, 'type', r.type_key, 'type_en', r.type_en, 'type_ar', r.type_ar) as row
    from shown s
    join mine r on r.id = s.id
    left join partner.partner p on p.id = r.partner_id and authz.can_see_as(p_person, 'partner.partner', p.id)
  ), counted as (
    -- every open task once; a done one only where it is shown
    select coalesce(s.shown_in, m.grp) as grp from mine m left join shown s on s.id = m.id
    where not m.done or s.id is not null
  )
  select pg_catalog.jsonb_build_object(
    'important', coalesce((select pg_catalog.jsonb_agg(k.row order by k.rn) from picked k where k.shown_in = 'important'), '[]'::jsonb),
    'short', coalesce((select pg_catalog.jsonb_agg(k.row order by k.rn) from picked k where k.shown_in = 'short'), '[]'::jsonb),
    'maintenance', coalesce((select pg_catalog.jsonb_agg(k.row order by k.rn) from picked k where k.shown_in = 'maintenance'), '[]'::jsonb),
    'totals', pg_catalog.jsonb_build_object(
      'important', (select pg_catalog.count(*)::int from counted c where c.grp = 'important'),
      'short', (select pg_catalog.count(*)::int from counted c where c.grp = 'short'),
      'maintenance', (select pg_catalog.count(*)::int from counted c where c.grp = 'maintenance')))
$$;

create or replace function my.my_tasks(p_person uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', t.id, 'number', t.number, 'title', t.title, 'due_on', t.due_on, 'partner_id', p.id,
           'partner_name', p.trade_name_en, 'client', p.trade_name_en, 'project_id', t.project_id, 'status_id', t.status_id,
           'starred', t.starred,
           'open_action_items', (select pg_catalog.count(*)::int from work.action_item a
                                  where a.task_id = t.id and a.deleted_at is null and a.done_on is null),
           'role', case when t.owner_id = p_person then 'owner' else 'helper' end,
           'group', case when t.owner_id is distinct from p_person then 'helping'
                         when t.due_on < d.today then 'overdue' when t.due_on = d.today then 'today' else 'next' end,
           'carried_over', my.carry_count(p_person, 'work.task', t.id),
           'type', ty.key, 'type_en', ty.name_en, 'type_ar', ty.name_ar)
           order by t.owner_id is distinct from p_person, t.due_on, t.number), '[]'::jsonb)
  from (select core.riyadh_today() as today,
               (core.setting_at('work.today_ahead_days', null, core.riyadh_today()) #>> '{}')::int as ahead) d
  -- V661 (the Architect, 1 Nov): a starred task is on the Today list whatever its due day, undated included
  join work.task t on t.deleted_at is null and t.closed_at is null
                  and ((t.due_on is not null and t.due_on <= d.today + d.ahead) or t.starred)
                  and (t.owner_id = p_person
                       or exists (select 1 from work.task_helper h
                                  where h.task_id = t.id and h.person_id = p_person and h.deleted_at is null))
  left join partner.partner p on p.id = t.partner_id and authz.can_see_as(p_person, 'partner.partner', p.id)
  left join work.task_type ty on ty.id = t.type_id
  -- Landing 34b: a task whose status means done or cancelled is not current, whatever its closed stamp says
  join work.task_status st on st.id = t.status_id and st.meaning not in ('done', 'cancelled')
  where not work.task_is_past(t)
$$;

create or replace function my.my_day(p_scope text DEFAULT 'me'::text, p_limit integer DEFAULT 7, p_offset integer DEFAULT 0, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('my_day', 'view');
  scope text := coalesce(p_scope, 'me');
  lim int := greatest(1, least(coalesce(p_limit, 7), 200));
  off int := greatest(coalesce(p_offset, 0), 0);
begin
  if scope not in ('me', 'team', 'workspace') then
    raise exception using errcode = 'P0001', message = 'my_day.scope_invalid', detail = scope;
  end if;
  return pg_catalog.jsonb_build_object(
    'scope', scope, 'day', core.riyadh_today(),
    -- Landing 68 (B2): how this person reads "The rest of today" — their own choice, else the setting's
    'rest_view', my.rest_view(me),
    -- Landing 84: the kinds of task in the order of the list in Settings, which "The rest of today" follows
    'kinds', (select coalesce(pg_catalog.jsonb_agg(ty.key order by ty.sort, ty.name_en), '[]'::jsonb)
              from work.task_type ty where ty.deleted_at is null),
    'notes', coalesce((
      select pg_catalog.jsonb_agg(my.note_row(y.n, me) order by y.d desc, y.at desc, y.id)
      from (select n as n, coalesce(n.carried_to, n.happened_on) as d, n.logged_at as at, n.id
            from my.note n where my.in_scope(n, scope, me) and not my.captured_as_reminder(n.id)
            order by 2 desc, 3 desc, 4 limit lim offset off) y), '[]'::jsonb),
    -- deferred: the same notes, a day still ahead — in_scope's own rule (who sees it), with the date flipped
    'deferred', coalesce((
      select pg_catalog.jsonb_agg(my.note_row(y.n, me) order by y.d desc, y.at desc, y.id)
      from (select n as n, coalesce(n.carried_to, n.happened_on) as d, n.logged_at as at, n.id
            from my.note n
            where n.deleted_at is null and n.done_at is null
              and coalesce(n.carried_to, n.happened_on) > core.riyadh_today()
              and not my.captured_as_reminder(n.id)
              and case scope
                    when 'me' then n.person_id = me
                    when 'team' then n.person_id <> me
                                     and ((n.visibility = 'team'
                                           and (my.team_sees(n.person_id, me)
                                                or exists (select 1 from core.person p join core.role r on r.id = p.role_id
                                                           where p.id = me and r.is_admin)))
                                          -- V524: a note shared with the reader by name sits with their team's notes
                                          or (n.visibility = 'person' and me = any(n.shared_with)))
                    else n.person_id <> me and n.visibility = 'workspace' end
              and my.note_visible(n.id, me)
            order by 2 desc, 3 desc, 4 limit lim) y), '[]'::jsonb),
    'notes_total', (select pg_catalog.count(*)::int from my.note n
                    where my.in_scope(n, scope, me) and not my.captured_as_reminder(n.id)),
    'more', exists (select 1 from my.note n
                    where my.in_scope(n, scope, me) and not my.captured_as_reminder(n.id) offset off + lim),
    'since', case when p_since is null then '[]'::jsonb else coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'count', x.k) order by x.kind)
      from (select case n.visibility when 'team' then 'team_notes' when 'person' then 'shared_notes'
                                     else 'workspace_notes' end as kind,
                   pg_catalog.count(*)::int as k
            from my.note n
            where n.person_id <> me and n.visibility <> 'private' and n.logged_at > p_since
              and (my.in_scope(n, 'team', me) or my.in_scope(n, 'workspace', me))
            group by 1) x), '[]'::jsonb) end,
    -- D3: my open tasks by their Riyadh due day — Overdue, Today, This week (to Saturday) — past work never (V491)
    'tasks', case when scope = 'me' then my.my_tasks(me) else '[]'::jsonb end,
    -- Landing 34b: Today's three, picked by the database from ALL my own open tasks (my.my_three)
    'three', case when scope = 'me' then my.my_three(me) end,
    -- what a wrap-up carried to today (Stage 1)
    'carried_over', case when scope = 'me' then my.carried_over(me) else '[]'::jsonb end,
    'reminders', case when scope = 'me' then coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.id, 'note_id', r.note_id, 'remind_at', r.remind_at,
               'text', r.text, 'about', (select work.about_of(n.about_table, n.about_id, me) from my.note n where n.id = r.note_id))
               order by r.remind_at, r.id)
      from (select * from core.reminder r0
            where r0.person_id = me and r0.deleted_at is null and r0.sent_at is null
            order by r0.remind_at, r0.id limit lim) r), '[]'::jsonb) else '[]'::jsonb end);
end
$$;

-- ================================================================ the streak, and what is asked to be logged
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
    continue when core.is_weekend(v_day);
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

create or replace function work.weekly_unlogged_list(p_person uuid, p_show_routine boolean DEFAULT false)
returns TABLE(task_id uuid, task_number text, title text, closed_at timestamp with time zone, owner_id uuid, day date, this_week boolean, partner_id uuid, partner_name_en text, partner_name_ar text, routine boolean)
language sql stable security definer set search_path = ''
as $$
  with asks as (
    select core.setting_at('work.achievement_nudge', null, core.riyadh_today()) as v
  ), wk as (
    select my.week_start(core.riyadh_today()) as from_day
  ), done_meaning as (
    select s.id from work.task_status s where s.meaning = 'done' and s.deleted_at is null limit 1
  ), rows as (
    select t.id, t.number, t.title, t.closed_at, t.owner_id, core.riyadh_day(t.closed_at) as closed_day,
           t.partner_id, p.trade_name_en, p.trade_name_ar,
           (((k.v ->> 'partner')::boolean and t.partner_id is not null)
            or coalesce(k.v -> 'priorities' operator(pg_catalog.?) pr.key, false)) as eligible
    from work.task t cross join asks k
    left join partner.partner p on p.id = t.partner_id
    left join work.priority pr on pr.id = t.priority_id
    where t.owner_id = p_person and t.deleted_at is null and t.closed_at is not null
      and t.status_id = (select id from done_meaning)
      and not t.dismissed_from_nudge
      and (t.nudge_later_until is null or t.nudge_later_until <= core.riyadh_today())
      and not exists (select 1 from perf.achievement a where a.source_task_id = t.id and a.deleted_at is null)
      and (p_show_routine or ((k.v ->> 'partner')::boolean and t.partner_id is not null)
           or coalesce(k.v -> 'priorities' operator(pg_catalog.?) pr.key, false))
  )
  select r.id, r.number, r.title, r.closed_at, r.owner_id, r.closed_day,
         r.closed_day between (select from_day from wk) and (select from_day from wk) + 6,
         r.partner_id, r.trade_name_en, r.trade_name_ar, not r.eligible
  from rows r
  order by r.closed_day between (select from_day from wk) and (select from_day from wk) + 6 desc,
           r.closed_at desc, r.number
$$;

-- ================================================================ the bell
create or replace function notify.snooze(p_ids uuid[], p_until timestamp with time zone)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  n int;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if p_until is null or p_until <= core.clock() then
    raise exception using errcode = 'P0001', message = 'notify.snooze_in_the_past';
  end if;
  if p_until > core.clock() + pg_catalog.make_interval(days =>
       (core.setting_at('notify.snooze', null, core.riyadh_today()) ->> 'longest_days')::int) then
    raise exception using errcode = 'P0001', message = 'notify.snooze_too_far';
  end if;
  update notify.notification set snoozed_until = p_until where person_id = me and id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end
$$;

-- ================================================================ what every page is told
create or replace function core.app_settings()
returns jsonb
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
    -- Landing 84: the values the screens count with, one source each
    'work.todays_three_each', core.setting_at('work.todays_three_each', null, core.riyadh_today()),
    'work.urgent_within_days', core.setting_at('work.urgent_within_days', null, core.riyadh_today()),
    'work.achievement_nudge', core.setting_at('work.achievement_nudge', null, core.riyadh_today()),
    'work.quick_times', core.setting_at('work.quick_times', null, core.riyadh_today()),
    'notify.snooze', core.setting_at('notify.snooze', null, core.riyadh_today()),
    'overview.first_year', core.setting_at('overview.first_year', null, core.riyadh_today()),
    'finance.payments_stale_days', core.setting_at('finance.payments_stale_days', null, core.riyadh_today()),
    'perf.appraisal_start', perf.appraisal_cycle_start(core.riyadh_today()),
    -- Landing 72: whether the door gives one answer
    'auth.sign_in_one_answer', core.sign_in_one_answer(),
    -- Landing 80: the modes and accents offered
    'app.look', core.setting_at('app.look', null, core.riyadh_today()))
$$;
