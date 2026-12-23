-- WEEK-01 — the week start reaches every screen (Landing 71; the November review, R31). "Week starts on"
-- (work.week_starts_on, Settings › Work) is read by the database's own week; the screens read it through
-- api.app_settings(), the one read every page makes: Sunday until an admin says otherwise, the admin's day from the day
-- it applies, the same for every person, and the week the weekly review counts starts on that same day. The other
-- app-wide settings are still carried beside it. Made-up people.
-- Sabotages: supabase/tests/sabotage/app-settings-without-the-week-start.sql,
-- app-settings-week-start-from-the-registry.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mem', test.person('Test Member', 'member')::text, true);

select test.as_person(current_setting('t.mem')::uuid);
select test.eq(api.app_settings() ->> 'work.week_starts_on', 'sunday',
  'until an admin sets one, the week starts on Sunday');
select test.eq(api.app_settings() ->> 'app.default_start_page', 'my_day',
  'the settings it always carried are still there');

select test.as_person(current_setting('t.admin')::uuid);
select test.runs($$select api.setting_set('work.week_starts_on', null, '"monday"', core.riyadh_today(),
                                          'made up: the week starts on Monday')$$,
  'an admin moves the week start');
select test.raises($$select api.setting_set('work.week_starts_on', null, '"wednesday"', core.riyadh_today(),
                                            'made up')$$,
  'P0001', 'a day the setting does not offer is refused', 'setting.invalid_value');

select test.as_person(current_setting('t.mem')::uuid);
select test.eq(api.app_settings() ->> 'work.week_starts_on', 'monday',
  'a member''s screens read the admin''s week start');
-- the screens and the database's own week agree: the weekly review's week starts on the day the screens were told
select test.eq(pg_catalog.date_part('dow', (api.weekly_review() -> 'week' ->> 'from')::date)::int, 1,
  'the weekly review''s week starts on that same day');

-- before sign-in the server reads the same (its secret key); someone not signed in still reaches nothing
select test.as_owner();
set local role service_role;
select test.eq(api.app_settings() ->> 'work.week_starts_on', 'monday', 'the server reads the same week start');
reset role;
select test.as_anon();
select test.raises($$select api.app_settings()$$, '42501', 'someone not signed in reaches nothing');
select test.as_owner();
