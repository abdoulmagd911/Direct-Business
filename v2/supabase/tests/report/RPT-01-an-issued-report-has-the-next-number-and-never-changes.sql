-- RPT-01 — Issuing a numbered report (Landing 79, V715, V716, V718). A draft is started for a period by someone who writes
-- reports, filled in, and issued once its period is over: it takes the next number of its year, keeps every figure and
-- line as they stood and never changes again, an Undo included. Drafts are read by those who write reports; money in an
-- issued report only by those with Finance. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-issued-report-changes.sql, a-member-reads-a-draft-report.sql,
--            an-issued-report-shows-money-without-finance.sql, a-report-number-is-given-twice.sql,
--            a-report-is-issued-before-its-period-ends.sql, an-issued-report-reads-live.sql.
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

-- ---------------------------------------------------------------- who starts one, and for which period
select test.raises(format('select api.report_add(%L, %L)', current_setting('t.monthly'), '2026-11-01'), '42501',
  'a member does not write reports', 'access.needs_level');
select test.as_person(current_setting('t.head')::uuid);
select test.raises(format('select api.report_add(%L, %L)', current_setting('t.monthly'), '2026-11-02'), 'P0001',
  'a period starts on the first of a month', 'report.period_invalid');
select test.raises(format('select api.report_add(%L, %L)', current_setting('t.quarterly'), '2026-11-01'), 'P0001',
  'a quarter starts in January, April, July or October', 'report.period_invalid');
select test.raises(format('select api.report_add(%L, %L)', current_setting('t.monthly'), '2023-11-01'), 'P0001',
  'no year before the first', 'report.period_invalid');
select test.raises(format('select api.report_add(%L, %L, %L)', current_setting('t.monthly'), '2026-11-01', current_setting('t.a')),
  'P0001', 'the Responsible writes reports', 'report.person_invalid');
select set_config('t.oct', api.report_add(current_setting('t.monthly')::uuid, '2026-10-01') ->> 'id', true);
select set_config('t.nov', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
select set_config('t.dec', api.report_add(current_setting('t.monthly')::uuid, '2026-12-01', current_setting('t.mgr')::uuid) ->> 'id', true);
select set_config('t.q3', api.report_add(current_setting('t.quarterly')::uuid, '2026-07-01') ->> 'id', true);
select test.raises(format('select api.report_add(%L, %L)', current_setting('t.monthly'), '2026-11-01'), 'P0001',
  'one report a period', 'report.exists');
select test.eq(api.report(current_setting('t.nov')::uuid) ->> 'to', '2026-11-30', 'November ends on the 30th');
select test.eq(api.report(current_setting('t.nov')::uuid) ->> 'due_on', '2026-12-05', 'and is due on the kind''s day after it');
select test.eq(api.report(current_setting('t.q3')::uuid) ->> 'due_on', '2026-10-08', 'the quarter on its own');
select test.eq((select string_agg(s ->> 'type', ' ') from jsonb_array_elements(api.report(current_setting('t.nov')::uuid) -> 'sections') s),
  'results kpi_pace pipeline achievements challenges next_targets', 'a month starts with six sections');
select test.eq(jsonb_array_length(api.report(current_setting('t.q3')::uuid) -> 'sections'), 7, 'a quarter with seven');

-- ---------------------------------------------------------------- a draft reads live
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'results') #>> '{data,now,revenue}', '400.00', 'its month''s revenue');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'results') #>> '{data,before,revenue}', '100.00', 'beside the same month a year before');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'achievements') #>> '{data,total}', '1', 'and the achievements of the month alone');
select pg_temp.save_lines(current_setting('t.oct')::uuid, 'challenges',
  '[{"body": " Made-up delay "}, {"body": "Made-up solved one", "open": false}]');
