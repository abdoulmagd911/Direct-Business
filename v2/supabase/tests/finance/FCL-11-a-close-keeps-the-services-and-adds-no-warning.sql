-- FCL-11 — closing a month keeps the services of what it counted and adds no warning of its own (V855), and a unit moved to
-- another organisation after the close is a late change (V856). A sale with an expense and no transaction list has no warning,
-- before the close or after it, and a list read later takes the warning off a sale that had one. September is closed with an imported sale of two services and
-- two typed invoices, and an imported one is still unpaid. Then a newer file raises the sale and brings the other one paid, one
-- typed invoice moves to another organisation, and the organisation of the other is merged. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-closed-months-services-follow-a-later-file.sql,
-- the-close-adds-its-own-warnings.sql, a-move-after-the-close-leaves-no-note.sql, a-merge-reads-as-a-move.sql,
-- a-sale-paid-after-the-close-reads-as-unpaid.sql, a-close-says-missing-over-an-expense.sql,
-- a-list-after-the-close-leaves-the-warning.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(p::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, amount numeric, items jsonb, st text default 'Fully Paid') returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-09-05', 'amount', amount,
    'wallet_topup', 0, 'status_text', st, 'fully_paid', st = 'Fully Paid', 'items', items) $$;
create function pg_temp.svc() returns jsonb language sql as $$
  select jsonb_object_agg(coalesce(r ->> 'service_key', r ->> 'part'), (r ->> 'revenue')::numeric::int)
  from jsonb_array_elements(api.finance_income_by_service('2026-09-01', '2026-09-30') -> 'rows') r $$;
create function pg_temp.flags() returns jsonb language sql as $$
  select jsonb_object_agg(r ->> 'number', r -> 'flags')
  from jsonb_array_elements(api.finance_unified_ledger('2026-09-01', '2026-09-30') -> 'rows') r where r ->> 'source' = 'import' $$;
create function pg_temp.late(what text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(l ->> 'ref', (l ->> 'revenue_change')::numeric::int) order by l ->> 'ref'), '[]')
  from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l where l ->> 'change' = what $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, numeric, jsonb, text), pg_temp.svc(), pg_temp.flags(),
  pg_temp.late(text) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST Kept Services Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Moved To Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.c', api.partner_create('{"trade_name_en": "TEST Merged Away Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.' || p)::uuid, 'payments_client_id', n, 'made up', 'postpaid')
from (values ('a', '990581'), ('b', '990582'), ('c', '990583')) x(p, n);

select pg_temp.imp(current_setting('t.a'), jsonb_build_array(
  pg_temp.inv(2, '9900000001', 100, '[{"product": "Direct Flights", "name": "Made up flight", "total": 70}, {"product": "Direct Visa", "name": "Made up visa", "total": 30}]'),
  pg_temp.inv(3, '9900000002', 40, '[{"product": "Direct Visa", "name": "Made up visa", "total": 40}]', 'Published'),
  pg_temp.inv(4, '9900000003', 200, '[{"product": "Direct Visa", "name": "Made up visa", "total": 200}]')));
select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'transaction_expense_export', 'made-up.csv') ->> 'id')::uuid,
  '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000003", "record_date": "2026-09-05", "cost": 40}]');
select set_config('t.i1', api.finance_row_add('invoice', '{"ref": "TEST-1", "kind": "standalone", "status": "Fully Paid",
  "created_on": "2026-09-06", "total_sar": 300, "client_id": "990581"}', 'made up') ->> 'id', true);
select set_config('t.i2', api.finance_row_add('invoice', '{"ref": "TEST-2", "kind": "standalone", "status": "Fully Paid",
  "created_on": "2026-09-07", "total_sar": 500, "client_id": "990583"}', 'made up') ->> 'id', true);
select set_config('t.svc', pg_temp.svc()::text, true);
select set_config('t.flags', pg_temp.flags()::text, true);
select test.eq((current_setting('t.svc')::jsonb ->> 'flights')::int, 70, 'before the close the sale sits under its two services');

select test.eq((select jsonb_object_agg(k, v ? 'missing_transaction') from jsonb_each(pg_temp.flags()) e(k, v)),
  '{"9900000001": true, "9900000003": false}'::jsonb, 'only the sale with neither list nor expense waits for its transaction');
select api.finance_month_close('2026-09-01', 'made up');
select test.eq(pg_temp.svc(), current_setting('t.svc')::jsonb, 'the close moves no service');
select test.eq(pg_temp.flags(), current_setting('t.flags')::jsonb, 'the close adds no warning to an imported row');
select test.eq((select count(*)::int from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes')), 0,
  'and nothing is late yet');

-- the sale is raised by a newer file, and the unpaid one is paid
select pg_temp.imp(current_setting('t.a'), jsonb_build_array(
  pg_temp.inv(2, '9900000001', 130, '[{"product": "Direct Flights", "name": "Made up flight", "total": 100}, {"product": "Direct Visa", "name": "Made up visa", "total": 30}]'),
  pg_temp.inv(3, '9900000002', 40, '[{"product": "Direct Visa", "name": "Made up visa", "total": 40}]')));
select test.eq(pg_temp.svc(), current_setting('t.svc')::jsonb, 'a newer file moves no service of the closed month');
select test.eq((select jsonb_object_agg(r ->> 'number', r -> 'late_paid')
                from jsonb_array_elements(api.finance_unified_ledger('2026-09-01', '2026-09-30') -> 'not_yet_counted') r),
  '{"9900000002": true}'::jsonb, 'the sale paid after the close says so');
-- the transaction list is read at last
select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'corporate_transaction_list', 'made-up.csv') ->> 'id')::uuid,
  '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000001", "invoice_ref": "9900000091", "record_date": "2026-09-05", "amount": 130, "cost": 0, "status_text": "Fully Paid", "fully_paid": true}]');
select test.eq((select bool_or(v ? 'missing_transaction') from jsonb_each(pg_temp.flags()) e(k, v)), false,
  'the list read after the close takes the warning off');

-- one typed invoice moves; the organisation of the other is merged into another one
select api.finance_row_edit('invoice', current_setting('t.i1')::uuid, '{"client_id": "990582"}', (api.finance_invoice_card(current_setting('t.i1')::uuid) ->> 'version')::int, 'made up: it is theirs');
select api.partner_merge(current_setting('t.b')::uuid, current_setting('t.c')::uuid, 'made up: the same organisation');
select test.eq(pg_temp.late('partner_changed'), '[["TEST-1", 0]]'::jsonb, 'the move is listed with no riyals, the merge is not');
select test.eq((select sum((b ->> 'revenue')::numeric)::int from jsonb_array_elements(
                  api.finance_unified_ledger('2026-09-01', '2026-09-30') -> 'by_company') b where b ->> 'partner_id' = current_setting('t.a')), 600,
  'and the month keeps it where it was');
select api.finance_row_edit('invoice', current_setting('t.i1')::uuid, '{"client_id": "990581"}', (api.finance_invoice_card(current_setting('t.i1')::uuid) ->> 'version')::int, 'made up: back');
select test.eq(pg_temp.late('partner_changed'), '[]'::jsonb, 'moved back, nothing is left to say');
reset role;
select test.raises($$update finance.month_close set service_snapshot = '[]' where month = '2026-09-01'$$,
  'P0001', 'what the close kept of the services never changes', 'finance.snapshot_never_changes');
