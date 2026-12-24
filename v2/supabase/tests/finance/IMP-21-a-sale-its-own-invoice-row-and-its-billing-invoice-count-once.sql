-- IMP-21 — a transaction, its own row of the invoice export and the billing invoice that carries it are one sale, and its
-- expense is its cost (V1, V549). In the three files, read in any order, apart, and twice; before the list says which
-- invoice bills it, the expense is already its cost; a cancelled sale counts nothing whichever file says so first; Undo
-- of the list gives back what was there. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-sale-counts-beside-its-own-invoice-row.sql,
-- an-expense-waits-for-the-transaction-list.sql, the-billing-invoice-decides-if-a-sale-is-paid.sql,
-- a-cancelled-sale-counts-by-its-billing-invoice.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, sig text, rows jsonb) returns uuid language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(p::uuid, sig, 'made-up.csv') ->> 'id')::uuid;
  perform api.import_apply(b, rows);
  return b;
end $$;
create function pg_temp.org(name text) returns text language sql as $$
  select api.partner_create(jsonb_build_object('trade_name_en', name, 'sides', '[{"side": "client", "type": "corporate"}]'::jsonb)) ->> 'id' $$;
create function pg_temp.inv(n int, ref text, tax text, amount numeric, status text, at text) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'tax_no', tax, 'record_date', '2026-07-05',
    'amount', amount, 'wallet_topup', 0, 'status_text', status, 'fully_paid', status = 'Fully Paid', 'status_at', at)
    || case when status in ('Cancelled', 'Void') then '{"only_stored": true, "reason": "made up"}'::jsonb else '{}' end $$;
-- the three files of one sale: 1000, billed whole by one invoice, with an approved expense of 700
create function pg_temp.file(p text, f text, k int) returns uuid language plpgsql as $$
begin
  return case f
    when 'invoices' then pg_temp.imp(p, 'invoice_export', jsonb_build_array(
      pg_temp.inv(2, '99000001' || lpad(k::text, 2, '0'), null, 1000, 'Fully Paid', '2026-07-05T10:00:00+03:00'),
      pg_temp.inv(3, '99000002' || lpad(k::text, 2, '0'), 'DPIN-T-00' || k, 1000, 'Fully Paid', '2026-07-31T10:00:00+03:00')))
    when 'list' then pg_temp.imp(p, 'corporate_transaction_list', jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'transaction',
      'transaction_ref', '99000001' || lpad(k::text, 2, '0'), 'invoice_ref', '99000002' || lpad(k::text, 2, '0'),
      'record_date', '2026-07-05', 'amount', 1000)))
    else pg_temp.imp(p, 'transaction_expense_export', jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'expense',
      'transaction_ref', '99000001' || lpad(k::text, 2, '0'), 'record_date', '2026-07-06', 'cost', 700,
      'lines', jsonb_build_array(jsonb_build_object('amount', 700, 'approved_at', '06/07/2026', 'expense_type', 'Made up')))))
  end;
end $$;
create function pg_temp.sees(p text default null) returns text language sql as $$
  select concat_ws(' ', u.t ->> 'units', trunc((u.t ->> 'revenue')::numeric), coalesce(trunc((u.t ->> 'cost')::numeric)::text, '-'),
                   coalesce(trunc((u.t ->> 'profit')::numeric)::text, '-'))
  from (select api.finance_unified_ledger('2026-07-01', '2026-07-31', p::uuid) -> 'totals' as t) u $$;
grant execute on function pg_temp.imp(text, text, jsonb), pg_temp.org(text), pg_temp.inv(int, text, text, numeric, text, text),
  pg_temp.file(text, text, int), pg_temp.sees(text) to public;
select test.as_person(current_setting('t.admin')::uuid);

-- every order of the three files, then every file again
do $$
declare
  k int := 0;
  o text[];
  p text;
  f text;
begin
  foreach o slice 1 in array array[['invoices', 'list', 'expenses'], ['invoices', 'expenses', 'list'], ['list', 'invoices', 'expenses'],
                                   ['list', 'expenses', 'invoices'], ['expenses', 'invoices', 'list'], ['expenses', 'list', 'invoices']] loop
    k := k + 1;
    p := pg_temp.org('TEST Order ' || k);
    foreach f in array o loop perform pg_temp.file(p, f, k); end loop;
    perform test.eq(pg_temp.sees(p), '1 1000 700 300', 'one sale with its cost, read as ' || array_to_string(o, ', '));
    foreach f in array o loop perform pg_temp.file(p, f, k); end loop;
    perform test.eq(pg_temp.sees(p), '1 1000 700 300', 'and the same when read again, ' || array_to_string(o, ', '));
  end loop;