select pg_temp.save_lines(current_setting('t.nov')::uuid, 'next_targets', '[{"body": "Made-up target", "on": "2026-12-20"}]');
select test.eq(pg_temp.section(api.report(current_setting('t.oct')::uuid), 'challenges') #>> '{data,lines,0,body}', 'Made-up delay', 'a typed line, trimmed');
select test.raises(format('select pg_temp.save_lines(%L, %L, %L)', current_setting('t.nov'), 'results', '[]'), 'P0001',
  'a section the app fills is not typed', 'report.section_invalid');
select test.raises(format('select api.report_lines_save(%L, 1, %L, %L)', current_setting('t.nov'),
  pg_temp.section(api.report(current_setting('t.nov')::uuid), 'challenges') ->> 'id', '[]'), 'P0001',
  'a draft changed since is not written over', 'common.conflict');
-- the lines are whole: one left out is taken off
select pg_temp.save_lines(current_setting('t.oct')::uuid, 'challenges', jsonb_build_array(
  pg_temp.section(api.report(current_setting('t.oct')::uuid), 'challenges') #> '{data,lines,0}'));
select test.eq(jsonb_array_length(pg_temp.section(api.report(current_setting('t.oct')::uuid), 'challenges') #> '{data,lines}'), 1, 'a line left out is taken off');

-- ---------------------------------------------------------------- who reads a draft
select test.as_person(current_setting('t.a')::uuid);
select test.raises(format('select api.report(%L)', current_setting('t.nov')), 'P0002', 'a member does not read a draft', 'common.not_found');
select test.eq(jsonb_array_length(api.reports(2026) -> 'rows'), 0, 'nor sees it in the list');
select test.as_person(current_setting('t.other')::uuid);
select test.raises(format('select api.report(%L)', current_setting('t.nov')), 'P0002', 'nor does another department', 'common.not_found');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(jsonb_array_length(api.reports(2026) -> 'rows'), 4, 'a manager writes reports and sees the drafts');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'results') -> 'data', 'null'::jsonb, 'without the figures of a page closed to them');
select test.raises(format('select pg_temp.issue(%L)', current_setting('t.nov')), '42501', 'and issues none that holds them', 'report.needs_page');

-- ---------------------------------------------------------------- issuing
select test.as_person(current_setting('t.head')::uuid);
select test.raises(format('select pg_temp.issue(%L)', current_setting('t.dec')), 'P0001', 'a month still running is not issued', 'report.period_open');
select test.eq(api.report(current_setting('t.oct')::uuid) ->> 'next_number', 'RPT-2026-001', 'the number it will take');
select test.eq(pg_temp.issue(current_setting('t.oct')::uuid) ->> 'number', 'RPT-2026-001', 'the first of the year');
select set_config('t.issue', pg_temp.issue(current_setting('t.nov')::uuid)::text, true);
select test.eq(current_setting('t.issue')::jsonb ->> 'number', 'RPT-2026-002', 'then the second');
select test.eq(pg_temp.issue(current_setting('t.q3')::uuid) ->> 'number', 'RPT-2026-003', 'one row of numbers for every kind');
select set_config('t.dec25', api.report_add(current_setting('t.monthly')::uuid, '2025-12-01') ->> 'id', true);
select test.eq(pg_temp.issue(current_setting('t.dec25')::uuid) ->> 'number', 'RPT-2025-001', 'each year starts again');

-- ---------------------------------------------------------------- issued is closed
select test.raises(format('select pg_temp.issue(%L)', current_setting('t.nov')), 'P0001', 'it is issued once', 'report.issued');
select test.raises(format('select api.report_remove(%L, %s)', current_setting('t.nov'), api.report(current_setting('t.nov')::uuid) ->> 'version'),
  'P0001', 'it is not removed', 'report.issued');
select test.raises(format('select api.undo(%L)', current_setting('t.issue')::jsonb ->> 'request_id'), 'P0001', 'nor undone', 'report.issued');
select test.as_owner();
select test.raises(format('update report.report set due_on = due_on + 1 where id = %L', current_setting('t.nov')), 'P0001', 'nor changed underneath', 'report.issued');
select test.raises(format('update report.line set body = %L where report_id = %L', 'Changed', current_setting('t.nov')), 'P0001', 'nor its lines', 'report.issued');
select test.as_person(current_setting('t.a')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up late one", "happened_on": "2026-11-20"}');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'achievements') #>> '{data,total}', '1',
  'an achievement logged later does not move an issued report');
select test.eq(jsonb_array_length(api.reports(2026) -> 'rows'), 3, 'a member reads the issued ones');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'results') -> 'data', 'null'::jsonb, 'without the money: no Finance, no figures');
select test.eq((pg_temp.section(api.report(current_setting('t.nov')::uuid), 'results') ->> 'closed')::boolean, true, 'and is told so');
select test.eq((select bool_and((i ->> 'hidden')::boolean and i -> 'actual' = 'null'::jsonb)
  from jsonb_array_elements(pg_temp.section(api.report(current_setting('t.q3')::uuid), 'plan_indicators') #> '{data,rows}') i), true,
  'nor in the plan indicators');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'results') #>> '{data,now,revenue}', '400.00', 'who has Finance reads them');
select test.raises($$select api.reports(2023)$$, 'P0001', 'a year before the first is refused', 'report.period_invalid');
select test.eq(api.reports(2027) -> 'rows', '[]'::jsonb, 'next year opens, empty');

-- ---------------------------------------------------------------- a draft is taken off, and back
select set_config('t.sep', api.report_add(current_setting('t.monthly')::uuid, '2026-09-01') ->> 'id', true);
select set_config('t.gone', api.report_remove(current_setting('t.sep')::uuid, 1) ->> 'request_id', true);
select test.raises(format('select api.report(%L)', current_setting('t.sep')), 'P0002', 'a removed draft is gone', 'common.not_found');
select api.undo(current_setting('t.gone')::uuid);
select test.eq(api.report(current_setting('t.sep')::uuid) ->> 'status', 'draft', 'and one Undo brings it back');
