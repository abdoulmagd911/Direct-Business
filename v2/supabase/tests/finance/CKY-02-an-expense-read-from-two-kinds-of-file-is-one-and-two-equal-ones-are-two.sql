-- CKY-02 — an expense is known again from a CSV and from an Excel file, however its time is written, so it counts once (V833).
-- Two expenses of one sale with one amount, type and approval time both count when their file tells them apart, by the time
-- they were created, their reference or their supplier; when nothing does, one counts and Checks lists the other (V834).
-- Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-expense-read-from-excel-is-a-second-one.sql, the-seconds-make-a-second-expense.sql,
-- the-month-before-the-day-is-a-second-expense.sql, two-equal-expenses-are-one.sql, an-expense-that-comes-back-changed-is-added.sql,
-- expenses-nothing-tells-apart-are-not-listed.sql, a-repeated-line-forgets-the-expense-that-counts.sql,
-- one-expense-stands-for-two-repeated-lines.sql.
-- Two that count, read again from a file that no longer tells them apart, are not listed as one not counted (V853).
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.line(approved text, created text default null, supplier text default null, id text default null) returns jsonb language sql as $$
  select jsonb_build_object('amount', 300, 'expense_type', 'Hotel', 'approved_at', approved, 'created_at', created, 'supplier', supplier, 'id_reference', id) $$;
create function pg_temp.exp(variadic lines jsonb[]) returns text language sql as $$
  select concat_ws(' ', a -> 'expense_lines' ->> 'added', a -> 'expense_lines' ->> 'repeated')
  from (select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'transaction_expense_export', 'made-up.csv') ->> 'id')::uuid,
    jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'expense', 'transaction_ref', current_setting('t.n'), 'record_date', '2026-07-06',
      'cost', 1, 'lines', to_jsonb(lines)))) as a) x $$;
create function pg_temp.sale(n text) returns text language sql as $$
  select set_config('t.n', n, true);
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
    jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', n, 'record_date', '2026-07-05', 'amount', 1000,
      'status_text', 'Fully Paid', 'fully_paid', true, 'status_at', '2026-07-05T10:00:00+03:00'))) ->> 'x' $$;
-- the cost of this sale in the Ledger, and what Checks lists of it
create function pg_temp.sees() returns text language sql as $$
  select concat_ws(' ', (select trunc((r ->> 'cost')::numeric) from jsonb_array_elements(api.finance_unified_ledger('2026-07-01', '2026-07-31') -> 'rows') r
                         where r ->> 'number' = current_setting('t.n')),
    (select string_agg((r ->> 'reason') || ' ' || trunc((r ->> 'amount')::numeric), ', ')
     from jsonb_array_elements(api.finance_held_rows('2026-07-01', '2026-07-31') -> 'rows') r
     where r ->> 'number' = current_setting('t.n') and r ->> 'reason' like 'cost%')) $$;
grant execute on function pg_temp.line(text, text, text, text), pg_temp.exp(jsonb[]), pg_temp.sale(text), pg_temp.sees() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

-- one expense, read again and again: 6 July 2026 10:00:27 is day 46209.416979… of Excel
select pg_temp.sale('9900000001');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00:27', '2026-07-05 08:00:12')), '1 0', 'the CSV file adds the expense');
select test.eq(pg_temp.exp(pg_temp.line('46209.41697916667', '46208.33347222222')), '0 1', 'read from an Excel file it is the same expense');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06T10:00:27+03:00', '2026-07-05T08:00:12')), '0 1', 'and so with a T in its time');
select test.eq(pg_temp.exp(pg_temp.line('06/07/2026 10:00', '05/07/2026 8:00')), '0 1', 'saved again without its seconds, the day first, it is the same');
select test.eq(pg_temp.exp(pg_temp.line('7/6/2026 10:00 AM', '7/5/2026 8:00 AM')), '0 1', 'and with the month first');
select test.eq(pg_temp.sees(), '300', 'it is one cost');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:01', '2026-07-05 08:00'), pg_temp.line('2026-07-06 22:00', '2026-07-05 08:00'),
  pg_temp.line('2026-07-07', '2026-07-05 08:00')), '3 0', 'another minute, evening or day is another expense');

-- the Excel file first, then the CSV, a day with no time
select pg_temp.sale('9900000002');
select pg_temp.exp(pg_temp.line('46209'));
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 00:00:00')), '0 1', 'a day alone is that day at midnight');

