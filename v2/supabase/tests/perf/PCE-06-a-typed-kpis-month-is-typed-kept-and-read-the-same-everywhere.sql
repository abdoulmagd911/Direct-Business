-- PCE-06 — A KPI whose result is typed once a month (Landing 62f; V93, V500, V570 to V573). Its unit, whether higher or
-- lower is better and how months combine are set by an admin; its result is typed by its Responsible or by a person with
-- Full on KPIs, for a month that has begun, with the day it was true. A month with no result is not measured, never 0; a
-- percentage is never added up; Final, and a month in an issued report, need a reason; every change is in the change log
-- and can be undone. KPI pace, the Overview, a report and the appraisal's evidence give one figure. Values are made up.
-- Sabotage: supabase/tests/sabotage/a-colleague-types-a-kpi-result.sql, a-month-not-typed-reads-as-zero.sql,
-- lower-is-better-reads-as-higher.sql, a-percentage-is-added-up.sql, a-final-result-changes-without-a-reason.sql,
-- an-issued-months-result-changes-without-a-reason.sql, a-typed-result-is-due-in-full-at-once.sql,
-- a-copied-plan-counts-a-typed-kpi.sql, an-achievement-is-logged-under-a-typed-kpi.sql,
-- a-kpi-with-achievements-becomes-typed.sql, a-latest-quarter-target-is-spread.sql,
-- a-target-goes-from-under-its-result.sql, a-report-hides-that-a-result-is-provisional.sql.
select set_config('v2.test_now', '2026-11-18 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.lead', test.person('Test Responsible', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
select set_config('t.other', test.person('Test Other Manager', 'manager', 'test_elsewhere')::text, true);
create function pg_temp.cat(k text) returns uuid language sql as $$
  select (x ->> 'id')::uuid from jsonb_array_elements(api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = k $$;
create function pg_temp.pace(k text, m date) returns jsonb language sql as $$
  select r from jsonb_array_elements(api.kpi_pace(m) -> 'rows') r where r ->> 'code' = k $$;
create function pg_temp.quarter(k text) returns jsonb language sql as $$
  select r from jsonb_array_elements(api.overview_kpi_quarter(2026, 4) -> 'rows') r where r ->> 'name_en' = k $$;
create function pg_temp.put(k text, m date, v jsonb, ver int default null, why text default null) returns jsonb language sql as $$
  select api.kpi_result_save(current_setting('t.p26')::uuid, pg_temp.cat(k), m, v, ver, why) $$;
grant execute on all functions in schema pg_temp to authenticated;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p26', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select api.achievement_category_save(null, current_setting('t.p26')::uuid, jsonb_build_object('code', c, 'name_en', c, 'name_ar', c))
from unnest(array['REV', 'SAT', 'OPEN', 'CMP']) c;

-- ---------------------------------------------------------------- an admin says how a KPI is measured
select api.kpi_measure_set(current_setting('t.p26')::uuid, pg_temp.cat('REV'), '{"source": "typed", "unit": "sar"}');
select api.kpi_measure_set(current_setting('t.p26')::uuid, pg_temp.cat('SAT'), '{"source": "typed", "unit": "percent", "combine": "average"}');
select api.kpi_measure_set(current_setting('t.p26')::uuid, pg_temp.cat('OPEN'), '{"source": "typed", "direction": "lower", "combine": "latest"}');
select api.kpi_measure_set(current_setting('t.p26')::uuid, pg_temp.cat('CMP'), '{"source": "typed", "direction": "lower"}');
select test.eq(api.kpi_measure_set(current_setting('t.p26')::uuid, pg_temp.cat('CMP'), '{"direction": "lower"}') ->> 'request_id', null,
  'the same choice again changes nothing');
select test.raises(format('select api.kpi_measure_set(%L, %L, %L)', current_setting('t.p26'), pg_temp.cat('SAT'), '{"combine": "sum"}'),
  'P0001', 'percentages are never added up', 'kpi.measure_invalid');
select test.raises(format('select api.kpi_measure_set(%L, %L, %L)', current_setting('t.p26'), pg_temp.cat('SAT'), '{"unit": "stars"}'),
  'P0001', 'an unknown unit is refused', 'kpi.measure_invalid');
select test.raises(format('select api.kpi_measure_set(%L, %L, %L)', current_setting('t.p26'), pg_temp.cat('CONTRACT'), '{"source": "typed"}'),
  'P0001', 'Contract signed stays counted: a signed tender logs under it', 'kpi.logged_by_app');

-- its target: months that add up share it, the latest and the average hold the same one every month
select api.target_period_set(current_setting('t.p26')::uuid, pg_temp.cat('REV'), 'q4', '{"value": 3000}');
select api.target_period_set(current_setting('t.p26')::uuid, pg_temp.cat('SAT'), 'q4', '{"value": 90}');
select api.target_period_set(current_setting('t.p26')::uuid, pg_temp.cat('OPEN'), 'q4', '{"value": 5}');
select api.target_period_set(current_setting('t.p26')::uuid, pg_temp.cat('CMP'), 'q4', '{"value": 0}');
create function pg_temp.targets(k text) returns jsonb language sql as $$
  select jsonb_agg((t ->> 'target_value')::numeric::float order by t ->> 'month')
  from jsonb_array_elements(api.targets(current_setting('t.p26')::uuid)) t where t ->> 'category_code' = k $$;
grant execute on function pg_temp.targets(text) to authenticated;
select test.eq(pg_temp.targets('REV'), '[1000, 1000, 1000]'::jsonb, 'a quarter that adds up is shared by its months');
select test.eq(pg_temp.targets('SAT'), '[90, 90, 90]'::jsonb, 'a percentage is the same target in every month');
select test.eq(pg_temp.targets('CMP'), '[0, 0, 0]'::jsonb, 'a target of none at all is kept');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'), pg_temp.cat('REV'), 'q4', '{"count": 3}'),
  'P0001', 'a typed KPI has no number of achievements to reach', 'target.invalid');

-- a draft plan takes no result
select test.raises(format('select api.kpi_result_save(%L, %L, %L, %L)', current_setting('t.p26'), pg_temp.cat('REV'), '2026-10-01', '{"value": 1}'),
  'P0001', 'a draft plan takes no result', 'kpi.plan_draft');
select api.plan_set_status(current_setting('t.p26')::uuid, 'active', (api.plan(current_setting('t.p26')::uuid) ->> 'version')::int);
select api.kpi_responsible_set(current_setting('t.p26')::uuid, pg_temp.cat('REV'), current_setting('t.lead')::uuid);

-- ---------------------------------------------------------------- nothing typed is not measured, never 0
select test.eq(pg_temp.pace('REV', '2026-11-01') ->> 'actual', null, 'a month with no result has no figure');
select test.eq(pg_temp.pace('REV', '2026-11-01') ->> 'status', 'not_measured', 'and is not measured');
select test.eq(pg_temp.pace('REV', '2026-12-01') ->> 'status', 'not_started', 'a month to come has not started');
select test.eq(pg_temp.quarter('REV') ->> 'status', 'not_measured', 'nor is its quarter');

-- ---------------------------------------------------------------- who types it
select test.as_person(current_setting('t.lead')::uuid);
select test.eq(pg_temp.pace('REV', '2026-11-01') -> 'can_type', 'true'::jsonb, 'its Responsible may type it');
select test.eq(pg_temp.pace('SAT', '2026-11-01') -> 'can_type', 'false'::jsonb, 'and no other KPI');
select test.runs($$select pg_temp.put('REV', '2026-10-01', '{"value": 900, "as_of": "2026-11-02"}')$$, 'the Responsible types October');
select test.raises(format('select api.kpi_result_save(%L, %L, %L, %L)', current_setting('t.p26'), pg_temp.cat('SAT'), '2026-10-01', '{"value": 80}'),
  '42501', 'the Responsible of one KPI types no other', 'kpi.result_not_yours');
select test.as_person(current_setting('t.mate')::uuid);
select test.raises(format('select api.kpi_result_save(%L, %L, %L, %L)', current_setting('t.p26'), pg_temp.cat('REV'), '2026-11-01', '{"value": 80}'),
  '42501', 'a colleague types nothing', 'kpi.result_not_yours');
select test.eq((pg_temp.pace('REV', '2026-10-01') ->> 'actual')::numeric, 900::numeric, 'but reads it');
select test.as_person(current_setting('t.viewer')::uuid);
select test.raises(format('select api.kpi_result_save(%L, %L, %L, %L)', current_setting('t.p26'), pg_temp.cat('REV'), '2026-11-01', '{"value": 80}'),
  '42501', 'a viewer types nothing', 'kpi.result_not_yours');
select test.as_person(current_setting('t.other')::uuid);
select test.raises(format('select api.kpi_result_save(%L, %L, %L, %L)', current_setting('t.p26'), '00000000-0000-4000-8000-000000000001', '2026-11-01', '{"value": 80}'),
  'P0002', 'a manager elsewhere is told there is none', 'common.not_found');
select test.as_person(current_setting('t.mgr')::uuid);
select pg_temp.put('SAT', '2026-10-01', '{"value": 80}');
select pg_temp.put('OPEN', '2026-10-01', '{"value": 10}');
select pg_temp.put('CMP', '2026-10-01', '{"value": 0}');

-- what is refused
select test.raises($$select pg_temp.put('REV', '2026-12-01', '{"value": 5}')$$, 'P0001', 'a month to come takes no result', 'kpi.month_not_started');
select test.raises($$select pg_temp.put('REV', '2026-09-01', '{"value": 5}')$$, 'P0001', 'nor a month with no target', 'kpi.no_target');
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{}')$$, 'P0001', 'nor an empty figure', 'kpi.value_invalid');
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{"value": 5, "as_of": "2026-11-19"}')$$, 'P0001', 'as of tomorrow is refused', 'kpi.as_of_invalid');
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{"value": 5, "as_of": "2026-10-31"}')$$, 'P0001', 'and as of a day before the month', 'kpi.as_of_invalid');
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{"value": 5, "as_of": "2026-11-31"}')$$, 'P0001', 'and a day no calendar has', 'kpi.as_of_invalid');
select test.raises($$select pg_temp.put('PROBLEM', '2026-11-01', '{"value": 5}')$$, 'P0001', 'a counted KPI is not typed', 'kpi.not_typed');
select test.raises($$select pg_temp.put('REV', '2026-10-01', '{"value": 5}')$$, '23505', 'a month has one result', 'kpi.result_taken');

-- ---------------------------------------------------------------- the pace
select test.eq((pg_temp.pace('REV', '2026-10-01') ->> 'pace')::int, 90, 'typed after the month, the whole target was due: 900 of 1,000');
select test.eq(pg_temp.pace('REV', '2026-10-01') ->> 'status', 'on_track', 'on track from 90 %');
-- eight of November's 22 working days had passed on the 10th, so 363.64 was due that day, whatever today is
select pg_temp.put('REV', '2026-11-01', '{"value": 300, "as_of": "2026-11-10"}');
select test.eq((pg_temp.pace('REV', '2026-11-01') ->> 'pace')::int, 83, 'a result is judged by what was due on its as-of day');
select test.eq(pg_temp.pace('REV', '2026-11-01') #>> '{result,as_of}', '2026-11-10', 'the day is kept');
select test.eq(pg_temp.pace('REV', '2026-11-01') #> '{result,final}', 'false'::jsonb, 'a new result is Provisional');
select test.eq((pg_temp.pace('OPEN', '2026-10-01') ->> 'pace')::int, 50, 'lower is better: 10 against 5 is half as good');
select test.eq((pg_temp.pace('CMP', '2026-10-01') ->> 'pace')::int, 100, 'none against a target of none is met');
select pg_temp.put('CMP', '2026-11-01', '{"value": 2}');
select test.eq((pg_temp.pace('CMP', '2026-11-01') ->> 'pace')::int, 0, 'and any is not');
select pg_temp.put('SAT', '2026-11-01', '{"value": 90}');
select pg_temp.put('OPEN', '2026-11-01', '{"value": 4}');

-- the quarter: added up, averaged, or the latest; December is not typed, so it is left out and not a 0
select test.eq((pg_temp.quarter('REV') ->> 'actual')::numeric, 1200::numeric, 'revenue is added up');
select test.eq((pg_temp.quarter('REV') ->> 'target')::numeric, 3000::numeric, 'against the whole quarter''s target');
select test.eq((pg_temp.quarter('REV') ->> 'pace')::int, 88, 'judged by what its typed months were due: 1,200 of 1,363.64');
select test.eq(((pg_temp.quarter('REV') ->> 'measured') || ' of ' || (pg_temp.quarter('REV') ->> 'months')), '2 of 3', 'two of three months are typed');
select test.eq(pg_temp.quarter('REV') -> 'provisional', 'true'::jsonb, 'and the quarter may still change');
select test.eq((pg_temp.quarter('SAT') ->> 'actual')::numeric, 85::numeric, 'a percentage is averaged, never added');
select test.eq((pg_temp.quarter('SAT') ->> 'target')::numeric, 90::numeric, 'and so is its target');
select test.eq((pg_temp.quarter('OPEN') ->> 'actual')::numeric, 4::numeric, 'the latest is the last month typed');
select test.eq((pg_temp.quarter('OPEN') ->> 'pace')::int, 100, 'under the target, met');

-- the appraisal's evidence shows them with no share of one's own; the Overview's own KPIs do not list them
select test.eq((select jsonb_build_array(k ->> 'unit', (k ->> 'actual')::float, k -> 'mine')
  from jsonb_array_elements(api.appraisal_evidence() -> 'kpis') k where k ->> 'code' = 'SAT'), '["percent", 85, null]'::jsonb,
  'the evidence reads the same figure');
select test.eq((select count(*) from jsonb_array_elements(api.overview_my_kpis(2026) -> 'rows') r where r ->> 'name_en' = 'SAT'), 0::bigint,
  'nobody has a counted share of a typed KPI');

-- ---------------------------------------------------------------- a report reads the same, and an issued one stays
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.monthly', (select k ->> 'id' from jsonb_array_elements(api.report_setup() -> 'kinds') k where k ->> 'months' = '1'), true);
select api.report_setup_save(current_setting('t.monthly')::uuid, (
  select jsonb_build_object('kind', k, 'numbering', s -> 'numbering', 'indicators', '[{"source": "kpi_count", "category_code": "SAT", "shown": true}]'::jsonb,
    'sections', (select jsonb_agg(x || '{"shown": true}') from jsonb_array_elements(k -> 'sections') x where x ->> 'type' <> 'plan_indicators')
                || '[{"type": "plan_indicators", "shown": true}]'::jsonb)
  from api.report_setup() s, jsonb_array_elements(s -> 'kinds') k where k ->> 'id' = current_setting('t.monthly')));
select set_config('t.oct', api.report_add(current_setting('t.monthly')::uuid, '2026-10-01') ->> 'id', true);
create function pg_temp.row(t text, k text) returns jsonb language sql as $$
  select r from jsonb_array_elements(api.report(current_setting('t.oct')::uuid) -> 'sections') s, jsonb_array_elements(s #> '{data,rows}') r
  where s ->> 'type' = t and r ->> 'name_en' = k $$;
grant execute on function pg_temp.row(text, text) to authenticated;
select test.eq(jsonb_build_array(pg_temp.row('kpi_pace', 'REV') -> 'actual', pg_temp.row('kpi_pace', 'REV') -> 'pace', pg_temp.row('kpi_pace', 'REV') -> 'unit'),
  jsonb_build_array(pg_temp.pace('REV', '2026-10-01') -> 'actual', pg_temp.pace('REV', '2026-10-01') -> 'pace', 'sar'), 'a report and KPI pace give one figure');
select test.eq(jsonb_build_array(pg_temp.row('plan_indicators', 'SAT') -> 'pace', pg_temp.row('plan_indicators', 'SAT') -> 'percent'),
  '[89, true]'::jsonb, 'an indicator reads a typed KPI, as a percentage');
select test.eq((select jsonb_agg(jsonb_build_array(r -> 'measured', r -> 'months', r -> 'provisional'))
  from unnest(array[pg_temp.row('kpi_pace', 'REV'), pg_temp.row('plan_indicators', 'SAT')]) r),
  '[[1, 1, true], [1, 1, true]]'::jsonb, 'a report says how many months are typed and that they may still change');
select api.report_issue(current_setting('t.oct')::uuid, (api.report(current_setting('t.oct')::uuid) ->> 'version')::int);

select test.as_person(current_setting('t.lead')::uuid);
select test.eq(pg_temp.pace('REV', '2026-10-01') -> 'reason_needed', 'true'::jsonb, 'October is in an issued report');
select test.raises($$select pg_temp.put('REV', '2026-10-01', '{"value": 950}', 1)$$, 'P0001', 'so changing it needs a reason', 'common.reason_required');
select set_config('t.req', pg_temp.put('REV', '2026-10-01', '{"value": 950}', 1, 'A late invoice') ->> 'request_id', true);
select test.eq((pg_temp.pace('REV', '2026-10-01') ->> 'actual')::numeric, 950::numeric, 'KPI pace shows the new figure');
select test.eq((pg_temp.row('kpi_pace', 'REV') ->> 'actual')::numeric, 900::numeric, 'the issued report keeps the one it was issued with');

-- the history: what it was, what it is, who and why
select test.as_owner();
select test.eq((select jsonb_build_array((c.before ->> 'value')::float, (c.after ->> 'value')::float, q.reason, q.actor_id = current_setting('t.lead')::uuid)
  from audit.change c join audit.request q on q.id = c.request_id where q.id = current_setting('t.req')::uuid),
  '[900, 950, "A late invoice", true]'::jsonb, 'the change log keeps both figures, the reason and the person');
select test.as_person(current_setting('t.lead')::uuid);
select api.undo(current_setting('t.req')::uuid);
select test.eq((pg_temp.pace('REV', '2026-10-01') ->> 'actual')::numeric, 900::numeric, 'and its own author can undo it');

-- ---------------------------------------------------------------- Final
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{"final": true}', 1)$$, 'P0001', 'Final needs a reason', 'common.reason_required');
select pg_temp.put('REV', '2026-11-01', '{"final": true}', 1, 'The month was closed');
select test.eq((pg_temp.pace('REV', '2026-11-01') ->> 'pace')::int, 30, 'a Final result is judged by the whole month''s target');
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{"value": 310}', 2)$$, 'P0001', 'a Final result changes only with a reason', 'common.reason_required');
select test.runs($$select pg_temp.put('REV', '2026-11-01', '{"value": 310}', 2, 'A correction')$$, 'and with one it does');
select test.raises($$select pg_temp.put('REV', '2026-11-01', '{"value": 320}', 1, 'An old page')$$, 'P0001', 'a page opened before that change is refused', 'common.conflict');
select test.raises(format('select api.kpi_result_remove(%L, 3, null)', pg_temp.pace('REV', '2026-11-01') #>> '{result,id}'),
  'P0001', 'removing one needs a reason', 'common.reason_required');
select set_config('t.req', api.kpi_result_remove((pg_temp.pace('REV', '2026-11-01') #>> '{result,id}')::uuid, 3, 'Typed for the wrong KPI') ->> 'request_id', true);
select test.eq(pg_temp.pace('REV', '2026-11-01') ->> 'status', 'not_measured', 'a removed result leaves the month not measured');
select api.undo(current_setting('t.req')::uuid);
select test.eq((pg_temp.pace('REV', '2026-11-01') ->> 'actual')::numeric, 310::numeric, 'and Undo brings it back');

-- ---------------------------------------------------------------- counted and typed do not mix
select test.raises($$select api.achievement_log('{"category": "REV", "title": "Made-up", "happened_on": "2026-11-05"}')$$, 'P0001',
  'nothing is logged under a typed KPI', 'achievement.category_typed');
select test.eq((select count(*) from jsonb_array_elements(api.achievement_categories(null, 2026)) x where x ->> 'code' = 'REV'), 0::bigint,
  'nor offered');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix", "happened_on": "2026-11-05"}');
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format('select api.kpi_measure_set(%L, %L, %L)', current_setting('t.p26'), pg_temp.cat('CMP'), '{"unit": "sar"}'),
  '42501', 'a manager does not say how a KPI is measured', 'access.needs_level');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.kpi_measure_set(%L, %L, %L)', current_setting('t.p26'), pg_temp.cat('PROBLEM'), '{"source": "typed"}'),
  'P0001', 'a KPI with achievements under it stays counted', 'kpi.achievements_held');
select test.raises(format('select api.kpi_measure_set(%L, %L, %L)', current_setting('t.p26'), pg_temp.cat('CMP'), '{"source": "counted"}'),
  'P0001', 'one with results stays typed', 'kpi.results_held');

-- a month's target stays while a result sits under it, whichever way it would go
create function pg_temp.target(k text, m text) returns jsonb language sql as $$
  select t from jsonb_array_elements(api.targets(current_setting('t.p26')::uuid)) t where t ->> 'category_code' = k and t ->> 'month' = m $$;
grant execute on function pg_temp.target(text, text) to authenticated;
select test.raises(format('select api.target_delete(%L, %L)', pg_temp.target('SAT', '2026-10-01') ->> 'id', 'Made-up reason'),
  'P0001', 'a target with a result under it is not removed', 'kpi.result_under_target');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'), pg_temp.cat('SAT'), 'q4', '{"value": null}'),
  'P0001', 'nor by emptying its quarter', 'kpi.result_under_target');
select test.raises(format('select api.target_save(%L, null, %L, %s)', pg_temp.target('SAT', '2026-10-01') ->> 'id', '{"month": "2026-09-01"}',
  pg_temp.target('SAT', '2026-10-01') ->> 'version'), 'P0001', 'nor moved to another month', 'kpi.result_under_target');
select test.runs(format('select api.target_save(%L, null, %L, %s)', pg_temp.target('SAT', '2026-10-01') ->> 'id', '{"target_value": "90"}',
  pg_temp.target('SAT', '2026-10-01') ->> 'version'), 'its figure can still be changed');
select set_config('t.req', api.target_delete((pg_temp.target('SAT', '2026-12-01') ->> 'id')::uuid, 'Made-up reason') ->> 'request_id', true);
select test.eq(pg_temp.target('SAT', '2026-12-01'), null::jsonb, 'a month with no result lets its target go');
select api.undo(current_setting('t.req')::uuid);

-- a copied plan measures them the same way and carries no result
select set_config('t.p27', api.plan_add(test.department('commercial'), 2027, null, current_setting('t.p26')::uuid, '{"targets": true}') ->> 'id', true);
select test.eq((select jsonb_build_array(k -> 'source', k -> 'unit', k -> 'combine', jsonb_array_length(k -> 'months'), k -> 'source_fixed')
  from jsonb_array_elements(api.plan_kpis(current_setting('t.p27')::uuid) -> 'kpis') k where k ->> 'code' = 'SAT'),
  '["typed", "percent", "average", 3, null]'::jsonb, 'next year''s plan keeps the unit, the rule and the targets, with no result');

-- removed: its results go with its targets, and one Undo brings both back
select set_config('t.req', api.kpi_remove(current_setting('t.p26')::uuid, pg_temp.cat('SAT'), 'Made-up reason') ->> 'request_id', true);
select test.as_owner();
select test.eq((select count(*) from perf.kpi_reading r where r.plan_id = current_setting('t.p26')::uuid and r.deleted_at is not null), 2::bigint,
  'a removed KPI''s two results go with it');
select test.as_person(current_setting('t.admin')::uuid);
select api.undo(current_setting('t.req')::uuid);
select test.eq((pg_temp.quarter('SAT') ->> 'actual')::numeric, 85::numeric, 'and come back with it');
