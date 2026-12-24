-- RPT-07 — What a reader without Finance is told of money in an issued report (Landing 94, V773, V774). A figure that is
-- hidden does not say that it is provisional, on the screen or in a file, and the list of what changed leaves out
-- Finance's own figures. A KPI counted in riyals is none of them and stays in both (V505, V776). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-hidden-figure-says-provisional.sql, what-changed-shows-money-without-finance.sql,
--            a-kpi-in-riyals-is-left-out-of-what-changed.sql.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select set_config('t.other', test.person('Test Elsewhere', 'head', 'test_elsewhere')::text, true);
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);
select set_config('t.quarterly', (select id::text from report.kind where months = 3), true);
update core.role_page_level set level = 'none' where page_key = 'finance' and deleted_at is null
  and role_id in (select id from core.role where key in ('member', 'manager'));

create function pg_temp.section(r jsonb, t text) returns jsonb language sql as $$
  select s from jsonb_array_elements(r -> 'sections') s where s ->> 'type' = t $$;
create function pg_temp.save_lines(p_id uuid, t text, l jsonb) returns jsonb language sql as $$
  select api.report_lines_save(p_id, (api.report(p_id) ->> 'version')::int, (pg_temp.section(api.report(p_id), t) ->> 'id')::uuid, l) $$;
create function pg_temp.issue(p_id uuid) returns jsonb language sql as $$
  select api.report_issue(p_id, (api.report(p_id) ->> 'version')::int) $$;
grant execute on function pg_temp.section(jsonb, text), pg_temp.save_lines(uuid, text, jsonb), pg_temp.issue(uuid) to authenticated;

-- ---------------------------------------------------------------- what November holds
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), 2026);
select test.as_person(current_setting('t.head')::uuid);
select api.finance_import('invoices', jsonb_build_array(
  jsonb_build_object('ref', 'TX-9201', 'status', 'Fully Paid', 'created_on', '2026-11-10', 'paid_on', '2026-11-10', 'total_sar', 400,
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'product', 'Direct Hotels', 'name', 'Made-up night', 'total_sar', 400))),
  jsonb_build_object('ref', 'TX-9202', 'status', 'Fully Paid', 'created_on', '2025-11-10', 'paid_on', '2025-11-10', 'total_sar', 100,
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'product', 'Direct Hotels', 'name', 'Made-up night', 'total_sar', 100)))),
  '2026-12-02 09:00:00+03');
select test.as_person(current_setting('t.a')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix in November", "happened_on": "2026-11-15"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix in October", "happened_on": "2026-10-15"}');


-- a transaction of the third quarter whose cost nobody knows yet: the money is provisional
select test.as_person(current_setting('t.head')::uuid);
select api.finance_import('invoices', jsonb_build_array(
  jsonb_build_object('ref', 'TX-9301', 'status', 'Fully Paid', 'created_on', '2026-08-10', 'paid_on', '2026-08-10', 'total_sar', 700,
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'product', 'Direct Hotels', 'name', 'Made-up night', 'total_sar', 700)))),
  '2026-12-02 10:00:00+03');
select set_config('t.q3', api.report_add(current_setting('t.quarterly')::uuid, '2026-07-01') ->> 'id', true);
select pg_temp.issue(current_setting('t.q3')::uuid);
create function pg_temp.money(r jsonb) returns text language sql as $$
  select string_agg(concat_ws(' ', i ->> 'source', coalesce(i ->> 'actual', '-'), coalesce(i ->> 'provisional', '-')), ', ' order by i ->> 'source')
  from jsonb_array_elements(pg_temp.section(r, 'plan_indicators') #> '{data,rows}') i where i ->> 'source' in ('revenue', 'profit') $$;
grant execute on function pg_temp.money(jsonb) to authenticated;
select test.eq(pg_temp.money(api.report(current_setting('t.q3')::uuid)), 'profit 0 true, revenue 700.00 true', 'who has Finance reads that the money is provisional');
select test.as_person(current_setting('t.a')::uuid);
select test.eq(pg_temp.money(api.report(current_setting('t.q3')::uuid)), 'profit - -, revenue - -', 'who has not reads neither the figure nor the word');

-- the money moves
select test.as_person(current_setting('t.head')::uuid);
select api.finance_import('invoices', jsonb_build_array(
  jsonb_build_object('ref', 'TX-9302', 'status', 'Fully Paid', 'created_on', '2026-08-11', 'paid_on', '2026-08-11', 'total_sar', 33,
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'product', 'Direct Hotels', 'name', 'Made-up night', 'total_sar', 33)))),
  '2026-12-03 08:00:00+03');
select test.eq((select count(*) > 0 from jsonb_array_elements(api.report(current_setting('t.q3')::uuid) -> 'since') c
  where c ->> 'type' = 'plan_indicators' and c #>> '{item,source}' = 'revenue' and (c #>> '{after,actual}')::numeric = 733), true, 'Finance reads what the indicator is now');
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.report(current_setting('t.q3')::uuid) -> 'since', '[]'::jsonb, 'without Finance no line says that money moved');
select test.as_owner();
select test.eq((select string_agg(f.key, ' ' order by f.key) from report.facts('[{"id": "s", "type": "kpi_pace", "data": {"rows": [
  {"code": "K1", "measure": "count", "target": 1, "actual": 1}, {"code": "K1", "measure": "value", "target": 9, "actual": 9},
  {"code": "K2", "measure": "typed", "unit": "sar", "target": 9, "actual": 9}, {"code": "K3", "measure": "typed", "unit": "percent", "target": 9, "actual": 9}]}}]') f
  where f.kind = 'measure'), 'K1:count K1:value K2:typed K3:typed', 'a KPI counted in riyals is in the list, as it is in the report');
