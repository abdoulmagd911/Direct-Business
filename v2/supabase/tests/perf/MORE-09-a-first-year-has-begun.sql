-- MORE-09 — the first year (V744) is a year that has begun, by the appraisal year too (V596): a later one closed Reports
-- and My KPIs for everyone. A clock fixed by the test; every value is made up.
-- Sabotage: supabase/tests/sabotage/a-first-year-still-to-come.sql.
select set_config('v2.test_now', '2026-02-10 10:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.first(p int) returns text language sql as
$$ select format('select api.setting_set(%L, null, %L, core.riyadh_today(), %L)', 'overview.first_year', p, 'made up') $$;
grant execute on function pg_temp.first(int) to public;
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(pg_temp.first(2027), 'P0001', 'a year still to come is refused', 'setting.first_year_future');
select test.raises(pg_temp.first(2026), 'P0001', 'and in February the appraisal year of 2026 is still to come', 'setting.first_year_future');
select test.runs(pg_temp.first(2025), 'the year that has begun is taken');
select test.runs($$select api.reports()$$, 'and Reports still open');
select test.runs($$select api.overview_my_kpis(2025)$$, 'and so do My KPIs');
