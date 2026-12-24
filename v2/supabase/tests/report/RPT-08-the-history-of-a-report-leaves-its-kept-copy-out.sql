-- RPT-08 — The history of a report tells of its changes, not of the copy kept at its issue (Landing 94, V775). Activity, the
-- record's own history and the search of Activity leave the copy out for everybody; a target typed for a Finance figure is
-- read by who may read the figure. The issue itself is still told. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-history-holds-the-kept-copy.sql, the-search-reads-the-kept-copy.sql,
--            a-records-history-holds-the-kept-copy.sql, a-typed-target-is-told-without-finance.sql.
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


select test.as_person(current_setting('t.head')::uuid);
select set_config('t.nov', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
select set_config('t.q3', api.report_add(current_setting('t.quarterly')::uuid, '2026-07-01') ->> 'id', true);
select api.report_figures_save(current_setting('t.q3')::uuid, (api.report(current_setting('t.q3')::uuid) ->> 'version')::int, (
  select jsonb_agg(jsonb_build_object('id', i ->> 'id', 'target', 7654321, 'actual', null))
  from jsonb_array_elements(pg_temp.section(api.report(current_setting('t.q3')::uuid), 'plan_indicators') #> '{data,rows}') i where i ->> 'source' = 'revenue'));
select pg_temp.issue(current_setting('t.nov')::uuid);

create function pg_temp.told(l jsonb) returns text language sql as $$
  select string_agg(distinct f, ' ' order by f) from jsonb_path_query(l, '$[*].changes[*] ? (@.entity == "report" && @.action == "update")') c,
    jsonb_array_elements_text(c -> 'fields') f $$;
grant execute on function pg_temp.told(jsonb) to authenticated;
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.told(api.activity(p_limit => 200)) like '%number%', true, 'Activity tells that the report was issued');
select test.eq(jsonb_path_exists(api.activity(p_limit => 200), '$.**.snapshot'), false, 'without the copy kept at the issue');
select test.eq(pg_temp.told(api.activity(p_limit => 200)) like '%snapshot%', false, 'and without naming it');
select test.eq(jsonb_array_length(api.activity(p_q => 'finance_summary')) + jsonb_array_length(api.activity(p_q => 'kpi_pace')), 0, 'a search does not read the copy');
select test.eq(position('7654321' in api.activity(p_limit => 200)::text), 0, 'nor is a target of a Finance figure told');
select test.eq(jsonb_path_exists(api.record_history('report', current_setting('t.nov')::uuid), '$.**.snapshot'), false, 'the record''s own history is the same');
select test.eq(jsonb_array_length(api.record_history('report', current_setting('t.nov')::uuid)) >= 2, true, 'and is not empty');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(position('7654321' in api.activity(p_limit => 200)::text) > 0, true, 'who has Finance reads the target');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('RPT-08''s own records and people');
