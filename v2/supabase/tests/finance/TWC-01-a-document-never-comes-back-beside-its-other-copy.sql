-- TWC-01 — a document that counts under one organisation is not brought back under another (V544, V542). Undo of an
-- exclusion, Undo of the import that cancelled a copy, taking the rule off the list and changing it are refused while the
-- other copy counts; each works once it does not. Every value is made up.
-- Sabotages: supabase/tests/sabotage/undo-brings-a-second-copy-back.sql, the-list-brings-a-second-copy-back.sql,
-- a-changed-rule-brings-a-second-copy-back.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting(p)::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.inv(ref text, d text, amount numeric, status text default 'Fully Paid', at text default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount,
    'wallet_topup', 0, 'status_text', status, 'fully_paid', status = 'Fully Paid', 'provisional', false, 'status_at', at)
    || case when status <> 'Fully Paid' then '{"only_stored": true, "reason": "made up"}'::jsonb else '{}' end) $$;
create function pg_temp.typed(ref text, client text, d text, amount numeric) returns uuid language sql as $$
  select (api.finance_row_add('invoice', jsonb_strip_nulls(jsonb_build_object('ref', ref, 'kind', 'standalone', 'status', 'Fully Paid',
    'client_id', client, 'created_on', d, 'total_sar', amount)), 'made up') ->> 'id')::uuid $$;
create function pg_temp.year() returns text language sql as $$
  select concat_ws(' ', trunc((api.finance_period('2026-01-01', '2026-12-31') ->> 'revenue')::numeric),
    trunc((api.finance_unified_ledger('2026-01-01', '2026-12-31') -> 'totals' ->> 'revenue')::numeric),
    api.finance_reconciliation('2026-01-01', '2026-12-31') ->> 'agrees') $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(text, text, numeric, text, text),
  pg_temp.typed(text, text, text, numeric), pg_temp.year() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select api.identifier_add(current_setting('t.b')::uuid, 'payments_client_id', '990572', 'made up', 'postpaid');
select pg_temp.imp('t.a', pg_temp.inv('9900000001', '2026-10-05', 1000));
select set_config('t.ex', api.finance_row_exclude(current_setting('t.a')::uuid, '9900000001', 'made up') ->> 'request_id', true);
select pg_temp.imp('t.b', pg_temp.inv('9900000001', '2026-10-05', 1000));
select test.eq(pg_temp.year(), '1000 1000 true', 'put right: once');
select set_config('t.rule', x ->> 'id', true) from jsonb_array_elements(api.finance_exclusion_rules()) x where x ->> 'value' = '9900000001';
select test.ok(current_setting('t.rule', true) <> '', 'the exclusion is on the list');
select test.raises(format('select api.undo(%L)', current_setting('t.ex')), 'P0001', 'Undo of the exclusion is refused', 'finance.row_counts_elsewhere');
select test.raises(format('select api.finance_exclusion_rule_remove(%L, %L)', current_setting('t.rule'), 'made up'),
  'P0001', 'taking it off the list is refused', 'finance.row_counts_elsewhere');
select test.raises(format('select api.finance_exclusion_rule_save(%L, %L::jsonb, 1, %L)', current_setting('t.rule'),
  '{"value": "9900000099"}', 'made up'), 'P0001', 'changing it to another number is refused', 'finance.row_counts_elsewhere');
select test.eq(pg_temp.year(), '1000 1000 true', 'nothing moved');
select api.finance_row_exclude(current_setting('t.b')::uuid, '9900000001', 'made up');
select api.undo(current_setting('t.ex')::uuid);
select test.eq(pg_temp.year(), '1000 1000 true', 'once the other copy is out, Undo works');

-- cancelled by a file here, paid there, then that file is undone
select pg_temp.imp('t.a', pg_temp.inv('9900000002', '2026-10-05', 40));
select pg_temp.imp('t.a', pg_temp.inv('9900000002', '2026-10-05', 40, 'Cancelled', '2026-10-06T10:00:00+03:00'));
select test.as_owner();
select set_config('t.file', (select c.request_id::text from audit.change c join work.import_record r on r.id = c.row_id
  where r.invoice_ref = '9900000002' and c.table_name = 'work.import_record' order by c.id desc limit 1), true);
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.imp('t.b', pg_temp.inv('9900000002', '2026-10-05', 40));
select test.raises(format('select api.undo(%L)', current_setting('t.file')), 'P0001', 'Undo of the cancelling file is refused', 'finance.row_counts_elsewhere');
select test.eq(pg_temp.year(), '1040 1040 true', 'and it counts once');
