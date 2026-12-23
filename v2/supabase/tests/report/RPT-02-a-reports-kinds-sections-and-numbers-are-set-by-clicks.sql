-- RPT-02 — The reports' set-up (Landing 79, V716, V719). An admin, and nobody else, adds a kind of report, names, orders,
-- hides, adds and removes its sections and indicators, and sets the numbering; a kind that has reports keeps its months;
-- an issued report keeps its own sections; a number already given is never given again. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-head-changes-the-reports-set-up.sql, a-used-report-number-is-set-again.sql,
--            a-kind-with-reports-changes-its-months.sql.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);

-- the set-up of one kind as the screen holds it, and a save of it with a change
create function pg_temp.kind(p_id uuid) returns jsonb language sql as $$
  select jsonb_build_object('kind', k, 'sections', k -> 'sections', 'indicators', k -> 'indicators', 'numbering', s -> 'numbering')
  from api.report_setup() s, jsonb_array_elements(s -> 'kinds') k where (k ->> 'id')::uuid = p_id $$;
create function pg_temp.set(p_path text[], p_value jsonb) returns jsonb language sql as $$
  select api.report_setup_save(current_setting('t.monthly')::uuid,
    jsonb_set(pg_temp.kind(current_setting('t.monthly')::uuid), p_path, p_value)) $$;
create function pg_temp.issue(p_start date) returns text language plpgsql as $$
declare r uuid := (api.report_add(current_setting('t.monthly')::uuid, p_start) ->> 'id')::uuid;
begin
  return api.report_issue(r, (api.report(r) ->> 'version')::int) ->> 'number';
end $$;
grant execute on function pg_temp.kind(uuid), pg_temp.set(text[], jsonb), pg_temp.issue(date) to authenticated;

select test.as_person(current_setting('t.head')::uuid);
select test.raises('select api.report_setup()', '42501', 'a head does not open the set-up', 'access.settings_admins_only');
select test.raises(format('select api.report_setup_save(%L, %L)', current_setting('t.monthly'), '{}'), '42501',
  'nor save it', 'access.settings_admins_only');
select test.eq(pg_temp.issue('2026-08-01'), 'RPT-2026-001', 'a report issued before the changes');

-- ---------------------------------------------------------------- the sections
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.save', pg_temp.set('{sections}', (
  select jsonb_agg(case when s ->> 'type' = 'results' then s || '{"name_en": " Made-up figures "}' when s ->> 'type' = 'pipeline' then s || '{"shown": false}'
                        else s end order by case when s ->> 'type' = 'challenges' then 0 else o end)
         || '[{"type": "notes", "name_en": "Made-up remarks", "shown": true}]'
  from jsonb_array_elements(pg_temp.kind(current_setting('t.monthly')::uuid) -> 'sections') with ordinality x (s, o)
  where s ->> 'type' <> 'kpi_pace'))::text, true);
select set_config('t.nov', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
select test.eq((select string_agg(coalesce(s ->> 'name_en', s ->> 'type'), ', ') from jsonb_array_elements(api.report(current_setting('t.nov')::uuid) -> 'sections') s),
  'challenges, Made-up figures, achievements, next_targets, Made-up remarks', 'named, ordered, hidden, added and removed');
select test.eq((select string_agg(s ->> 'type', ' ') from jsonb_array_elements(api.report((select (r ->> 'id')::uuid
    from jsonb_array_elements(api.reports(2026) -> 'rows') r where r ->> 'status' = 'issued')) -> 'sections') s),
  'results kpi_pace pipeline achievements challenges next_targets', 'the issued report keeps its own');
select api.undo((current_setting('t.save')::jsonb ->> 'request_id')::uuid);
select test.eq(jsonb_array_length(api.report(current_setting('t.nov')::uuid) -> 'sections'), 6, 'one Undo takes the whole save back');
select test.raises($$select pg_temp.set('{sections}', '[{"type": "results", "shown": true}, {"type": "results", "shown": true}]')$$,
  'P0001', 'a section the app fills stands once', 'report.section_invalid');
select test.raises($$select pg_temp.set('{sections}', '[{"type": "guess", "shown": true}]')$$, 'P0001', 'a type the app does not know', 'report.section_invalid');

-- ---------------------------------------------------------------- the kinds
select test.raises($$select pg_temp.set('{kind,months}', '3')$$, 'P0001', 'a kind with reports keeps its months', 'report.kind_used');
select test.raises($$select pg_temp.set('{kind,due_day}', '40')$$, 'P0001', 'a due day is a day every month has', 'report.setup_invalid');
select test.raises($$select pg_temp.set('{kind,version}', '99')$$, 'P0001', 'a set-up changed since is not written over', 'common.conflict');
select set_config('t.year', api.report_setup_save(null, jsonb_set(pg_temp.kind(current_setting('t.monthly')::uuid), '{kind}',
  '{"name_en": "Made-up yearly", "months": 12, "follows": "appraisal", "due_day": 10, "pdf": true, "pptx": false, "csv": true, "english": true, "arabic": true, "shown": true}')
  || '{"indicators": [], "sections": [{"type": "notes", "shown": true}]}') ->> 'id', true);
select test.raises(format('select api.report_add(%L, %L)', current_setting('t.year'), '2025-01-01'), 'P0001',
  'a kind that follows the appraisal year starts in April', 'report.period_invalid');
select set_config('t.y25', api.report_add(current_setting('t.year')::uuid, '2025-04-01') ->> 'id', true);
select test.eq(api.report(current_setting('t.y25')::uuid) ->> 'to', '2026-03-31', 'and ends in March');
select test.eq(api.report(current_setting('t.y25')::uuid) ->> 'year', '2025', 'and belongs to the year it starts in');
select test.raises(format('select api.report_kind_remove(%L)', current_setting('t.year')), 'P0001', 'a kind with a report is not removed', 'report.kind_used');
select api.report_remove(current_setting('t.y25')::uuid, 1);
select api.report_kind_remove(current_setting('t.year')::uuid);
select test.eq(jsonb_array_length(api.report_setup() -> 'kinds'), 2, 'without one it is');

-- ---------------------------------------------------------------- the numbering
select test.raises($$select pg_temp.set('{numbering,next}', '1')$$, 'P0001', 'a number already given is not given again', 'report.number_used');
select test.raises($$select pg_temp.set('{numbering,format}', '"prefix_number"')$$, 'P0001', 'numbers that start again carry their year', 'report.setup_invalid');
select pg_temp.set('{numbering}', pg_temp.kind(current_setting('t.monthly')::uuid) -> 'numbering' || '{"prefix": "TEST", "digits": 4, "next": 15}');
select test.eq(pg_temp.issue('2026-09-01'), 'TEST-2026-0015', 'prefix, digits and the next number hold');
select test.eq(pg_temp.issue('2026-10-01'), 'TEST-2026-0016', 'and go on from there');
select test.eq(pg_temp.issue('2025-10-01'), 'TEST-2025-0001', 'another year starts from its own first');
select pg_temp.set('{numbering}', pg_temp.kind(current_setting('t.monthly')::uuid) -> 'numbering' || '{"restarts": "never", "format": "prefix_number"}');
select test.eq(pg_temp.issue('2025-11-01'), 'TEST-0017', 'numbers that never start again go on across the years');
