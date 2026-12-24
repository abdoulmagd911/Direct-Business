-- IMP-19 — an import keeps what its file says (V547): an invoice's customer, client number, branch, salesman and lines;
-- each approved expense as its own row with its supplier, adding up to the cost that counts. An older file fills what is
-- empty and overwrites nothing; a newer one writes the lines whole; the same file twice adds nothing; Undo of the import
-- takes the lines back with it. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-older-file-rewrites-the-salesman.sql, an-older-file-rewrites-the-lines.sql,
-- a-line-the-newer-file-dropped-stays.sql, an-expense-keeps-no-supplier-said-later.sql, undo-of-an-import-leaves-its-lines.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns uuid language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid;
  perform api.import_apply(b, rows);
  return b;
end $$;
create function pg_temp.inv(at text, seller text, branch text, items jsonb) returns uuid language sql as $$
  select pg_temp.imp('invoice_export', jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', '9900000001',
    'record_date', '2026-10-05', 'amount', 1000, 'status_text', 'Fully Paid', 'fully_paid', true, 'status_at', at,
    'customer', 'TEST One Co', 'client_id', '990571', 'branch', branch, 'salesman', seller, 'items', items))) $$;
create function pg_temp.exp(lines jsonb) returns uuid language sql as $$
  select pg_temp.imp('transaction_expense_export', jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'expense',
    'transaction_ref', 'TEST-T1', 'record_date', '2026-10-05', 'cost', 0, 'lines', lines))) $$;
create function pg_temp.lines(k text) returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_array(amount_sar::int, coalesce(product, expense_type), supplier) order by line_key, amount_sar)
  from work.import_line where kind = k and deleted_at is null $$;
create function pg_temp.who() returns text language sql security definer as $$
  select concat_ws(' / ', customer_name, client_id_raw, branch, salesman_raw) from work.import_record
  where invoice_ref = '9900000001' and deleted_at is null $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(text, text, text, jsonb), pg_temp.exp(jsonb), pg_temp.lines(text),
  pg_temp.who() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

select set_config('t.b', pg_temp.inv('2026-10-06T10:00:00+03:00', 'Test Seller', null,
  '[{"product": "Direct Flights", "name": "Made up flight", "total": 700}, {"product": "Direct Hotels", "name": "Made up night", "total": 300}]')::text, true);
select test.eq(pg_temp.who(), 'TEST One Co / 990571 / Test Seller', 'who and where are kept');
select test.eq(pg_temp.lines('item'), '[[700, "Direct Flights", null], [300, "Direct Hotels", null]]'::jsonb, 'and each line with its product');
select test.eq((select jsonb_build_array(r ->> 'customer', r ->> 'salesman', jsonb_array_length(r -> 'lines'))
                from jsonb_array_elements(api.import_batch_rows(current_setting('t.b')::uuid)) r),
  '["TEST One Co", "Test Seller", 2]'::jsonb, 'and read back under Previous imports');

select pg_temp.inv('2026-10-04T10:00:00+03:00', 'Test Older', 'TEST Branch', '[{"product": "Direct Visas", "name": "Made up visa", "total": 1000}]');
select test.eq(pg_temp.who(), 'TEST One Co / 990571 / TEST Branch / Test Seller', 'an older file fills what is empty and overwrites nothing');
select test.eq(pg_temp.lines('item'), '[[700, "Direct Flights", null], [300, "Direct Hotels", null]]'::jsonb, 'an older file leaves the lines');
select pg_temp.inv('2026-10-08T10:00:00+03:00', 'Test Newer', null, '[{"product": "Direct Visas", "name": "Made up visa", "total": 1000}]');
select test.eq(pg_temp.who(), 'TEST One Co / 990571 / TEST Branch / Test Newer', 'a newer file writes over them, and a blank wipes nothing');
select test.eq(pg_temp.lines('item'), '[[1000, "Direct Visas", null]]'::jsonb, 'and writes the lines whole');

select pg_temp.exp('[{"amount": 100, "approved_at": "2026-10-06", "expense_type": "Hotel", "supplier": "TEST Supplier"},
  {"amount": 100, "approved_at": "2026-10-06", "expense_type": "Hotel", "supplier": "TEST Supplier"},
  {"amount": 40, "approved_at": "2026-10-06", "expense_type": "Visa"}]');
select set_config('t.b', pg_temp.exp('[{"amount": 40, "approved_at": "2026-10-06", "expense_type": "Visa", "supplier": "TEST Visa Desk"},
  {"amount": 25, "approved_at": "2026-10-07", "expense_type": "Visa", "supplier": "TEST Visa Desk"}]')::text, true);
select test.eq(pg_temp.lines('expense'),
  '[[100, "Hotel", "TEST Supplier"], [25, "Visa", "TEST Visa Desk"], [40, "Visa", "TEST Visa Desk"]]'::jsonb,
  'each expense is its own row, once, with its supplier filled in when a file says it');
select test.as_owner();
select test.eq((select cost_sar from work.import_record where transaction_ref = 'TEST-T1'),
  (select sum(amount_sar) from work.import_line where kind = 'expense' and deleted_at is null), 'and they add up to the cost');
select set_config('t.r', (select request_id::text from audit.change where table_name = 'work.import_batch'
  and row_id = current_setting('t.b')::uuid order by id desc limit 1), true);
select test.as_person(current_setting('t.admin')::uuid);
select api.undo(current_setting('t.r')::uuid);
select test.eq(pg_temp.lines('expense'), '[[100, "Hotel", "TEST Supplier"], [40, "Visa", null]]'::jsonb, 'Undo of the import takes its lines back');
