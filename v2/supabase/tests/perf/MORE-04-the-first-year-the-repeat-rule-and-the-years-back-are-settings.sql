-- MORE-04 — Landing 84 (V744, V745): one first year, the setting the Overview already had, is read by plans,
-- achievements and past work; when a new achievement may be a repeat (12 months back, titles 60% alike) and how many
-- earlier years KPI pace and the appraisal evidence offer (2 and 2) are settings. None of them touches a record that
-- stands: an achievement or a plan before a new first year keeps its day, and what a person marked as a repeat stays.
-- A clock fixed by the test; every value is made up.
-- Sabotages: supabase/tests/sabotage/achievements-ignore-the-first-year-set.sql, plans-ignore-the-first-year-set.sql,
-- a-new-first-year-freezes-old-records.sql, a-repeat-ignores-the-months-set.sql, a-repeat-ignores-the-likeness-set.sql,
-- pace-ignores-the-years-set.sql, the-evidence-ignores-the-years-set.sql.
select set_config('v2.test_now', '2026-10-01 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), y) from unnest(array[2024, 2025, 2026]) y;
select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.org', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Repeat Co', 'sides',
  jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.mgr'))))) ->> 'id', true);
select set_config('t.old', api.achievement_log(jsonb_build_object('category', 'AWARD', 'title', 'Made-up travel award',
  'happened_on', '2024-06-05', 'partner_id', current_setting('t.org'))) ->> 'id', true);
select set_config('t.new', api.achievement_log(jsonb_build_object('category', 'AWARD', 'title', 'Made-up travel award',
  'happened_on', '2026-01-05', 'partner_id', current_setting('t.org'), 'repeat_of', current_setting('t.old'))) ->> 'id', true);
create function pg_temp.repeats(p_title text) returns int language sql as
$$ select jsonb_array_length(api.achievement_repeats(current_setting('t.org')::uuid, 'AWARD', p_title, '2026-09-20')) $$;
grant execute on function pg_temp.repeats(text) to public;
select test.eq(pg_temp.repeats('Made-up travel award'), 1, 'twelve months back: one possible repeat');
select test.eq(api.kpi_pace() -> 'years', '[2024, 2025, 2026]'::jsonb, 'KPI pace offers two years back');
select test.eq(jsonb_array_length(api.appraisal_evidence() -> 'cycles'), 3, 'and the evidence this year and two back');

select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('perf.repeat_rule', null, '{"months": 36, "likeness": 60}', core.riyadh_today(), 'made up: three years');
select test.eq(pg_temp.repeats('Made-up travel award'), 2, 'three years back: both');
select test.eq(pg_temp.repeats('Made-up travel awards'), 2, 'a title near enough');
select api.setting_set('perf.repeat_rule', null, '{"months": 6, "likeness": 95}', core.riyadh_today(), 'made up: closer');
select test.eq(pg_temp.repeats('Made-up travel award'), 0, 'six months back: none');
select api.setting_set('perf.repeat_rule', null, '{"months": 36, "likeness": 95}', core.riyadh_today(), 'made up: closer');
select test.eq(pg_temp.repeats('Made-up travel awards'), 0, 'a title near is no longer near enough');
select test.as_owner();
select test.eq((select repeat_of::text from perf.achievement where id = current_setting('t.new')::uuid), current_setting('t.old'),
  'what a person marked as a repeat stays one');

select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('perf.years_back', null, '{"kpis": 1, "appraisal": 0}', core.riyadh_today(), 'made up');
select test.eq(api.kpi_pace() -> 'years', '[2025, 2026]'::jsonb, 'one year back on KPI pace');
select test.eq(jsonb_array_length(api.appraisal_evidence() -> 'cycles'), 1, 'none in the evidence');

-- one first year
select api.setting_set('overview.first_year', null, '2025', core.riyadh_today(), 'made up: from 2025');
select test.raises($$select api.plan_open(test.department('commercial'), 2024)$$, 'P0001', 'no plan before it', 'plan.year_invalid');
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises($$select api.achievement_log('{"category": "AWARD", "title": "Made up", "happened_on": "2024-12-31"}')$$,
  'P0001', 'no achievement before it');
select test.as_owner();
select test.raises(format($$update perf.achievement set happened_on = '2024-12-31' where id = %L$$, current_setting('t.new')),
  'P0001', 'whatever door writes it', 'achievement.before_first_year');
select test.runs(format($$update perf.achievement set title = 'Made-up travel award, reworded', happened_on = happened_on where id = %L$$, current_setting('t.old')),
  'an achievement that stands before it is still edited');
select test.runs($$update perf.plan set name = 'Made-up plan, reworded' where year = 2024$$, 'and so is its plan');
select test.eq((select happened_on from perf.achievement where id = current_setting('t.old')::uuid), date '2024-06-05', 'its day unchanged');
-- an earlier first year opens the years before
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('overview.first_year', null, '2023', core.riyadh_today(), 'made up: from 2023');
select test.runs($$select api.plan_open(test.department('commercial'), 2023)$$, 'an earlier first year opens its plan');
