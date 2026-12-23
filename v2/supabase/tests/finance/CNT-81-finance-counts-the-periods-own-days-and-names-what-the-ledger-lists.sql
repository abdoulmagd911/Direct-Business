-- CNT-81 — V721: Not yet invoiced and what needs attention are of the period's own days, like every figure beside them (a
-- custom period of one day carried the whole month's); and "Is it counted?" says Excluded for the rows the ledger lists as
-- excluded — an imported row that is excluded and not paid is Not fully paid. Every value is made up.
-- Sabotages: supabase/tests/sabotage/not-yet-invoiced-counts-the-whole-month.sql,
--            needs-attention-counts-the-whole-month.sql, an-unpaid-import-is-counted-as-excluded.sql,
--            the-ledgers-own-table-calls-an-unpaid-import-excluded.sql.
select set_config('t.head', test.person('Test Finance Head', 'head')::text, true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.m', (pg_catalog.date_trunc('month', core.riyadh_today()) - interval '1 month')::date::text, true);
select set_config('t.d', (current_setting('t.m')::date + 9)::text, true);
select set_config('t.e', (current_setting('t.m')::date + 19)::text, true);
select test.as_person(current_setting('t.head')::uuid);
select api.finance_import('invoices', jsonb_build_array(
  jsonb_build_object('ref', 'TX-8101', 'status', 'Draft', 'created_on', current_setting('t.d'), 'total_sar', 100),
  jsonb_build_object('ref', 'TX-8102', 'status', 'Draft', 'created_on', current_setting('t.e'), 'total_sar', 150),
  jsonb_build_object('ref', 'TX-8103', 'status', 'Pending', 'created_on', current_setting('t.e'), 'total_sar', 90),
  jsonb_build_object('ref', 'TX-8104', 'status', 'Fully Paid', 'created_on', current_setting('t.d'), 'paid_on', current_setting('t.d'), 'total_sar', 200),
  jsonb_build_object('ref', 'TX-8105', 'status', 'Fully Paid', 'created_on', current_setting('t.e'), 'paid_on', current_setting('t.e'), 'total_sar', 300)),
  now() - interval '1 day');
create function pg_temp.no_partner(a date, b date) returns int language sql as $$
  select coalesce(sum((h ->> 'count')::int), 0)::int from pg_catalog.jsonb_array_elements(api.finance_health(a, b)) h
  where h ->> 'key' = 'no_organisation' $$;
select test.eq(api.finance_not_invoiced(current_setting('t.d')::date, current_setting('t.d')::date),
  '{"ready": {"units": 1, "amount_sar": 100}, "pending": {"units": 0, "amount_sar": 0}}'::jsonb,
  'one day: only that day''s invoice is not yet invoiced');
select test.eq((api.finance_not_invoiced(current_setting('t.d')::date, current_setting('t.e')::date) -> 'ready' ->> 'units')::int, 2,
  'both days: both drafts');
select test.eq(pg_temp.no_partner(current_setting('t.d')::date, current_setting('t.d')::date), 1,
  'one day: only that day''s counted row has no partner');
select test.eq(pg_temp.no_partner(current_setting('t.d')::date, current_setting('t.e')::date), 2, 'both days: both');
select test.eq((select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(
    api.finance_held_rows(current_setting('t.d')::date, current_setting('t.e')::date) -> 'rows') r
    where r ->> 'reason' = 'no_organisation' and (r ->> 'counted')::boolean), 2,
  'the same two are the counted rows of the list under Checks');

-- two imported rows of one excluded client ID: one paid, one not
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Excluded Org',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990281', 'made up', 'postpaid');
select test.act(current_setting('t.head')::uuid);
insert into work.import_batch (id, partner_id, signature, file_name, created_by)
values (gen_random_uuid(), current_setting('t.p')::uuid, 'invoice_export', 'made-up-cnt.csv', current_setting('t.head')::uuid);
insert into work.import_record (partner_id, batch_id, kind, transaction_ref, invoice_ref, record_date, amount_sar, revenue_sar, cost_sar, profit_sar, fully_paid, created_by)
select current_setting('t.p')::uuid, (select b.id from work.import_batch b where b.partner_id = current_setting('t.p')::uuid),
       'transaction', v.tx, v.tx || '-INV', current_setting('t.d')::date, 500, 500, 50, 450, v.paid, current_setting('t.head')::uuid
from (values ('CNT-A1', true), ('CNT-A2', false)) v(tx, paid);
select test.done();
select test.as_person(current_setting('t.admin')::uuid);
select api.finance_exclusion_rule_save(null, '{"kind": "client_id", "value": "990281", "reason": "made up: not ours"}', null, 'made up');
create function pg_temp.month() returns jsonb language sql as $$
  select api.finance_counted_by_month(current_setting('t.d')::date, current_setting('t.d')::date) -> 'months' -> 0 $$;
select test.eq((pg_temp.month() ->> 'excluded_units')::int,
  (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(
     api.finance_unified_ledger(current_setting('t.d')::date, current_setting('t.d')::date) -> 'rows') r where not (r ->> 'counted')::boolean),
  'Excluded is as many rows as the ledger lists as excluded');
select test.eq((pg_temp.month() ->> 'excluded_units')::int, 1, 'the paid one');
select test.eq((pg_temp.month() ->> 'not_paid_units')::int, 2, 'the unpaid one is not fully paid, beside the day''s draft');
-- V727: the same table under the Ledger's filters names the same rows
select test.eq(api.finance_counted_by_month_filtered(current_setting('t.d')::date, current_setting('t.d')::date) -> 'months' -> 0,
  pg_temp.month(), 'with no filter on, the Ledger''s own table is the same table');
select test.eq((select jsonb_build_array(m -> 'excluded_units', m -> 'not_paid_units') from (select
    api.finance_counted_by_month_filtered(current_setting('t.d')::date, current_setting('t.d')::date, current_setting('t.p')::uuid)
      -> 'months' -> 0 as m) x), '[1, 1]'::jsonb, 'of the partner alone: the paid row is Excluded, the unpaid one Not fully paid');
