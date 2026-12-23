-- MORE-01 — Landing 84 (V740, V741): the numbers My day counts with are settings. How many each group of Today's Three
-- holds (3), from how many days ahead a task is urgent (2), how far ahead the open tasks reach (7) and how many done
-- tasks make a streak day (3) each start at the value they had, and every reader follows the admin's number at once —
-- the streak from the day of the change on, never for the days before it. The order of the kinds of task is the order in
-- Settings. A clock fixed by the test; every value is made up.
-- Sabotages: supabase/tests/sabotage/todays-three-ignores-the-number-set.sql, urgent-ignores-the-days-set.sql,
-- the-open-tasks-ignore-the-days-ahead-set.sql, a-streak-ignores-the-number-set.sql,
-- a-new-streak-number-rewrites-the-past.sql, my-day-names-no-kinds.sql.
select set_config('v2.test_now', '2026-11-18 10:00:00+03', true);  -- a Wednesday
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.a', test.person('Test Numbers Owner', 'member')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_numbers', 'Test Numbers Desk', 'فريق الأرقام');
update core.person set team_id = (select id from core.team where code = 'test_numbers') where id = current_setting('t.a')::uuid;
create function pg_temp.task(p_title text, p_due date) returns uuid language sql as
$$ select (api.task_create(jsonb_build_object('title', p_title, 'owner_id', current_setting('t.a'), 'work_type', 'internal')
             || case when p_due is null then '{}'::jsonb else jsonb_build_object('due_on', p_due) end) ->> 'id')::uuid $$;
create function pg_temp.sizes() returns text language sql as
$$ select concat_ws('/', jsonb_array_length(t -> 'important'), jsonb_array_length(t -> 'short'), jsonb_array_length(t -> 'maintenance'))
   from (select api.my_day('me') -> 'three' as t) x $$;
grant execute on function pg_temp.task(text, date), pg_temp.sizes() to public;

select test.as_person(current_setting('t.a')::uuid);
select pg_temp.task('Made-up due ' || d, d) from unnest(array[date '2026-11-18', '2026-11-20', '2026-11-22', '2026-11-26', '2026-12-10']) d;
select pg_temp.task('Made-up undated ' || i, null) from generate_series(1, 10) i;
select test.eq(pg_temp.sizes(), '3/3/3', 'three in each group to start with');
select test.as_owner();
select test.eq(jsonb_array_length(my.my_tasks(current_setting('t.a')::uuid)), 3, 'the open tasks reach seven days ahead');

-- the limits, and who may
select test.as_person(current_setting('t.a')::uuid);
select test.raises($$select api.setting_set('work.todays_three_each', null, '5', core.riyadh_today(), 'made up')$$,
  '42501', 'only an admin sets them');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.setting_set('work.todays_three_each', null, '0', core.riyadh_today(), 'made up')$$,
  'P0001', 'a group of none is refused', 'setting.invalid_value');

select api.setting_set('work.todays_three_each', null, '2', core.riyadh_today(), 'made up: two each');
select test.as_person(current_setting('t.a')::uuid);
select test.eq(pg_temp.sizes(), '2/2/2', 'each group now holds two');
select test.eq(api.my_day('me') -> 'three' -> 'totals' ->> 'short', '2', 'two days ahead is urgent');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('work.urgent_within_days', null, '4', core.riyadh_today(), 'made up: four days');
select api.setting_set('work.today_ahead_days', null, '30', core.riyadh_today(), 'made up: a month');
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.my_day('me') -> 'three' -> 'totals' ->> 'short', '3', 'now four days ahead is urgent');
select test.eq(api.app_settings() -> 'work.urgent_within_days', '4'::jsonb, 'the screens are told the same number');
select test.as_owner();
select test.eq(jsonb_array_length(my.my_tasks(current_setting('t.a')::uuid)), 5, 'and the open tasks reach a month ahead');

-- the kinds of task in the order Settings gives, not an order of the screen's own
select test.as_person(current_setting('t.a')::uuid);
select test.eq((select string_agg(k, ',' order by o) from jsonb_array_elements_text(api.my_day('me') -> 'kinds') with ordinality x(k, o)),
  (select string_agg(k ->> 'key', ',' order by (k ->> 'sort')::int, k ->> 'name_en') from jsonb_array_elements(api.list('task_type', true)) k),
  'My day names the kinds in the order of the list');

-- the streak: one done on Monday, one on Tuesday; one a day is enough only from the day it was set
create function pg_temp.finish(p_day date) returns void language plpgsql as $$
declare
  v_id uuid;
begin
  perform test.as_person(current_setting('t.a')::uuid);
  v_id := pg_temp.task('Made-up done ' || p_day, null);
  perform api.task_status_set(v_id, 'done');
  perform test.act(current_setting('t.a')::uuid);
  update work.task set closed_at = (p_day::text || ' 12:00:00+03')::timestamptz where id = v_id;
  perform test.done();
end $$;
grant execute on function pg_temp.finish(date) to public;
select pg_temp.finish(d) from unnest(array[date '2026-11-16', '2026-11-17', '2026-11-18']) d;
select test.as_person(current_setting('t.a')::uuid);
select test.eq((api.my_streak() ->> 'days')::int, 0, 'one a day is no streak while three are asked');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('work.streak_tasks_a_day', null, '1', core.riyadh_today(), 'made up: one a day');
select test.as_person(current_setting('t.a')::uuid);
select test.eq((api.my_streak() ->> 'days')::int, 1, 'one is enough from today on; the days before keep the three they were asked');
