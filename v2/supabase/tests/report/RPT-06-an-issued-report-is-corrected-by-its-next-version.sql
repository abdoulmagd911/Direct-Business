-- RPT-06 — Correcting an issued report (Landing 94, V770 to V774; V36). The issued report stays as it is; a correction is
-- its next version, with a reason, under the same number with -V2 after it; the one before says what replaced it. Every
-- version says what changed since, and to nobody more than the report itself does. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-correction-*.sql, a-replaced-report-is-still-the-last-one.sql,
--            what-changed-shows-money-without-finance.sql, a-hidden-figure-says-provisional.sql.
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

create function pg_temp.changes(l jsonb) returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', c ->> 'how', c ->> 'type', c ->> 'kind',
    coalesce(c #>> '{item,at}', c #>> '{item,month}'), coalesce(c #>> '{item,figure}', c #>> '{item,source}', c #>> '{item,body}')), '; '), '') from jsonb_array_elements(l) c $$;
create function pg_temp.head_of(p_number text) returns uuid language sql security definer as $$
  select id from report.report where number = p_number $$;
grant execute on function pg_temp.changes(jsonb), pg_temp.head_of(text) to authenticated;

-- ---------------------------------------------------------------- November and the third quarter, issued
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.oct', api.report_add(current_setting('t.monthly')::uuid, '2026-10-01') ->> 'id', true);
select set_config('t.nov', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
select set_config('t.q3', api.report_add(current_setting('t.quarterly')::uuid, '2026-07-01') ->> 'id', true);
select pg_temp.save_lines(current_setting('t.nov')::uuid, 'challenges', '[{"body": "Made-up delay"}, {"body": "Made-up solved one", "open": false}]');
select test.raises(format('select api.report_correct(%L, %L)', current_setting('t.nov'), 'Made-up reason'), 'P0001',
  'a draft is changed, not corrected', 'report.not_issued');
select pg_temp.issue(current_setting('t.oct')::uuid);
select set_config('v2.test_now', '2026-12-03 09:05:00+03', true);
select pg_temp.issue(current_setting('t.nov')::uuid);
select set_config('v2.test_now', '2026-12-03 09:10:00+03', true);
select pg_temp.issue(current_setting('t.q3')::uuid);
select test.eq(api.report(current_setting('t.nov')::uuid) -> 'since', '[]'::jsonb, 'nothing has changed yet');
select test.eq((api.report(current_setting('t.nov')::uuid) ->> 'can_correct')::boolean, true, 'who writes reports may correct it');
select set_config('t.kept', api.report(current_setting('t.nov')::uuid) ->> 'sections', true);

-- ---------------------------------------------------------------- the figures move after the issue
select api.finance_import('invoices', jsonb_build_array(
  jsonb_build_object('ref', 'TX-9203', 'status', 'Fully Paid', 'created_on', '2026-11-12', 'paid_on', '2026-11-12', 'total_sar', 50,
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'product', 'Direct Hotels', 'name', 'Made-up night', 'total_sar', 50)))),
  '2026-12-03 08:00:00+03');
