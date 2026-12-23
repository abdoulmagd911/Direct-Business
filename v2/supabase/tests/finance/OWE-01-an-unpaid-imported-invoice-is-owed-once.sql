-- OWE-01 — Owed shows the unpaid invoices of the file, each amount once (V597): an invoice alone; a billing invoice and never
-- the sales it bills beside it; nothing once it is paid; a sale not billed yet by its own row; never a draft or a cancelled
-- one, nor one that is put out. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-billed-sale-is-owed-beside-its-invoice.sql,
-- a-collected-invoice-leaves-its-sales-owed.sql, an-unpaid-invoice-cancelled-later-is-still-owed.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(p::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, amount numeric, status text, at text) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-07-05', 'amount', amount,
    'wallet_topup', 0, 'status_text', status, 'fully_paid', status = 'Fully Paid', 'status_at', at) $$;
create function pg_temp.txn(n int, ref text, inv text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'transaction', 'transaction_ref', ref, 'invoice_ref', inv, 'record_date', '2026-07-05', 'amount', amount) $$;
create function pg_temp.owed(p text) returns text language sql as $$
  select coalesce(string_agg((r ->> 'number') || ' ' || trunc((r ->> 'outstanding')::numeric), ', ' order by r ->> 'number'), 'nothing')
  from jsonb_array_elements(api.finance_ageing(p::uuid, true) -> 'rows') r $$;
create function pg_temp.org(name text) returns text language sql as $$
  select api.partner_create(jsonb_build_object('trade_name_en', name, 'sides', '[{"side": "client", "type": "corporate"}]'::jsonb)) ->> 'id' $$;
grant execute on function pg_temp.imp(text, text, jsonb), pg_temp.inv(int, text, numeric, text, text), pg_temp.txn(int, text, text, numeric),
  pg_temp.owed(text), pg_temp.org(text) to public;
select test.as_person(current_setting('t.admin')::uuid);

select set_config('t.p', pg_temp.org('TEST Alone Co'), true);
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000001', 100, 'Published - Pending Payment', '2026-07-05T10:00:00+03:00'),
  pg_temp.inv(3, '9900000002', 50, 'Fully Paid', '2026-07-05T10:00:00+03:00'),
  pg_temp.inv(4, '9900000003', 25, 'Published By System - Pending Payment', '2026-07-05T10:00:00+03:00'),
  pg_temp.inv(5, '9900000004', 10, 'Cancelled', '2026-07-05T10:00:00+03:00') || '{"only_stored": true, "reason": "made up"}'));
select test.eq(pg_temp.owed(current_setting('t.p')), '9900000001 100, 9900000003 25', 'the two unpaid invoices are owed');
select test.eq(trunc((api.finance_unified_ledger('2026-07-01', '2026-07-31', current_setting('t.p')::uuid) -> 'totals' ->> 'revenue')::numeric), 50::numeric,
  'and count nothing until they are paid');
select api.finance_row_exclude(current_setting('t.p')::uuid, '9900000003', 'made up');
select test.eq(pg_temp.owed(current_setting('t.p')), '9900000001 100', 'one that is put out is not owed');
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000001', 100, 'Fully Paid', '2026-07-20T10:00:00+03:00')));
select test.eq(pg_temp.owed(current_setting('t.p')), 'nothing', 'nor one that a newer file says is paid');

-- a billing invoice of two sales, its file first and its list first
do $$
declare
  p text;
  k int;
  lst jsonb;
  inv jsonb;
begin
  for k in 1..2 loop
    p := pg_temp.org('TEST Billed ' || k);
    inv := jsonb_build_array(pg_temp.inv(2, '990000010' || k, 60, 'Fully Paid', '2026-07-05T10:00:00+03:00'),
      pg_temp.inv(3, '990000011' || k, 40, 'Published - Pending Payment', '2026-07-05T10:00:00+03:00'),
      pg_temp.inv(4, '990000012' || k, 100, 'Published - Pending Payment', '2026-07-31T10:00:00+03:00'));
    lst := jsonb_build_array(pg_temp.txn(2, '990000010' || k, '990000012' || k, 60), pg_temp.txn(3, '990000011' || k, '990000012' || k, 40));
    if k = 1 then
      perform pg_temp.imp(p, 'invoice_export', inv);
      perform pg_temp.imp(p, 'corporate_transaction_list', lst);
    else
      perform pg_temp.imp(p, 'corporate_transaction_list', lst);
      perform pg_temp.imp(p, 'invoice_export', inv);
    end if;
    perform test.eq((api.finance_ageing(p::uuid, true) ->> 'outstanding')::numeric, 100.00, 'the billing invoice is owed once, order ' || k);
    perform pg_temp.imp(p, 'invoice_export', jsonb_build_array(pg_temp.inv(2, '990000012' || k, 100, 'Fully Paid', '2026-08-10T10:00:00+03:00')));
    perform test.eq(pg_temp.owed(p), 'nothing', 'and once it is collected nothing is owed, order ' || k);
  end loop;
end $$;

-- listed, not billed yet, its own row unpaid
select set_config('t.p', pg_temp.org('TEST Listed Co'), true);
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000201', 30, 'Published - Pending Payment', '2026-07-05T10:00:00+03:00')));
select pg_temp.imp(current_setting('t.p'), 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, '9900000201', null, 30)));
select test.eq(pg_temp.owed(current_setting('t.p')), '9900000201 30', 'a sale not billed yet is owed by its own row, once');

-- listed as still to be issued; then its billing invoice, unpaid; then the list says which invoice bills it
select set_config('t.p', pg_temp.org('TEST Issued later Co'), true);
select pg_temp.imp(current_setting('t.p'), 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, '9900000301', null, 70)));
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000302', 70, 'Published - Pending Payment', '2026-07-31T10:00:00+03:00')));
select pg_temp.imp(current_setting('t.p'), 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, '9900000301', '9900000302', 70)));
select test.eq((api.finance_ageing(current_setting('t.p')::uuid, true) ->> 'outstanding')::numeric, 70.00, 'a sale is owed once with the invoice that bills it');
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000302', 70, 'Cancelled', '2026-08-10T10:00:00+03:00') || '{"only_stored": true, "reason": "made up"}'));
select test.eq(pg_temp.owed(current_setting('t.p')), 'nothing', 'and a cancelled one is owed no more');