-- two equal expenses that their file tells apart
select pg_temp.sale('9900000003');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05 08:00'), pg_temp.line('2026-07-06 10:00', '2026-07-05 08:05')), '2 0',
  'two of one amount, type and approval, created apart, are two');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05 08:05'), pg_temp.line('2026-07-06 10:00', '2026-07-05 08:00')), '0 2', 'read again, in any order, they stay two');
select test.eq(pg_temp.sees(), '600', 'and both are the cost');
select pg_temp.sale('9900000004');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05', 'TEST A', 'R1'), pg_temp.line('2026-07-06 10:00', '2026-07-05', 'TEST A', 'R2'),
  pg_temp.line('2026-07-06 10:00', '2026-07-05', 'TEST B', 'R2')), '3 0', 'their reference or their supplier tells them apart too');
select test.eq(pg_temp.exp(pg_temp.line('46209.4166666667', '46208', 'TEST B', 'R2'), pg_temp.line('46209.4166666667', '46208', 'TEST A', 'R2'),
  pg_temp.line('46209.4166666667', '46208', 'TEST A', 'R1')), '0 3', 'and from an Excel file they are the same three');

-- two that nothing tells apart
select pg_temp.sale('9900000005');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05'), pg_temp.line('2026-07-06 10:00', '2026-07-05')), '1 1', 'two alike in everything: one is added');
select test.eq(pg_temp.sees(), '300 cost_alike 300', 'one counts, and the other is listed in Checks');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05'), pg_temp.line('2026-07-06 10:00', '2026-07-05')), '0 2', 'read again nothing is added');
select test.eq(pg_temp.sees(), '300 cost_alike 300', 'and it is not listed twice');
select pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05'));
select test.eq(pg_temp.sees(), '300', 'a file that carries it once ends the doubt');

-- two that count, read again without what told them apart: they stay two, and none is listed (V853)
select pg_temp.sale('9900000007');
select pg_temp.exp(pg_temp.line('2026-07-06 10:00:05', '2026-07-05 08:00'), pg_temp.line('2026-07-06 10:00:40', '2026-07-05 08:05'));
select test.eq(pg_temp.sees(), '600', 'two that their times tell apart are the cost');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00'), pg_temp.line('2026-07-06 10:00')), '0 2', 'read again without those times nothing is added');
select test.eq(pg_temp.sees(), '600', 'both still count, and Checks lists none of them');
select pg_temp.exp(pg_temp.line('2026-07-06 10:00'), pg_temp.line('2026-07-06 10:00'), pg_temp.line('2026-07-06 10:00'));
select test.eq(pg_temp.sees(), '600 cost_alike 300', 'a third one alike is listed, once');
select pg_temp.sale('9900000008');
select pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05 08:00'), pg_temp.line('2026-07-06 10:00', '2026-07-05 08:05'),
  pg_temp.line('2026-07-06 10:00', '2026-07-05 08:10'));
select pg_temp.exp(pg_temp.line('2026-07-06 10:00', null, 'TEST A'), pg_temp.line('2026-07-06 10:00', null, 'TEST A'),
  pg_temp.line('2026-07-06 10:00', null, 'TEST B'), pg_temp.line('2026-07-06 10:00', null, 'TEST B'));
select test.eq(pg_temp.sees(), '900 cost_alike 300', 'an expense that counts stands for one line only');

-- one that comes back with another created time, while the one counted is not in the file: changed, or a second one
select pg_temp.sale('9900000006');
select pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05 08:00'));
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05 08:05')), '0 1', 'it is not added');
select test.eq(pg_temp.sees(), '300 cost_alike 300', 'and is listed');
select test.eq(pg_temp.exp(pg_temp.line('2026-07-06 10:00', '2026-07-05 08:00'), pg_temp.line('2026-07-06 10:00', '2026-07-05 08:05')), '1 1', 'a file with both settles it');
select test.eq(pg_temp.sees(), '600', 'they are two, and none is listed');
select test.eq((select count(*)::int from jsonb_array_elements(api.finance_reconciliation('2026-07-01', '2026-07-31') -> 'gaps') g where g ->> 'kind' = 'cost_lines'),
  0, 'each cost is still the sum of its expenses');