select test.as_person(current_setting('t.a')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up late one", "happened_on": "2026-11-20"}');
select test.eq(pg_temp.changes(api.report(current_setting('t.nov')::uuid) -> 'since'), 'added achievements achievement',
  'without Finance the list says no money');
select test.eq((api.report(current_setting('t.nov')::uuid) ->> 'can_correct')::boolean, false, 'a member corrects nothing');
select test.raises(format('select api.report_correct(%L, %L)', current_setting('t.nov'), 'Made-up reason'), '42501',
  'a member does not correct', 'access.needs_level');
select test.as_person(current_setting('t.other')::uuid);
select test.raises(format('select api.report_correct(%L, %L)', current_setting('t.nov'), 'Made-up reason'), 'P0002',
  'nor does another department', 'common.not_found');
select test.as_person(current_setting('t.head')::uuid);
select test.eq((select (c ->> 'before')::numeric || ' ' || (c ->> 'after')::numeric
  from jsonb_array_elements(api.report(current_setting('t.nov')::uuid) -> 'since') c
  where c #>> '{item,figure}' = 'revenue' and c #>> '{item,at}' = 'now'), '400.00 450.00', 'the issued report says its revenue has moved, from what to what');
select test.eq(api.report(current_setting('t.nov')::uuid) ->> 'sections', current_setting('t.kept'), 'and keeps every figure it was issued with');

-- ---------------------------------------------------------------- a correction is begun
select test.raises(format('select api.report_correct(%L, %L)', current_setting('t.nov'), '  '), 'P0001', 'a correction has a reason', 'report.reason_needed');
select set_config('t.begun', api.report_correct(current_setting('t.nov')::uuid, ' Made-up late invoice ')::text, true);
select set_config('t.v2', current_setting('t.begun')::jsonb ->> 'id', true);
select test.raises(format('select api.report_correct(%L, %L)', current_setting('t.nov'), 'Again'), 'P0001', 'one correction at a time', 'report.correcting');
select test.eq(api.report(current_setting('t.v2')::uuid) ->> 'edition', '2', 'it is version 2');
select test.eq(api.report(current_setting('t.v2')::uuid) ->> 'reason', 'Made-up late invoice', 'with its reason, trimmed');
select test.eq(api.report(current_setting('t.v2')::uuid) ->> 'next_number', 'RPT-2026-002-V2', 'the number it will take');
select test.eq((select string_agg(concat(l ->> 'body', ' ', l ->> 'open'), ', ')
  from jsonb_array_elements(pg_temp.section(api.report(current_setting('t.v2')::uuid), 'challenges') #> '{data,lines}') l),
  'Made-up delay true, Made-up solved one false', 'what was typed comes along as it stood');
select test.eq(api.report(current_setting('t.nov')::uuid) ->> 'correction', current_setting('t.v2'), 'the issued report leads to the draft');
select test.eq(api.report(current_setting('t.nov')::uuid) -> 'replaced_by', 'null'::jsonb, 'which has replaced nothing yet');
select test.as_person(current_setting('t.a')::uuid);
select test.raises(format('select api.report(%L)', current_setting('t.v2')), 'P0002', 'a member does not read the draft', 'common.not_found');
select test.eq(api.report(current_setting('t.nov')::uuid) -> 'correction', 'null'::jsonb, 'nor hears of it');

-- the pipeline stays the picture of the day of the issue
select test.as_owner();
update pipeline.board set name_en = 'Made-up ' || name_en where deleted_at is null;
select test.as_person(current_setting('t.head')::uuid);
select test.eq((pg_temp.section(api.report(current_setting('t.v2')::uuid), 'pipeline') -> 'data') - 'as_of',
  pg_temp.section(api.report(current_setting('t.nov')::uuid), 'pipeline') -> 'data', 'a correction does not take today''s pipeline');
select test.eq((select bool_and(b ->> 'name_en' not like 'Made-up%') from jsonb_array_elements(
  pg_temp.section(api.report(current_setting('t.v2')::uuid), 'pipeline') #> '{data,boards}') b), true, 'which has other names by now');
select test.eq(pg_temp.section(api.report(current_setting('t.v2')::uuid), 'pipeline') #>> '{data,as_of}', '2026-12-03', 'and says which day it is from');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'pipeline') #>> '{data,as_of}', null, 'the first version is of its own day');

-- a typed line changed, one left out, one more
select pg_temp.save_lines(current_setting('t.v2')::uuid, 'challenges', '[{"body": "Made-up delay", "open": false}, {"body": "Made-up new one"}]');
select test.eq(pg_temp.changes((select jsonb_agg(c) from jsonb_array_elements(api.report(current_setting('t.v2')::uuid) #> '{corrects,changes}') c where c ->> 'kind' = 'line')),
  'changed challenges line Made-up delay; added challenges line Made-up new one; removed challenges line Made-up solved one', 'the list names each line');

-- ---------------------------------------------------------------- a draft taken off, then begun again
select test.eq(api.report_remove(current_setting('t.v2')::uuid, (api.report(current_setting('t.v2')::uuid) ->> 'version')::int) ->> 'id', current_setting('t.v2'), 'a correction begun can be taken off');
select set_config('t.begun', api.report_correct(current_setting('t.nov')::uuid, 'Made-up second go')::text, true);
select api.undo((current_setting('t.begun')::jsonb ->> 'request_id')::uuid);
select test.eq((api.report(current_setting('t.nov')::uuid) ->> 'can_correct')::boolean, true, 'an Undo takes it off as well');
select set_config('t.v2', api.report_correct(current_setting('t.nov')::uuid, 'Made-up late invoice') ->> 'id', true);
select pg_temp.save_lines(current_setting('t.v2')::uuid, 'challenges', '[{"body": "Made-up delay, longer"}]');

-- ---------------------------------------------------------------- issued: the second version
select set_config('t.issue', pg_temp.issue(current_setting('t.v2')::uuid)::text, true);
select test.eq(current_setting('t.issue')::jsonb ->> 'number', 'RPT-2026-002-V2', 'the same number, with its version');
select test.raises(format('select api.undo(%L)', current_setting('t.issue')::jsonb ->> 'request_id'), 'P0001', 'it is not undone', 'report.issued');
select test.eq(api.report(current_setting('t.nov')::uuid) #>> '{replaced_by,number}', 'RPT-2026-002-V2', 'the first says what replaced it');
select test.eq(api.report(current_setting('t.nov')::uuid) ->> 'sections', current_setting('t.kept'), 'and still reads as it was issued');
select test.eq(api.report(current_setting('t.nov')::uuid) -> 'since', 'null'::jsonb, 'without a list of its own');
select test.raises(format('select api.report_correct(%L, %L)', current_setting('t.nov'), 'Again'), 'P0001', 'the version that stands is corrected', 'report.replaced');
select test.eq(api.report(current_setting('t.v2')::uuid) #>> '{corrects,number}', 'RPT-2026-002', 'the second says which it corrects');
select test.eq(api.report(current_setting('t.v2')::uuid) ->> 'issued_by', current_setting('t.head'), 'and who issued it');
select test.eq((select (c ->> 'after')::numeric::text from jsonb_array_elements(api.report(current_setting('t.v2')::uuid) #> '{corrects,changes}') c
  where c #>> '{item,figure}' = 'revenue' and c #>> '{item,at}' = 'now'), '450.00', 'with the revenue as it is now');
select test.eq((select string_agg(concat(r ->> 'number', ' ', r ->> 'edition', ' ', r ->> 'replaced'), ', ') from jsonb_array_elements(api.reports(2026) -> 'rows') r),
  'RPT-2026-003 1 false, RPT-2026-002-V2 2 false, RPT-2026-002 1 true, RPT-2026-001 1 false', 'the list holds both, the newest first');
select test.as_owner();
select test.raises(format('update report.report set reason = %L where id = %L', 'Other', current_setting('t.v2')), 'P0001', 'a correction is closed as well', 'report.issued');
select test.raises(format('insert into report.line (report_id, section_id, body, sort, created_by) select %L, section_id, %L, 9, %L from report.line where report_id = %L limit 1',
  current_setting('t.nov'), 'Slipped in', current_setting('t.head'), current_setting('t.nov')), 'P0001', 'and the first one stays closed', 'report.issued');

-- who has no Finance reads both versions, and no money in either
select test.as_person(current_setting('t.a')::uuid);
select test.eq(pg_temp.changes(api.report(current_setting('t.v2')::uuid) #> '{corrects,changes}'),
  'added achievements achievement; added challenges line Made-up delay, longer; removed challenges line Made-up delay; removed challenges line Made-up solved one',
  'what changed, without the money');
select test.eq(api.report(current_setting('t.nov')::uuid) #>> '{replaced_by,number}', 'RPT-2026-002-V2', 'and is told the first was replaced');

-- ---------------------------------------------------------------- a third version, and what follows
select test.as_person(current_setting('t.head')::uuid);
select set_config('v2.test_now', '2026-12-04 08:00:00+03', true);
select set_config('t.v3', api.report_correct(current_setting('t.v2')::uuid, 'Made-up last word') ->> 'id', true);
select test.eq(pg_temp.issue(current_setting('t.v3')::uuid) ->> 'number', 'RPT-2026-002-V3', 'the version is counted, not piled up');
select test.eq(pg_temp.section(api.report(current_setting('t.v3')::uuid), 'pipeline') #>> '{data,as_of}', '2026-12-03', 'the pipeline is still the first day''s');
select test.eq(api.report(current_setting('t.v3')::uuid) #> '{corrects,changes}', '[]'::jsonb, 'nothing differs from the second');
select set_config('t.dec', api.report_add(current_setting('t.monthly')::uuid, '2026-12-01') ->> 'id', true);
select test.eq((select string_agg(l ->> 'body', ', ') from jsonb_array_elements(pg_temp.section(api.report(current_setting('t.dec')::uuid), 'challenges') #> '{data,lines}') l),
  'Made-up delay, longer', 'the next month takes what is open from the version that stands');
select test.eq(api.report(current_setting('t.dec')::uuid) ->> 'next_number', 'RPT-2026-004', 'a correction uses up no number');
-- an older month corrected does not become the last report
select set_config('v2.test_now', '2026-12-04 09:00:00+03', true);
select set_config('t.oct2', api.report_correct(current_setting('t.oct')::uuid, 'Made-up October') ->> 'id', true);
select pg_temp.issue(current_setting('t.oct2')::uuid);
select test.eq((select string_agg(coalesce(r ->> 'number', 'draft'), ', ') from jsonb_array_elements(api.overview_reports(10) -> 'rows') r),
  'RPT-2026-003, RPT-2026-002-V3, draft', 'the Overview shows the version that stands, of the last month');
