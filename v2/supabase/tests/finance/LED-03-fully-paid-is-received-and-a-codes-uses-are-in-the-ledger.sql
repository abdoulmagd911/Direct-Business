-- LED-03 — an invoice typed here as Fully Paid is received, with or without a typed receipt, as Owed says; Checks names the one
-- whose receipts add up to less; and the Ledger filtered by a discount code lists the sale a use of it was recorded on, as the
-- code's page counts it (V857, V820). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-typed-paid-invoice-waits-for-its-receipt.sql, short-receipts-are-not-said.sql,
-- the-ledger-of-a-code-leaves-out-its-recorded-uses.sql, a-recorded-use-merges-a-sale.sql,
-- the-ledgers-code-discount-forgets-the-copy.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.says(extra jsonb default '{}') returns text language sql as $$
  select concat_ws(' ', (l ->> 'units')::int, (l ->> 'revenue')::numeric::int, (l ->> 'received')::numeric::int, (l ->> 'remaining')::numeric::int)
  from (select case when extra ? 'code' then api.finance_unified_ledger('2026-07-01', '2026-07-31', p_code => extra ->> 'code')
                    else api.finance_unified_ledger('2026-07-01', '2026-07-31') end -> 'totals' as l) x $$;
create function pg_temp.short() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(g ->> 'number', (g ->> 'difference')::numeric::int, g -> 'failing') order by g ->> 'number'), '[]')
  from jsonb_array_elements(api.finance_reconciliation('2026-07-01', '2026-07-31') -> 'gaps') g where g ->> 'kind' = 'receipts_short' $$;
grant execute on function pg_temp.says(jsonb), pg_temp.short() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "TEST Typed Paid Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990591', 'made up', 'postpaid');
select set_config('t.code', api.identifier_add(current_setting('t.p')::uuid, 'discount_code', 'MADEUPUSE', 'made up') ->> 'id', true);
select set_config('t.' || k, api.finance_row_add('invoice', jsonb_build_object('ref', ref, 'kind', 'standalone', 'status', 'Fully Paid',
  'created_on', '2026-07-05', 'total_sar', total, 'client_id', '990591'), 'made up') ->> 'id', true)
from (values ('i1', '9908800001', 300), ('i2', '9908800002', 500)) x(k, ref, total);
select test.eq(pg_temp.says(), '2 800 800 0', 'two typed invoices fully paid, no receipt typed: received whole');
select test.eq((api.finance_ageing(current_setting('t.p')::uuid, true) ->> 'outstanding')::numeric::int, 0, 'and Owed says nothing is outstanding');
select test.eq(pg_temp.short(), '[]'::jsonb, 'with no receipt typed there is nothing to compare');
select api.finance_row_add('receipt', jsonb_build_object('invoice_id', current_setting('t.i2'), 'method', 'Bank', 'amount_sar', 420,
  'paid_on', '2026-07-06', 'ref_at_method', 'MADE-UP-1'), 'made up');
select test.eq(pg_temp.says(), '2 800 800 0', 'a smaller receipt moves no figure');
select test.eq(pg_temp.short(), '[["9908800002", 80, false]]'::jsonb, 'Checks names it with the difference');
select api.finance_row_add('receipt', jsonb_build_object('invoice_id', current_setting('t.i2'), 'method', 'Bank', 'amount_sar', 80,
  'paid_on', '2026-07-07', 'ref_at_method', 'MADE-UP-2'), 'made up');
select test.eq(pg_temp.short(), '[]'::jsonb, 'and lets go of it once they add up');

select test.eq(pg_temp.says('{"code": "MADEUPUSE"}'), '0 0 0 0', 'no sale of the code yet');
select api.code_use_add(current_setting('t.code')::uuid, '9908800001', 20, 'manual', null, 'made up: by phone');
select test.eq(pg_temp.says('{"code": "MADEUPUSE"}'), '1 300 300 0', 'the Ledger of the code lists the sale its use was recorded on');
select test.eq(pg_temp.says(), '2 800 800 0', 'and the whole month stays what it was');

-- a use on an unpaid invoice typed here whose paid copy came with a file: the Ledger lists the copy, with the discount
select api.import_apply((api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
  '[{"row_no": 2, "kind": "invoice", "invoice_ref": "9908800003", "record_date": "2026-07-10", "amount": 600, "wallet_topup": 0,
     "status_text": "Fully Paid", "fully_paid": true}]');
select api.finance_row_add('invoice', '{"ref": "9908800003", "kind": "standalone", "status": "Draft", "client_id": "990591",
  "created_on": "2026-07-10", "total_sar": 600}', 'made up');
select api.code_use_add(current_setting('t.code')::uuid, '9908800003', 60, 'manual', null, 'made up: by phone');
select test.eq(pg_temp.says('{"code": "MADEUPUSE"}'), '2 900 900 0', 'the Ledger of the code lists the copy Finance counts');
select test.eq((api.finance_unified_ledger('2026-07-01', '2026-07-31', p_code => 'MADEUPUSE') ->> 'code_discount')::numeric::int, 80,
  'the discount of a use on the typed copy is in the Ledger');

-- the merge list brings another organisation the sales that carry the code, never one a use was only recorded on
select set_config('t.r', api.partner_create('{"trade_name_en": "TEST Merged Code Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.finance_merge_rule_save(null, jsonb_build_object('kind', 'discount_code', 'value', 'MADEUPUSE', 'partner_id', current_setting('t.r'),
  'reason', 'made up: their code'), null, 'made up');
select test.eq((api.finance_unified_ledger('2026-07-01', '2026-07-31', current_setting('t.r')::uuid) -> 'totals' ->> 'units')::int, 0,
  'a use recorded by hand merges nothing into another organisation');
