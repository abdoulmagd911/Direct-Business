-- HLD-06 — two amounts of the imported files that stand in no figure are listed, with why: what a paid invoice adds to the
-- sales the transaction list gives it, whichever file is read last (V835), and an imported expense whose sale is recorded
-- here with another cost (V836). And one number is said once by the self-check (V810). Every value is made up.
-- Sabotages: supabase/tests/sabotage/what-an-invoice-adds-is-not-said.sql, the-total-of-an-invoice-is-lost-with-its-row.sql,
-- a-cancelled-sale-hides-what-its-invoice-adds.sql, an-expense-of-a-sale-recorded-here-is-not-said.sql,
-- an-expense-recorded-here-too-is-listed.sql, a-number-is-said-twice.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns text language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) ->> 'x' $$;
create function pg_temp.inv(ref text, amount int, status text default 'Fully Paid', extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('row_no', right(ref, 2)::int + 1, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-07-05', 'amount', amount,
    'status_text', status, 'fully_paid', status = 'Fully Paid', 'status_at', case status when 'Fully Paid' then '2026-07-05T10:00:00+03:00' else '2026-07-09T10:00:00+03:00' end)
    || case status when 'Cancelled' then '{"only_stored": true, "reason": "made up"}'::jsonb else '{}' end || extra $$;
create function pg_temp.lst(ref text, bill text, amount int) returns jsonb language sql as $$
  select jsonb_build_object('row_no', right(ref, 2)::int + 1, 'kind', 'transaction', 'transaction_ref', ref, 'invoice_ref', bill, 'record_date', '2026-07-05', 'amount', amount) $$;
create function pg_temp.typed(ref text, kind text, cost int) returns void language plpgsql as $$
declare v uuid := (api.finance_row_add('invoice', jsonb_build_object('ref', ref, 'kind', kind, 'status', 'Fully Paid', 'client_id', '990571',
  'created_on', '2026-07-05', 'total_sar', 1000), 'made up') ->> 'id')::uuid;
begin
  if cost > 0 then
    perform api.finance_row_add('expense_line', jsonb_build_object('invoice_id', v, 'expense_type', 'Hotel', 'status', 'Approved', 'amount_sar', cost), 'made up');
  end if;
end $$;
create function pg_temp.sees() returns text language sql as $$
  select concat_ws(' ', trunc((api.finance_period('2026-07-01', '2026-07-31') ->> 'revenue')::numeric), trunc((api.finance_period('2026-07-01', '2026-07-31') ->> 'cost')::numeric),
    (select string_agg((r ->> 'reason') || ' ' || (r ->> 'number') || ' ' || trunc((r ->> 'amount')::numeric), ', ' order by r ->> 'number')
     from jsonb_array_elements(api.finance_held_rows('2026-07-01', '2026-07-31') -> 'rows') r)) $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(text, int, text, jsonb), pg_temp.lst(text, text, int), pg_temp.typed(text, text, int), pg_temp.sees() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');

-- an invoice of 1,000 for sales of 500 and 300, the list last
savepoint one;
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000001', 500), pg_temp.inv('9900000002', 300), pg_temp.inv('9900000009', 1000)));
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.lst('9900000001', '9900000009', 500), pg_temp.lst('9900000002', '9900000009', 300)));
select test.eq(pg_temp.sees(), '800 0 billing_over 9900000009 200', 'the sales count, and the 200 the invoice adds is listed');
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.lst('9900000003', '9900000009', 200)));
select test.eq(pg_temp.sees(), '1000 0', 'once the list brings the missing sale, nothing is left to say');
rollback to one;
-- the invoice file last
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.lst('9900000001', '9900000009', 500), pg_temp.lst('9900000002', '9900000009', 300)));
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000001', 500), pg_temp.inv('9900000002', 300), pg_temp.inv('9900000009', 1000)));
select test.eq(pg_temp.sees(), '800 0 billing_over 9900000009 200', 'in the other order it is the same');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000002', 300, 'Cancelled')));
select test.eq(pg_temp.sees(), '500 0 billing_over 9900000009 500', 'a sale cancelled since is in no figure, so its part is said too');
rollback to one;
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000001', 500), pg_temp.inv('9900000009', 800)));
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.lst('9900000001', '9900000009', 500), pg_temp.lst('9900000002', '9900000009', 300)));
select test.eq(pg_temp.sees(), '800 0', 'an invoice of exactly its sales is not listed');
rollback to one;

-- the sale recorded here and imported: the one recorded here counts, with its own cost
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000001', 1000)));
select pg_temp.imp('transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000001", "record_date": "2026-07-06", "cost": 300}]');
select pg_temp.typed('9900000001', 'standalone', 0);
select test.eq(pg_temp.sees(), '1000 0 cost_typed_here 9900000001 300', 'the imported expense is in no figure, and is listed');
rollback to one;
select pg_temp.imp('transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000001", "record_date": "2026-07-06", "cost": 300}]');
select pg_temp.typed('9900000001', 'transaction', 100);
select test.eq(pg_temp.sees(), '1000 100 cost_typed_here 9900000001 300', 'and so when only the expense was imported: its sale is not missing');
rollback to one;
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000001', 1000)));
select pg_temp.imp('transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000001", "record_date": "2026-07-06", "cost": 300}]');
select pg_temp.typed('9900000001', 'standalone', 300);
select test.eq(pg_temp.sees(), '1000 300', 'the same cost recorded here is not listed');
rollback to one;

-- a month closed while the invoice still counted, then the list: its number counts twice, and is not said to be doubtful too
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000001', 1000), pg_temp.inv('9900000009', 1000, 'Fully Paid', '{"tax_no": "DPIN-T-990009"}')));
select api.finance_month_close('2026-07-01', 'made up');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000009', 1000, 'Fully Paid', '{"billing": true, "status_at": "2026-08-05T10:00:00+03:00"}')));
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.lst('9900000001', '9900000009', 1000)));
select test.eq((select string_agg((g ->> 'kind') || ' ' || trunc((g ->> 'difference')::numeric), ', ') from jsonb_array_elements(api.finance_reconciliation('2026-07-01', '2026-07-31') -> 'gaps') g
                where g ->> 'number' = '9900000009'), 'counted_twice 1000', 'one number is said once');
