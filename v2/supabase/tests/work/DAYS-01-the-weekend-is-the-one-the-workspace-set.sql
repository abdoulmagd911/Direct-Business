-- DAYS-01 — the weekend days are a setting (Landing 83, V735): Friday and Saturday until an admin says otherwise; then
-- everything that steps over the weekend steps over the admin's days — the next working day, next week, the working
-- days of a month and the KPI pace built on them, a template "on working days", the streak — each for the days from
-- the change on, never for the days before it. A week with no working day, or none off, is refused, and so is one
-- team's own weekend; only an admin changes it, and Activity shows the change. Fixed dates; every value is made up.
-- Sabotages: supabase/tests/sabotage/the-next-working-day-ignores-the-setting.sql, next-week-ignores-the-weekend-set.sql,
-- the-working-days-ignore-the-setting.sql, the-pace-calendar-ignores-the-weekend-set.sql,
-- a-template-ignores-the-weekend-set.sql, a-streak-ignores-the-weekend-set.sql, a-new-weekend-rewrites-the-past.sql,
-- a-weekend-of-seven-days-is-stored.sql, one-team-keeps-its-own-weekend.sql, the-screens-are-not-told-the-weekend.sql.
select set_config('v2.test_now', '2026-11-01 10:00:00+03', true);  -- a Sunday
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);

select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(api.app_settings() -> 'work.weekend_days', '["friday", "saturday"]'::jsonb,
  'until an admin sets them, the weekend is Friday and Saturday');
select test.raises($$select api.setting_set('work.weekend_days', null, '["sunday"]', core.riyadh_today(), 'made up')$$,
  '42501', 'a manager does not move the weekend');

select test.as_owner();
-- 5 Nov 2026 is a Thursday
select test.eq(core.next_working_day(date '2026-11-05'), date '2026-11-08', 'after a Thursday comes Sunday');
select test.eq(perf.working_days(date '2026-11-01', date '2026-11-30'), 22, 'November has 22 working days');
select test.eq(perf.working_days(date '2026-10-01', date '2026-10-31'), 21, 'October has 21');

select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.setting_set('work.weekend_days', null, '[]', core.riyadh_today(), 'made up')$$,
  'P0001', 'a week with no day off is refused', 'setting.invalid_value');
select test.raises($$select api.setting_set('work.weekend_days', null, '["someday"]', core.riyadh_today(), 'made up')$$,
  'P0001', 'a day that is no day is refused', 'setting.invalid_value');
select test.raises(format($$select api.setting_set('work.weekend_days', %L, '["friday"]', core.riyadh_today(),
                                                   'made up')$$, test.department('commercial')),
  'P0001', 'one team does not keep a weekend of its own', 'setting.for_everyone');
select test.runs($$select api.setting_set('work.weekend_days', null, '["saturday", "sunday"]', core.riyadh_today(),
                                          'made up: Saturday and Sunday off')$$, 'an admin moves the weekend');
select test.ok(exists (
  select 1 from jsonb_array_elements(api.settings_log()) r
  where r ->> 'label_key' = 'setting.changed' and r -> 'label_args' ->> 'key' = 'work.weekend_days'
    and r ->> 'actor_id' = current_setting('t.admin') and r ->> 'reason' = 'made up: Saturday and Sunday off'),
  'Activity says who moved it and why');

-- the table itself refuses what the door refuses, whoever writes
select test.as_owner();
select test.raises($$insert into core.setting (key, value, valid_from, reason, created_by) values ('work.weekend_days',
    '["sunday","monday","tuesday","wednesday","thursday","friday","saturday"]', date '2026-12-01', 'made up',
    current_setting('t.admin')::uuid)$$,
  'P0001', 'a week with no working day is refused by the table', 'setting.invalid_value');
select test.raises($$insert into core.setting (key, value, valid_from, reason, created_by) values ('work.weekend_days',
    '["friday", "friday"]', date '2026-12-01', 'made up', current_setting('t.admin')::uuid)$$,
  'P0001', 'the same day twice is refused by the table', 'setting.invalid_value');

-- every reader follows it, from its first day on
select test.eq(core.next_working_day(date '2026-11-05'), date '2026-11-06', 'after a Thursday now comes Friday');
select test.eq(core.next_working_day(date '2026-11-06'), date '2026-11-09', 'and after a Friday, Monday');
select test.eq(my.next_week_day(date '2026-11-03'), date '2026-11-09',
  'next week starts on the Sunday, which is off now: its work begins on the Monday');
select test.eq(perf.working_days(date '2026-11-01', date '2026-11-30'), 21, 'November now has 21 working days');
select test.eq(perf.working_days(date '2026-10-01', date '2026-10-31'), 21, 'October keeps the weekend it had');
select test.eq(core.is_weekend(date '2026-10-30'), true, 'a Friday in October is still a day off');
select test.eq(work.occurs_on('{"freq": "daily", "working_days": true}', date '2026-11-01', date '2026-11-06'), true,
  'a template on working days falls on a Friday now');
select test.eq(work.occurs_on('{"freq": "daily", "working_days": true}', date '2026-11-01', date '2026-11-08'), false,
  'and not on a Sunday');

select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(api.app_settings() -> 'work.weekend_days', '["saturday", "sunday"]'::jsonb,
  'everyone''s screens are told the new weekend');
select test.eq((select string_agg(d ->> 'day', ' ' order by d ->> 'day')
                from jsonb_array_elements(api.kpi_pace(date '2026-11-01') -> 'days') d
                where not (d ->> 'working')::boolean and d ->> 'day' <= '2026-11-08'),
  '2026-11-01 2026-11-07 2026-11-08', 'the KPI pace marks the same days off');

-- the streak steps over the new weekend: three done on Friday 6 and on Monday 9, nothing on the two days between
select set_config('v2.test_now', '2026-11-09 18:00:00+03', true);
select test.as_owner();
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_days', 'Test Days Desk', 'فريق أيام الاختبار');
update core.person set team_id = (select id from core.team where code = 'test_days')
where id = current_setting('t.mgr')::uuid;
create function pg_temp.finish(p_owner uuid, p_day date) returns void language plpgsql as $$
declare
  v_id uuid;
begin
  for i in 1..3 loop
    perform test.as_person(p_owner);
    v_id := (api.task_create(jsonb_build_object('title', 'Made-up day task ' || p_day || ' ' || i,
              'owner_id', p_owner, 'work_type', 'internal')) ->> 'id')::uuid;
    perform api.task_status_set(v_id, 'done');
    perform test.act(p_owner);
    update work.task set closed_at = (p_day::text || ' 12:00:00+03')::timestamptz where id = v_id;
    perform test.done();
  end loop;
end $$;
grant execute on function pg_temp.finish(uuid, date) to public;
select pg_temp.finish(current_setting('t.mgr')::uuid, date '2026-11-06');
select pg_temp.finish(current_setting('t.mgr')::uuid, date '2026-11-09');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq((api.my_streak() ->> 'days')::int, 2, 'a streak runs from Friday to Monday across the new weekend');
select test.as_owner();
