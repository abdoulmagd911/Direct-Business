-- RVDAY-01 — the weekly review day is a setting (Landing 83, V736): Thursday until an admin says otherwise. Moved to
-- Tuesday, the weekly bell rings on the Tuesday and not on the Thursday, "Later" on a closed task waits for the next
-- Tuesday (never today itself), and everyone's screens are told the day. Only an admin moves it, a day that is no day
-- is refused, and so is one team's own. Days come from the test clock (Riyadh, D20). Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-weekly-bell-keeps-thursday.sql, later-still-waits-for-thursday.sql,
-- later-waits-for-today.sql, the-screens-are-not-told-the-review-day.sql.
select set_config('v2.test_now', '2026-10-01 09:00:00+03', true);  -- a Thursday
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_rvday', 'Test Review Desk', 'فريق المراجعة');
select set_config('t.own', test.person('Test Review Owner', 'member')::text, true);
select set_config('t.admin', test.person('Test Review Admin', 'admin')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_rvday')
where id = current_setting('t.own')::uuid;
insert into core.setting (key, value, valid_from, reason, created_by)
values ('app.go_live_on', to_jsonb('2026-09-01'::text), date '2026-09-01', 'made up: go-live',
        current_setting('t.admin')::uuid);
insert into core.setting (key, department_id, value, valid_from, reason, created_by)
values ('notify.kinds_enabled', test.department('commercial'),
        (select default_value from core.setting_def where key = 'notify.kinds_enabled'), date '2026-09-01',
        'made up: the weekly kind is on for this team', current_setting('t.admin')::uuid);

select test.as_person(current_setting('t.own')::uuid);
select test.eq(api.app_settings() ->> 'work.review_day', 'thursday', 'until an admin sets it, the review day is Thursday');
select test.raises($$select api.setting_set('work.review_day', null, '"tuesday"', core.riyadh_today(), 'made up')$$,
  '42501', 'a member does not move the review day');
select set_config('t.task', api.task_create(jsonb_build_object('title', 'Made-up review call', 'priority', 'high')) ->> 'id',
  true);
select api.task_status_set(current_setting('t.task')::uuid, 'done');
select test.eq(api.task_nudge_later(current_setting('t.task')::uuid) ->> 'nudge_later_until', '2026-10-08',
  'on a Thursday, Later waits for the next Thursday');

select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.setting_set('work.review_day', null, '"someday"', core.riyadh_today(), 'made up')$$,
  'P0001', 'a day that is no day is refused', 'setting.invalid_value');
select test.raises(format($$select api.setting_set('work.review_day', %L, '"tuesday"', core.riyadh_today(), 'made up')$$,
                          test.department('commercial')),
  'P0001', 'one team does not keep a review day of its own', 'setting.for_everyone');
select test.runs($$select api.setting_set('work.review_day', null, '"tuesday"', core.riyadh_today(),
                                          'made up: we review on Tuesday')$$, 'an admin moves the review day');

select test.as_person(current_setting('t.own')::uuid);
select test.eq(api.app_settings() ->> 'work.review_day', 'tuesday', 'everyone''s screens are told the new day');
select test.eq(api.task_nudge_later(current_setting('t.task')::uuid) ->> 'nudge_later_until', '2026-10-06',
  'Later now waits for the next Tuesday');
select test.as_owner();

create function pg_temp.told() returns int language sql as $$
  select count(*)::int from notify.notification
  where person_id = current_setting('t.own')::uuid and alert_key is not null and kind = 'alert_weekly_unlogged'
$$;
-- 11:00 is the nudge hour; Thursday is an ordinary day now, Tuesday 6 Oct is the review day
select set_config('v2.test_now', '2026-10-01 11:00:00+03', true);
update work.task set nudge_later_until = null where id = current_setting('t.task')::uuid;
select notify.generate_weekly_unlogged();
select test.eq(pg_temp.told(), 0, 'Thursday rings nothing any more');
select set_config('v2.test_now', '2026-10-06 11:00:00+03', true);
select notify.generate_weekly_unlogged();
select test.eq(pg_temp.told(), 1, 'the bell rings on the Tuesday');
