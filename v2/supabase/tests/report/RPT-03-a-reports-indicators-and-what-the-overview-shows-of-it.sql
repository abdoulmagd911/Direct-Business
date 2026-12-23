-- RPT-03 — A report's plan indicators and its place on the Overview (Landing 79, V717). A KPI's target is the sum of its
-- months and its pace is read as KPI pace reads it; a Finance figure is read, with a target typed for it; a typed one holds
-- both. A challenge still open comes along to the next report. A draft whose period is over waits on its Responsible, and
-- the Overview's Reports block shows the last issued of each kind and the open drafts. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-report-waits-on-everyone.sql, a-finance-figure-is-typed-into-a-report.sql,
--            a-solved-challenge-comes-along.sql.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);
select set_config('t.quarterly', (select id::text from report.kind where months = 3), true);
create function pg_temp.section(r jsonb, t text) returns jsonb language sql as $$
  select s from jsonb_array_elements(r -> 'sections') s where s ->> 'type' = t $$;
create function pg_temp.save_lines(p_id uuid, t text, l jsonb) returns jsonb language sql as $$
  select api.report_lines_save(p_id, (api.report(p_id) ->> 'version')::int, (pg_temp.section(api.report(p_id), t) ->> 'id')::uuid, l) $$;
create function pg_temp.ind(p_id uuid, k text) returns jsonb language sql as $$
  select i from jsonb_array_elements(pg_temp.section(api.report(p_id), 'plan_indicators') #> '{data,rows}') i
  where i ->> 'source' = k $$;
grant execute on function pg_temp.section(jsonb, text), pg_temp.save_lines(uuid, text, jsonb), pg_temp.ind(uuid, text) to authenticated;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p26', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select set_config('t.problem', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'PROBLEM'), true);
select api.plan_set_status(current_setting('t.p26')::uuid, 'active', (api.plan(current_setting('t.p26')::uuid) ->> 'version')::int);
select api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q3', '{"count": 6}');
select api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q4', '{"count": 6}');
select api.report_setup_save(current_setting('t.quarterly')::uuid, (
  select jsonb_build_object('kind', k, 'sections', k -> 'sections', 'numbering', s -> 'numbering', 'indicators', k -> 'indicators' ||
    '[{"source": "kpi_count", "category_code": "PROBLEM", "shown": true}, {"source": "typed", "name_en": "Made-up rate", "percent": true, "shown": true}]')
  from api.report_setup() s, jsonb_array_elements(s -> 'kinds') k where k ->> 'id' = current_setting('t.quarterly')));
select test.as_person(current_setting('t.a')::uuid);
select api.achievement_log(jsonb_build_object('category', 'PROBLEM', 'title', 'Made-up fix ' || d, 'happened_on', d))
from unnest(array['2026-07-05', '2026-08-06', '2026-09-07', '2026-10-08']) d;

-- ---------------------------------------------------------------- the indicators
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.q3', api.report_add(current_setting('t.quarterly')::uuid, '2026-07-01', current_setting('t.mgr')::uuid) ->> 'id', true);
select test.eq(pg_temp.ind(current_setting('t.q3')::uuid, 'kpi_count') - 'id' - 'name_en' - 'name_ar',
  '{"source": "kpi_count", "percent": false, "finance": false, "hidden": false, "target": 6, "actual": 3, "pace": 50, "status": "behind"}'::jsonb,
  'a KPI: the quarter''s six against its three, its own months only');
select test.eq(pg_temp.ind(current_setting('t.q3')::uuid, 'revenue') ->> 'status', 'not_measured', 'a Finance figure with no target is not judged');
create function pg_temp.figures(p_rows jsonb) returns jsonb language sql as $$
  select api.report_figures_save(current_setting('t.q3')::uuid, (api.report(current_setting('t.q3')::uuid) ->> 'version')::int, p_rows) $$;
select pg_temp.figures(jsonb_build_array(
  jsonb_build_object('id', pg_temp.ind(current_setting('t.q3')::uuid, 'revenue') ->> 'id', 'target', 1000),
  jsonb_build_object('id', pg_temp.ind(current_setting('t.q3')::uuid, 'typed') ->> 'id', 'target', 50, 'actual', 45)));
select test.eq(pg_temp.ind(current_setting('t.q3')::uuid, 'revenue') ->> 'target', '1000.00', 'its target is typed');
select test.eq(pg_temp.ind(current_setting('t.q3')::uuid, 'typed') ->> 'pace', '90', 'a typed rate is its actual over its target');
select test.eq(pg_temp.ind(current_setting('t.q3')::uuid, 'typed') ->> 'status', 'on_track', 'and is judged by the same bands');
select test.raises(format('select pg_temp.figures(%L)', jsonb_build_array(jsonb_build_object(
  'id', pg_temp.ind(current_setting('t.q3')::uuid, 'revenue') ->> 'id', 'actual', 999))), 'P0001', 'Finance''s own figure is never typed', 'report.figures_invalid');
select test.raises(format('select pg_temp.figures(%L)', jsonb_build_array(jsonb_build_object(
  'id', pg_temp.ind(current_setting('t.q3')::uuid, 'kpi_count') ->> 'id', 'target', 1))), 'P0001', 'nor a KPI''s', 'report.figures_invalid');
select test.eq((select jsonb_agg(jsonb_build_array(r -> 'target', r -> 'actual')) from jsonb_array_elements(
  pg_temp.section(api.report(current_setting('t.q3')::uuid), 'kpi_pace') #> '{data,rows}') r), '[[6, 3]]'::jsonb, 'KPI pace reads the same');

-- ---------------------------------------------------------------- open challenges come along
select set_config('t.sep', api.report_add(current_setting('t.monthly')::uuid, '2026-09-01') ->> 'id', true);
select pg_temp.save_lines(current_setting('t.sep')::uuid, 'challenges', jsonb_build_array(
  jsonb_build_object('body', 'Made-up open one', 'person_id', current_setting('t.a')), jsonb_build_object('body', 'Made-up solved one', 'open', false)));
select set_config('t.oct', api.report_add(current_setting('t.monthly')::uuid, '2026-10-01') ->> 'id', true);
select test.eq((select jsonb_agg(l ->> 'body') from jsonb_array_elements(pg_temp.section(api.report(current_setting('t.oct')::uuid), 'challenges') #> '{data,lines}') l),
  '["Made-up open one"]'::jsonb, 'what is still open, and only that');

-- ---------------------------------------------------------------- the Overview
select set_config('t.dec', api.report_add(current_setting('t.monthly')::uuid, '2026-12-01', current_setting('t.mgr')::uuid) ->> 'id', true);
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq((select jsonb_agg(jsonb_build_array(r ->> 'kind', r ->> 'id', r ->> 'on')) from jsonb_array_elements(api.overview_waits() -> 'rows') r),
  jsonb_build_array(jsonb_build_array('report_issue', current_setting('t.q3'), '2026-10-08')),
  'the quarter that is over waits on its Responsible, not the month still running');
select test.as_person(current_setting('t.head')::uuid);
select test.eq((select count(*)::int from jsonb_array_elements(api.overview_waits() -> 'rows') r where r ->> 'id' = current_setting('t.q3')), 0,
  'and on nobody else');
select api.report_issue(current_setting('t.sep')::uuid, (api.report(current_setting('t.sep')::uuid) ->> 'version')::int);
select test.eq((select jsonb_agg(r ->> 'id') from jsonb_array_elements(api.overview_reports() -> 'rows') r),
  jsonb_build_array(current_setting('t.sep'), current_setting('t.q3'), current_setting('t.oct'), current_setting('t.dec')),
  'the last issued, then the drafts by the day they are due');
select test.as_person(current_setting('t.a')::uuid);
select test.eq((select jsonb_agg(r ->> 'number') from jsonb_array_elements(api.overview_reports() -> 'rows') r), '["RPT-2026-001"]'::jsonb,
  'a member sees the issued one alone');
