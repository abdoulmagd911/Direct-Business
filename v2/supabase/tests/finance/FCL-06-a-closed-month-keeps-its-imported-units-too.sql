-- FCL-06 — a closed month keeps its imported units too (V540; V610 (4), V620). The close keeps what the month counted of
-- both kinds. After it a newer file changes a kept row's amount, brings a new paid row dated in the month, dates another
-- one into the next month, and a rule excludes one: no figure of the closed month moves on any screen, nothing counts
-- twice in the months after, and every one of the four is listed under the month with its riyals. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-closed-month-forgets-its-imported-units.sql,
-- the-close-keeps-only-the-typed-invoices.sql, an-imported-change-after-the-close-is-silent.sql,
-- a-kept-unit-gives-way-to-a-later-invoice-with-its-number.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.m', '2026-10-01', true);
select set_config('t.e', '2026-10-31', true);
create function pg_temp.imp(rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.row(n int, ref text, d text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount,
    'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true, 'provisional', false) $$;
-- the revenue and the units every screen shows for a stretch of days, one text so they are compared together
create function pg_temp.sees(f date, t date) returns text language sql as $$
  select concat_ws(' ', (p ->> 'units')::int, trunc((p ->> 'revenue')::numeric), '| ledger', (l ->> 'units')::int,
                   trunc((l ->> 'revenue')::numeric), '| by service', trunc((s ->> 'revenue')::numeric), '| counted',
                   (select sum((m ->> 'counted_units')::int) from jsonb_array_elements(c -> 'months') m),
                   (select trunc(sum((m ->> 'counted_revenue')::numeric)) from jsonb_array_elements(c -> 'months') m),
                   '| agrees', r ->> 'agrees')
  from api.finance_period(f, t) p, (select api.finance_unified_ledger(f, t) -> 'totals' as l) q,
       api.finance_income_by_service(f, t) s, api.finance_counted_by_month(f, t) c, api.finance_reconciliation(f, t) r $$;
grant execute on function pg_temp.imp(jsonb), pg_temp.row(int, text, text, numeric), pg_temp.sees(date, date) to public;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'TEST Closed Co', 'sides',
  jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.admin'))))) ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select pg_temp.imp(jsonb_build_array(pg_temp.row(1, '9900000001', '2026-10-05', 1000), pg_temp.row(2, '9900000002', '2026-10-09', 50),
  pg_temp.row(3, '9900000003', '2026-10-31', 200)));
select api.finance_row_add('invoice', jsonb_build_object('ref', 'TEST-1', 'kind', 'standalone', 'status', 'Fully Paid',
  'created_on', '2026-10-06', 'total_sar', 300), 'made up');
select test.eq(pg_temp.sees(current_setting('t.m')::date, current_setting('t.e')::date),
  '4 1550 | ledger 4 1550 | by service 1550 | counted 4 1550 | agrees true', 'before the close every screen agrees');

select test.eq((api.finance_month_close(current_setting('t.m')::date, 'made up') ->> 'units')::int, 4,
  'the close keeps the typed unit and the three imported ones');

-- later news: 1 changes its amount, 4 is new to the month, 2 is dated into November, 3 is excluded
select pg_temp.imp(jsonb_build_array(pg_temp.row(1, '9900000001', '2026-10-05', 1500), pg_temp.row(2, '9900000002', '2026-11-09', 50),
  pg_temp.row(3, '9900000004', '2026-10-07', 700)));
select api.finance_row_exclude(current_setting('t.p')::uuid, '9900000003', 'made up: not ours');

select test.eq(pg_temp.sees(current_setting('t.m')::date, current_setting('t.e')::date),
  '4 1550 | ledger 4 1550 | by service 1550 | counted 4 1550 | agrees true', 'the closed month did not move on any screen');
select test.eq(pg_temp.sees('2026-10-05', '2026-10-06'),
  '2 1300 | ledger 2 1300 | by service ' || (select trunc((api.finance_income_by_service('2026-10-05', '2026-10-06') ->> 'revenue')::numeric))
  || ' | counted 2 1300 | agrees true', 'nor for some of its days');
select test.eq((api.finance_period('2026-11-01', '2026-11-30') ->> 'units')::int, 0,
  'a row dated out of a closed month does not count a second time');
select test.eq((select jsonb_object_agg(l ->> 'ref', jsonb_build_array(l ->> 'change', (l ->> 'revenue_change')::numeric::int))
                from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l),
  '{"9900000001": ["revenue_changed", 500], "9900000002": ["moved", 0], "9900000003": ["dropped", -200],
    "9900000004": ["late_paid", 700]}'::jsonb, 'each later change is listed under the month with its riyals');
select test.ok((select bool_and((l ->> 'changed_on') is not null)
                from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l),
  'each with its day');
select test.eq((select jsonb_build_array(m -> 'frozen' -> 'units', (m -> 'frozen' ->> 'revenue')::numeric::int)
                from jsonb_array_elements(api.finance_closed_months()) m), '[4, 1550]'::jsonb, 'the months list says what the close kept');
-- paid is paid: a row that came too late for its month is not owed
select test.eq((api.finance_ageing(null, true) ->> 'outstanding')::numeric, 0::numeric, 'a late-paid row is not owed');

-- an invoice recorded here later with a kept row's number does not take the kept row out of its month
select api.finance_row_add('invoice', jsonb_build_object('ref', '9900000001', 'kind', 'standalone', 'status', 'Fully Paid',
  'client_id', '990571', 'created_on', '2026-11-05', 'total_sar', 1000), 'made up');
select test.eq(pg_temp.sees(current_setting('t.m')::date, current_setting('t.e')::date),
  '4 1550 | ledger 4 1550 | by service 1550 | counted 4 1550 | agrees true', 'the kept row stays');
-- nor once that later invoice is excluded: in an open month an excluded one still answers for its number (this is the case
-- the break needs: since V544 a correction typed after the close does not count, so it takes nothing out by itself)
select api.finance_row_exclude(current_setting('t.p')::uuid, '9900000001', 'made up: recorded twice');
select test.eq(pg_temp.sees(current_setting('t.m')::date, current_setting('t.e')::date),
  '4 1550 | ledger 4 1550 | by service 1550 | counted 4 1550 | agrees true', 'the kept row stays when the later one is excluded');

select test.as_owner();
select test.raises($$update finance.month_close set import_snapshot = '[]'::jsonb$$, 'P0001', 'what was kept never changes',
  'finance.snapshot_never_changes');
-- a month closed before this rule keeps no imported units: they go on being read as they are
insert into finance.month_close (month, closed_by, snapshot, created_by)
values ('2026-09-01', current_setting('t.admin')::uuid, '[]', current_setting('t.admin')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.imp(jsonb_build_array(pg_temp.row(1, '9900000009', '2026-09-05', 80)));
select test.eq((api.finance_period('2026-09-01', '2026-09-30') ->> 'revenue')::numeric, 80::numeric,
  'a month closed before the rule still shows its imported rows');
