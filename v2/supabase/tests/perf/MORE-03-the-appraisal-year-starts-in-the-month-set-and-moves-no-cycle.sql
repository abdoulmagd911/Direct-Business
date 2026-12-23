-- MORE-03 — Landing 84 (V743): the month the appraisal year starts in is a setting, April to start with. A year takes the
-- month in force on its 1 January, so a change never moves the year that has begun, and never reaches back; a cycle that
-- exists, open or locked, keeps its own dates, and no year starts inside one; the years follow each other with no day
-- lost. My KPIs, the evidence, the reports and New cycle all read the same start. Departments' KPIs stay January to
-- December. A clock fixed by the test; every value is made up.
-- Sabotages: supabase/tests/sabotage/a-new-start-moves-the-year-that-has-begun.sql, a-cycle-is-moved-by-the-setting.sql,
-- a-year-starts-inside-a-cycle.sql, the-start-of-the-year-reaches-back.sql, new-cycle-ignores-the-month-set.sql,
-- a-new-cycle-lands-on-a-year-already-covered.sql.
select set_config('v2.test_now', '2026-11-18 10:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
create function pg_temp.year(p int) returns text language sql security definer as
$$ select perf.appraisal_start_of(p)::text || ' ' || perf.appraisal_end_of(p)::text $$;
grant execute on function pg_temp.year(int) to public;
select test.eq(pg_temp.year(2026), '2026-04-01 2027-03-31', 'the appraisal year runs 1 April to 31 March');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(api.appraisal_setup() -> 'next_cycle' ->> 'starts_on', '2026-04-01', 'New cycle offers it');

-- before any cycle: July from the next year on
select test.raises($$select api.setting_set('perf.appraisal_year_start', null, '"july"', core.riyadh_today() - 400, 'made up')$$,
  'P0001', 'a change never reaches back');
select test.as_owner();
select test.raises($$insert into core.setting (key, value, valid_from, reason, created_by) values ('perf.appraisal_year_start',
    '"july"', date '2025-12-31', 'made up', current_setting('t.admin')::uuid)$$, 'P0001', 'nor by the table', 'setting.not_in_past');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.setting_set('perf.appraisal_year_start', null, '"smarch"', core.riyadh_today(), 'made up')$$,
  'P0001', 'a month that is no month is refused', 'setting.invalid_value');
select api.setting_set('perf.appraisal_year_start', null, '"july"', core.riyadh_today(), 'made up: from July');
select test.eq(pg_temp.year(2026), '2026-04-01 2027-06-30', 'the year that has begun keeps its start, and runs to the next one');
select test.eq(pg_temp.year(2027), '2027-07-01 2028-06-30', 'the next starts in July');
select test.eq(pg_temp.year(2025), '2025-04-01 2026-03-31', 'the past is as it was');
select test.as_person(current_setting('t.me')::uuid);
select test.eq(api.app_settings() ->> 'perf.appraisal_start', '2026-04-01', 'the screens are told the start of the year that holds today');
select test.eq(api.appraisal_evidence() -> 'cycle' ->> 'start', '2026-04-01', 'and the evidence reads it');

-- a cycle that exists keeps its own dates, whatever the setting says after
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.tpl', api.appraisal_template_add('Made-up template', true) ->> 'id', true);
select test.as_owner();
insert into appraisal.cycle (name, starts_on, ends_on, template_id, pass_mark, created_by)
values ('Made-up 2027-28', date '2027-04-01', date '2028-03-31', current_setting('t.tpl')::uuid, 70, current_setting('t.admin')::uuid);
select test.eq(pg_temp.year(2027), '2027-04-01 2028-03-31', 'an open cycle is its year');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('perf.appraisal_year_start', null, '"january"', core.riyadh_today() + 60, 'made up: from January');
select test.eq(pg_temp.year(2027), '2027-04-01 2028-03-31', 'and the setting does not move it');
select test.eq(pg_temp.year(2028), '2028-04-01 2028-12-31', 'the next year waits for its last day to pass');
select test.eq(pg_temp.year(2029), '2029-01-01 2029-12-31', 'then January is January');
select test.as_owner();
select test.eq(perf.appraisal_label(date '2026-04-01') || ' ' || perf.appraisal_label(date '2029-01-01'), '2026-27 2029',
  'a year inside one calendar year has one number');
select test.eq((select starts_on || ' ' || ends_on from appraisal.cycle where name = 'Made-up 2027-28'), '2027-04-01 2028-03-31',
  'the cycle itself is untouched');
insert into appraisal.cycle (name, starts_on, ends_on, template_id, pass_mark, created_by)
values ('Made-up 2026-27', date '2026-04-01', date '2027-03-31', current_setting('t.tpl')::uuid, 70, current_setting('t.admin')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(api.appraisal_setup() -> 'next_cycle', '{"name": "2028-29", "starts_on": "2028-04-01", "ends_on": "2028-12-31"}'::jsonb,
  'New cycle passes over the years that have theirs');
