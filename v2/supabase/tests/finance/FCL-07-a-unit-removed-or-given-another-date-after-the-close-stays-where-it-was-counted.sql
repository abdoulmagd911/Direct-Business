-- FCL-07 — a unit removed, given another date or given a late cost after the close stays where it was counted, as it
-- was counted (V540; V610 (4), V620). The figures asked for by days still find it, it does not count again in its new
-- month, the Ledger shows the cost the month was closed with, and each change is listed. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-removed-unit-leaves-its-closed-month.sql,
-- a-unit-given-another-date-counts-twice.sql, the-ledger-reads-a-closed-months-cost-live.sql.
select set_config('t.head', test.person('Test Finance Head', 'head')::text, true);
create temp table u (k text, id uuid);
grant all on u to public;
create function pg_temp.sees(f date, t date) returns text language sql as $$
  select concat_ws(' ', (p ->> 'units')::int, trunc((p ->> 'revenue')::numeric), trunc((p ->> 'cost')::numeric),
                   trunc((p ->> 'profit')::numeric), '| ledger', (l ->> 'units')::int,
                   trunc((l ->> 'revenue')::numeric), trunc(coalesce((l ->> 'cost')::numeric, 0)),
                   trunc(coalesce((l ->> 'profit')::numeric, 0)),
                   '| by service', trunc((s ->> 'revenue')::numeric), '| agrees', r ->> 'agrees')
  from api.finance_period(f, t) p, (select api.finance_unified_ledger(f, t) -> 'totals' as l) q,
       api.finance_income_by_service(f, t) s, api.finance_reconciliation(f, t) r $$;
grant execute on function pg_temp.sees(date, date) to public;

select test.as_person(current_setting('t.head')::uuid);
insert into u
select k, (api.finance_row_add('invoice', jsonb_build_object('ref', k, 'kind', 'standalone', 'status', 'Fully Paid',
  'created_on', '2026-10-06', 'total_sar', amount), 'made up') ->> 'id')::uuid
from (values ('TEST-1', 1000), ('TEST-2', 2000), ('TEST-3', 4000)) v(k, amount);
select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', id, 'amount_sar', 100, 'expense_type', 'Hotel',
  'status', 'Approved'), 'made up') from u;
select test.eq(pg_temp.sees('2026-10-01', '2026-10-31'),
  '3 7000 300 6700 | ledger 3 7000 300 6700 | by service 7000 | agrees true', 'before the close');
select api.finance_month_close('2026-10-01', 'made up');

-- a late cost on one, one removed, one given a day in November
select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', id, 'amount_sar', 60, 'expense_type', 'Hotel',
  'status', 'Approved'), 'made up') from u where k = 'TEST-1';
select api.finance_rows_remove('invoice', array[id], 'made up') from u where k = 'TEST-2';
select api.finance_row_edit('invoice', id, '{"created_on": "2026-11-03"}', 1, 'made up') from u where k = 'TEST-3';

select test.eq(pg_temp.sees('2026-10-01', '2026-10-31'),
  '3 7000 300 6700 | ledger 3 7000 300 6700 | by service 7000 | agrees true', 'the closed month did not move');
select test.eq(pg_temp.sees('2026-10-01', '2026-11-30'),
  '3 7000 300 6700 | ledger 3 7000 300 6700 | by service 7000 | agrees true', 'nothing counts twice over the two months');
select test.eq((select jsonb_object_agg(l ->> 'ref', jsonb_build_array(l ->> 'change', (l ->> 'revenue_change')::numeric::int,
                                                                      (l ->> 'cost_change')::numeric::int))
                from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l),
  '{"TEST-1": ["cost_changed", 0, 60], "TEST-2": ["dropped", -2000, -100], "TEST-3": ["moved", 0, 0]}'::jsonb,
  'each change is listed under the month');
-- closing the next month does not take the unit a second time
select test.eq((api.finance_month_close('2026-11-01', 'made up') ->> 'units')::int, 0, 'November closes without it');
