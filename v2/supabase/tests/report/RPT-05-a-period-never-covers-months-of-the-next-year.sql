-- RPT-05 — V596: when the month the appraisal year starts in is changed, no two reports that follow that year cover the
-- same months. A period ends with its year at the latest; a draft follows the change, and Undo of the change puts it back;
-- a new report never covers days another of its kind and department covers. Calendar periods are as they were.
-- A clock fixed by the test; every value is made up.
-- Sabotages: supabase/tests/sabotage/a-period-runs-into-the-next-year.sql, a-draft-keeps-the-old-end-of-its-year.sql,
--            two-reports-cover-the-same-months.sql.
select set_config('v2.test_now', '2026-11-18 10:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select test.as_owner();
insert into report.kind (name_en, name_ar, months, follows, due_day, created_by)
values ('Made-up yearly', 'سنوي مختلق', 12, 'appraisal', 5, current_setting('t.admin')::uuid);
select set_config('t.k', (select id::text from report.kind where name_en = 'Made-up yearly'), true);
create function pg_temp.spans() returns text language sql security definer as
$$ select string_agg(period_start || ' ' || period_end || ' ' || due_on, ', ' order by period_start)
   from report.report where deleted_at is null $$;
grant execute on function pg_temp.spans() to public;
create function pg_temp.add(p_kind text, p date) returns text language sql as
$$ select format('select api.report_add(%L, %L)', p_kind, p) $$;
grant execute on function pg_temp.add(text, date) to public;

select test.as_person(current_setting('t.admin')::uuid);
select api.report_add(current_setting('t.k')::uuid, '2026-04-01');
select test.eq(pg_temp.spans(), '2026-04-01 2027-03-31 2027-04-05', 'a whole appraisal year');
-- January from the next year on: 2026 is nine months
select set_config('t.s', api.setting_set('perf.appraisal_year_start', null, '"january"', core.riyadh_today(), 'made up')::text, true);
select test.eq(pg_temp.spans(), '2026-04-01 2026-12-31 2027-01-05', 'the draft ends where its year ends now');
select test.runs(pg_temp.add(current_setting('t.k'), '2027-01-01'), 'the next year has its report');
select test.eq(pg_temp.spans(), '2026-04-01 2026-12-31 2027-01-05, 2027-01-01 2027-12-31 2028-01-05', 'and no month is in both');

-- July instead: 2026 is fifteen months, in two parts; what stands from January is in the way of the second
select api.setting_set('perf.appraisal_year_start', null, '"july"', core.riyadh_today(), 'made up');
select test.raises(pg_temp.add(current_setting('t.k'), '2027-04-01'), 'P0001', 'months another report covers are refused', 'report.period_overlaps');
select test.as_owner();
delete from report.report where period_start = '2027-01-01';
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(pg_temp.add(current_setting('t.k'), '2027-04-01'), 'the second part of the longer year');
select test.runs(pg_temp.add(current_setting('t.k'), '2027-07-01'), 'and the year after it');
select test.eq(pg_temp.spans(), '2026-04-01 2027-03-31 2027-04-05, 2027-04-01 2027-06-30 2027-07-05, 2027-07-01 2028-06-30 2028-07-05',
  'follow each other day by day');
select test.as_owner();
select test.eq((select string_agg(report.period_end('department', m, d)::text, ' ') from (values (1, date '2028-02-01'), (3, date '2026-10-01'),
  (12, date '2026-01-01')) x (m, d)), '2028-02-29 2026-12-31 2026-12-31', 'calendar periods are as they were');
