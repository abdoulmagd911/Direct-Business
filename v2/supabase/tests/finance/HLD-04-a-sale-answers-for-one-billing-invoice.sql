-- HLD-04 — equal fees that come back every month raise no false alarm, a sale answers for one billing invoice only, and an
-- expense keyed to a billing invoice is listed (V549). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-row-with-a-sale-branch-is-a-suspect.sql, a-billed-sale-is-looked-at-again.sql,
-- one-sale-answers-for-two-billing-invoices.sql, a-missing-sale-is-said-of-another-month.sql, a-line-is-used-twice.sql,
-- an-expense-on-a-billing-invoice-is-not-said.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.org(name text) returns void language sql as $$
  select set_config('t.a', api.partner_create(jsonb_build_object('trade_name_en', name,
    'sides', '[{"side": "client", "type": "corporate"}]'::jsonb)) ->> 'id', true) $$;
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
-- one paid row of the invoice export: its lines are names with their riyals; a sale has a branch, a billing invoice a tax number
create function pg_temp.inv(ref text, d text, what text, variadic lines text[]) returns jsonb language sql as $$
  select jsonb_build_object('row_no', right(ref, 4)::int, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'wallet_topup', 0,
    'amount', sum(split_part(l, ':', 2)::numeric), 'status_text', 'Fully Paid', 'fully_paid', true, 'status_at', d || 'T10:00:00+03:00',
    'billing', what = 'bill', 'items', jsonb_agg(jsonb_build_object('product', 'Made up', 'name', split_part(l, ':', 1),
      'total', split_part(l, ':', 2)::numeric)))
    || case what when 'bill' then jsonb_build_object('tax_no', 'DPIN-T-' || ref) when 'sale' then '{"branch": "TEST Branch"}' else '{}' end
  from unnest(lines) l $$;
create function pg_temp.said() returns text language sql as $$
  select concat_ws(' ', api.finance_period('2026-01-01', '2026-12-31') ->> 'units',
    (select string_agg((r ->> 'reason') || ' ' || (r ->> 'number'), ', ' order by r ->> 'number')
     from jsonb_array_elements(api.finance_held_rows('2026-01-01', '2026-12-31') -> 'rows') r
     where r ->> 'reason' ~ '^(billing|cost)' and r ->> 'partner_id' = current_setting('t.a')),
    (select string_agg((g ->> 'kind') || ' ' || (g ->> 'number'), ', ' order by g ->> 'number')
     from jsonb_array_elements(api.finance_reconciliation('2026-01-01', '2026-12-31') -> 'gaps') g
     where g ->> 'partner_id' = current_setting('t.a'))) $$;
grant execute on function pg_temp.org(text), pg_temp.imp(text, jsonb), pg_temp.inv(text, text, text, text[]), pg_temp.said() to public;
select test.as_person(current_setting('t.admin')::uuid);

-- eight months of one fee, each with its own billing invoice, but the sale of March never came
select pg_temp.org('TEST Monthly Co');
select pg_temp.imp('invoice_export', (select jsonb_agg(r) from (
  select pg_temp.inv('99000001' || m || '1', '2026-0' || m || '-03', 'sale', 'Made up fee:100') as r from generate_series(1, 8) m where m <> 3
  union all select pg_temp.inv('99000001' || m || '2', '2026-0' || m || '-28', 'bill', 'Made up fee:100') from generate_series(1, 8) m) x));
select test.eq(pg_temp.said(), '7 billing_alone 9900000132', 'equal monthly fees: only the month whose sale is missing is said');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000131', '2026-03-03', 'sale', 'Made up fee:100')));
select test.eq(pg_temp.said(), '8', 'and nothing is, once it is in');

