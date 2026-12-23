-- RPT-04 — "A year before" in a report is the same period of the year before by the calendar (V361): the leap day and the
-- last day of the period are in it, and nothing of the next month is. Issued, it stays so. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-year-before-counts-days.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);
select set_config('t.quarterly', (select id::text from report.kind where months = 3), true);
insert into report.kind (name_en, name_ar, months, follows, due_day)
values ('Made-up yearly', 'سنوي تجريبي', 12, 'department', 5);
insert into report.section (kind_id, type, sort) select id, 'results', 10 from report.kind where name_en = 'Made-up yearly';
select set_config('t.yearly', (select id::text from report.kind where name_en = 'Made-up yearly'), true);

create function pg_temp.before(p_id uuid) returns text language sql as $$
  select concat_ws(' ', s #>> '{data,before,from}', s #>> '{data,before,to}', s #>> '{data,before,revenue}')
  from jsonb_array_elements(api.report(p_id) -> 'sections') s where s ->> 'type' = 'results' $$;
grant execute on function pg_temp.before(uuid) to authenticated;

select test.as_person(current_setting('t.head')::uuid);
select api.finance_import('invoices', (
  select jsonb_agg(jsonb_build_object('ref', 'TX-94' || n, 'status', 'Fully Paid', 'created_on', d, 'paid_on', d, 'total_sar', a,
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'product', 'Direct Hotels', 'name', 'Made-up night', 'total_sar', a))))
  from (values (10, '2024-02-29', 1), (11, '2024-03-31', 10), (12, '2024-12-31', 100),
               (13, '2023-03-01', 1000), (14, '2023-03-31', 10000), (15, '2023-04-01', 100000)) v(n, d, a)), '2025-12-31 09:00:00+03');

create temp table made as
  select v.what, v.wants, api.report_add(current_setting(v.kind)::uuid, v.start::date) ->> 'id' as id
  from (values
    ('February after a leap year holds the 29th', 't.monthly', '2025-02-01', '2024-02-01 2024-02-29 1.00'),
    ('the first quarter after one holds 31 March', 't.quarterly', '2025-01-01', '2024-01-01 2024-03-31 11.00'),
    ('the year after one holds 31 December', 't.yearly', '2025-01-01', '2024-01-01 2024-12-31 111.00'),
    ('February of a leap year takes nothing of March', 't.monthly', '2024-02-01', '2023-02-01 2023-02-28 0'),
    ('its first quarter takes nothing of April', 't.quarterly', '2024-01-01', '2023-01-01 2023-03-31 11000.00')) v(what, kind, start, wants);
select test.eq(pg_temp.before(id::uuid), wants, what) from made;

select api.report_issue(id::uuid, (api.report(id::uuid) ->> 'version')::int) from made where what like 'the first quarter%';
select test.eq(pg_temp.before(id::uuid), wants, 'and issued, it stays so') from made where what like 'the first quarter%';
