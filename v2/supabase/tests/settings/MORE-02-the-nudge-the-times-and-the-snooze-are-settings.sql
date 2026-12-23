-- MORE-02 — Landing 84 (V741, V742): which done tasks are asked to be logged as achievements (a partner's, or High
-- priority), the quick times and the snooze of a notice are settings. The weekly list, the bell's longest snooze and the
-- screens read the admin's values; parts that disagree are refused, by the table too, and so is a team's own value.
-- A clock fixed by the test; every value is made up.
-- Sabotages: supabase/tests/sabotage/the-nudge-ignores-the-priorities-set.sql, a-snooze-ignores-the-longest-set.sql,
-- the-times-may-disagree.sql, one-team-keeps-its-own-numbers.sql.
select set_config('v2.test_now', '2026-10-01 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.own', test.person('Test Nudge Owner', 'member')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_more2', 'Test More Desk', 'فريق المزيد');
update core.person set team_id = (select id from core.team where code = 'test_more2') where id = current_setting('t.own')::uuid;

create function pg_temp.asked() returns text language sql security definer as
$$ select coalesce(string_agg(x.title, ',' order by x.title), '') from work.weekly_unlogged_list(current_setting('t.own')::uuid) x $$;
grant execute on function pg_temp.asked() to public;
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.high', api.task_create('{"title": "Made-up high", "priority": "high"}') ->> 'id', true);
select set_config('t.low', api.task_create('{"title": "Made-up low", "priority": "low"}') ->> 'id', true);
select api.task_status_set(current_setting('t.high')::uuid, 'done');
select api.task_status_set(current_setting('t.low')::uuid, 'done');
select test.eq(pg_temp.asked(), 'Made-up high', 'High is asked for, Low is not');

select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('work.achievement_nudge', null, '{"partner": true, "priorities": ["low"]}', core.riyadh_today(), 'made up');
select test.eq(pg_temp.asked(), 'Made-up low', 'the admin''s priorities are asked for');
select test.raises($$select api.setting_set('work.achievement_nudge', null, '{"partner": true, "priorities": ["made_up"]}',
    core.riyadh_today(), 'made up')$$, 'P0001', 'a priority that is not on the list is refused', 'setting.invalid_value');

-- the snooze
select test.raises($$select api.setting_set('notify.snooze', null, '{"back_at": "08:00", "week_days": 7, "longest_days": 10}',
    core.riyadh_today(), 'made up')$$, 'P0001', 'the longest snooze holds a week that lands on a working day', 'setting.snooze_longest');
select test.as_person(current_setting('t.own')::uuid);
select test.raises($$select api.notifications_snooze('{}', core.clock() + interval '31 days')$$, 'P0001',
  'thirty days is the longest to start with', 'notify.snooze_too_far');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('notify.snooze', null, '{"back_at": "10:00", "week_days": 3, "longest_days": 40}', core.riyadh_today(), 'made up');
select test.as_person(current_setting('t.own')::uuid);
select test.runs($$select api.notifications_snooze('{}', core.clock() + interval '39 days')$$, 'forty now');
select test.raises($$select api.notifications_snooze('{}', core.clock() + interval '41 days')$$, 'P0001', 'and no more',
  'notify.snooze_too_far');
select test.eq(api.app_settings() -> 'notify.snooze' ->> 'back_at', '10:00', 'the screens are told the hour');

-- parts that agree, and one value for everyone
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.setting_set('work.quick_times', null,
    '{"chips": ["09:00"], "morning": "18:00", "day_ends": "17:00", "later_hours": 3}', core.riyadh_today(), 'made up')$$,
  'P0001', 'the morning comes before the end of the day', 'setting.times_in_order');
select test.raises(format($$select api.setting_set('work.urgent_within_days', %L, '3', core.riyadh_today(), 'made up')$$,
  test.department('commercial')), 'P0001', 'one team does not keep its own', 'setting.for_everyone');
select test.as_owner();
select test.raises($$insert into core.setting (key, value, valid_from, reason, created_by) values ('work.quick_times',
    '{"chips": ["09:00"], "morning": "18:00", "day_ends": "17:00", "later_hours": 3}', core.riyadh_today() + 1, 'made up',
    current_setting('t.admin')::uuid)$$, 'P0001', 'the table refuses the same', 'setting.times_in_order');
select test.raises($$insert into core.setting (key, value, valid_from, reason, created_by) values ('work.todays_three_each',
    '99', core.riyadh_today() + 1, 'made up', current_setting('t.admin')::uuid)$$, 'P0001',
  'and a number past its ceiling', 'setting.invalid_value');