-- the same with two sales in each billing invoice
select pg_temp.org('TEST Two Fees Co');
select pg_temp.imp('invoice_export', (select jsonb_agg(r) from (
  select pg_temp.inv('99000002' || m || '1', '2026-0' || m || '-03', 'sale', 'Made up fee:100') as r from generate_series(1, 4) m
  union all select pg_temp.inv('99000002' || m || '3', '2026-0' || m || '-05', 'sale', 'Made up extra:50') from generate_series(1, 4) m
  union all select pg_temp.inv('99000002' || m || '2', '2026-0' || m || '-28', 'bill', 'Made up fee:100', 'Made up extra:50')
  from generate_series(1, 4) m) x));
select test.eq(pg_temp.said(), '16', 'two equal fees every month, billed together, raise nothing');

-- a sale is in one billing invoice: 600, 400 and 50 cannot answer for 1,000 and 1,050
select pg_temp.org('TEST Once Co');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000301', '2026-07-05', 'sale', 'Made up a:600'),
  pg_temp.inv('9900000302', '2026-07-05', 'sale', 'Made up b:400'), pg_temp.inv('9900000303', '2026-07-05', 'sale', 'Made up c:50'),
  pg_temp.inv('9900000304', '2026-07-31', 'bill', 'Made up a:600', 'Made up b:400'),
  pg_temp.inv('9900000305', '2026-08-10', 'bill', 'Made up a:600', 'Made up b:400', 'Made up c:50')));
select test.eq(pg_temp.said(), '19 billing_alone 9900000305', 'a sale answers for one billing invoice, and the other is listed');

-- a line is used once: two sales of a line the billing invoice has once are not its sales
select pg_temp.org('TEST Lines Co');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000401', '2026-07-05', 'sale', 'Made up a:50'),
  pg_temp.inv('9900000402', '2026-07-06', 'sale', 'Made up a:50'), pg_temp.inv('9900000403', '2026-07-31', 'bill', 'Made up a:50', 'Made up z:50')));
select test.eq(pg_temp.said(), '21 billing_alone 9900000403', 'a line answers for one sale');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000404', '2026-05-05', 'sale', 'Made up q:30'),
  pg_temp.inv('9900000405', '2026-05-06', 'sale', 'Made up q:30'), pg_temp.inv('9900000406', '2026-05-31', 'bill', 'Made up q:30', 'Made up q:30')));
select test.eq(pg_temp.said(), '23 billing_alone 9900000403', 'a line it has twice answers for two');

-- an invoice with neither mark is still one to look at when it repeats sales nobody billed, and not when they are billed
select pg_temp.org('TEST Unmarked Co');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000501', '2026-07-05', 'sale', 'Made up a:600'),
  pg_temp.inv('9900000502', '2026-07-31', '', 'Made up a:600')));
select test.eq(pg_temp.said(), '25 maybe_twice 9900000502', 'an invoice with neither mark that repeats a sale is one to look at');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000503', '2026-07-30', 'bill', 'Made up a:600')));
select test.eq(pg_temp.said(), '25', 'and no more once a marked billing invoice bills that sale');

-- an expense keyed to a billing invoice: marked by the file, then named by the list only
select pg_temp.org('TEST Expense Co');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv('9900000601', '2026-07-05', 'sale', 'Made up a:600'),
  pg_temp.inv('9900000602', '2026-07-31', 'bill', 'Made up a:600'), pg_temp.inv('9900000603', '2026-07-05', 'sale', 'Made up b:70'),
  pg_temp.inv('9900000604', '2026-07-31', '', 'Made up d:70')));
select pg_temp.imp('transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000602", "record_date": "2026-07-06", "cost": 300},
  {"row_no": 3, "kind": "expense", "transaction_ref": "9900000604", "record_date": "2026-07-06", "cost": 20}]');
select test.eq(pg_temp.said(), '28 cost_billing 9900000602', 'an expense on a marked billing invoice is in no figure, and is listed');
select pg_temp.imp('corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000603", "invoice_ref": "9900000604", "record_date": "2026-07-05", "amount": 70}]');
select test.eq(pg_temp.said(), '27 cost_billing 9900000602, cost_billing 9900000604', 'and so is one on an invoice the list names');