end $$;
select test.eq((api.finance_period('2026-07-01', '2026-07-31') ->> 'revenue')::numeric, 6000.00, 'the Finance page counts the six sales once each');
select test.eq((api.finance_period('2026-07-01', '2026-07-31') ->> 'cost')::numeric, 4200.00, 'with the cost of each');
select test.eq(api.finance_reconciliation('2026-07-01', '2026-07-31') -> 'agrees', 'true'::jsonb, 'and Finance agrees with itself');

-- not billed yet: the list does not have it, or says it is still to be issued
select set_config('t.p', pg_temp.org('TEST Not billed'), true);
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000301', null, 500, 'Fully Paid', '2026-07-05T10:00:00+03:00')));
select pg_temp.imp(current_setting('t.p'), 'transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000301", "record_date": "2026-07-06", "cost": 350}]');
select test.eq(pg_temp.sees(current_setting('t.p')), '1 500 350 150', 'a sale not billed yet has its cost');
select set_config('t.list', pg_temp.imp(current_setting('t.p'), 'corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000301",
  "invoice_ref": null, "record_date": "2026-07-05", "amount": 500}]')::text, true);
select test.eq(pg_temp.sees(current_setting('t.p')), '1 500 350 150', 'and when the list says it is still to be issued');

-- its billing invoice is not paid yet, though the sale is: it counts, by its own row
select set_config('t.p', pg_temp.org('TEST Billed not collected'), true);
select pg_temp.imp(current_setting('t.p'), 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000401', null, 80, 'Fully Paid', '2026-07-05T10:00:00+03:00'),
  pg_temp.inv(3, '9900000402', 'DPIN-T-0402', 80, 'Published - Pending Payment', '2026-07-31T10:00:00+03:00')));
select pg_temp.imp(current_setting('t.p'), 'corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000401",
  "invoice_ref": "9900000402", "record_date": "2026-07-05", "amount": 80}]');
select test.eq(pg_temp.sees(current_setting('t.p')), '1 80 - -', 'a sale whose billing invoice is not collected yet counts, once');

-- cancelled: nothing counts, though its billing invoice is paid; the cancelled row alone is never stored
do $$
declare
  p text;
  k int;
  inv jsonb;
  lst jsonb;
begin
  for k in 1..2 loop
    p := pg_temp.org('TEST Cancelled ' || k);
    inv := jsonb_build_array(pg_temp.inv(2, '990000050' || k, null, 60, 'Cancelled', '2026-07-20T10:00:00+03:00'),
      pg_temp.inv(3, '990000051' || k, 'DPIN-T-051' || k, 60, 'Fully Paid', '2026-07-31T10:00:00+03:00'));
    lst := jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'transaction', 'transaction_ref', '990000050' || k,
      'invoice_ref', '990000051' || k, 'record_date', '2026-07-05', 'amount', 60));
    if k = 1 then
      perform pg_temp.imp(p, 'invoice_export', inv);
      perform pg_temp.imp(p, 'corporate_transaction_list', lst);
    else
      perform pg_temp.imp(p, 'corporate_transaction_list', lst);
      perform pg_temp.imp(p, 'invoice_export', inv);
    end if;
    perform test.eq(split_part(pg_temp.sees(p), ' ', 1), '0', 'a cancelled sale counts nothing, whichever file came first: ' || k);
  end loop;
end $$;

-- Undo of the list: the two invoices are there again as they came in
select set_config('t.p', pg_temp.org('TEST Undo'), true);
select pg_temp.file(current_setting('t.p'), 'invoices', 9);
select set_config('t.before', pg_temp.sees(current_setting('t.p')), true);
select set_config('t.b', pg_temp.file(current_setting('t.p'), 'list', 9)::text, true);
select test.eq(pg_temp.sees(current_setting('t.p')), '1 1000 - -', 'one sale after the list');
select test.as_owner();
select set_config('t.req', (select r.id::text from audit.request r where r.label_args ->> 'batch' = current_setting('t.b') limit 1), true);
select test.as_person(current_setting('t.admin')::uuid);
select api.undo(current_setting('t.req')::uuid);
select test.eq(pg_temp.sees(current_setting('t.p')), current_setting('t.before'), 'Undo of the list gives back what was there');
select pg_temp.file(current_setting('t.p'), 'list', 9);
select test.eq(pg_temp.sees(current_setting('t.p')), '1 1000 - -', 'and the list read again makes it one sale again');
