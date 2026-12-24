-- ACH-18 — an achievement names the invoices it stands on, and Finance reads them (Landing 92, tracker rows 79 and 70;
-- V593, V594). A recorded and an imported invoice are both linked, each once. What they earned is read by Finance's own
-- counting: unpaid and excluded earn nothing, a number held twice counts once, an unknown cost is Provisional, a closed
-- month reads as it was closed. It stands beside a KPI and never in its actual. Without Finance nothing of it is seen
-- anywhere, the change log and the owner's own achievement included. A link changes no Finance figure. Every value is
-- made up.
-- Sabotages: supabase/tests/sabotage/{an-owner-without-finance-sees-the-invoice-link,
-- a-kpis-linked-revenue-counts-an-invoice-twice,a-linked-unpaid-invoice-earns,the-linked-revenue-shows-without-finance,
-- a-linked-invoice-of-a-closed-month-reads-the-later-news}.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.own', test.person('Test Member', 'member')::text, true);
select set_config('t.nofin', test.person('Test No Finance', 'member')::text, true);
select set_config('t.look', test.person('Test Viewer', 'viewer')::text, true);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.nofin')::uuid, 'finance', 'none', 'made up: no Finance'),
       (current_setting('t.look')::uuid, 'finance', 'view', 'made up: reads Finance'),
       (current_setting('t.nofin')::uuid, 'activity', 'view', 'made up: reads the log'),
       (current_setting('t.own')::uuid, 'activity', 'view', 'made up: reads the log');
create function pg_temp.row(n int, ref text, d text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount,
    'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true, 'provisional', false) $$;
grant execute on function pg_temp.row(int, text, text, numeric) to public;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.plan', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select api.plan_set_status(current_setting('t.plan')::uuid, 'active', (api.plan(current_setting('t.plan')::uuid) ->> 'version')::int);
select api.target_save(null, current_setting('t.plan')::uuid, jsonb_build_object('category', (select x ->> 'id'
  from jsonb_array_elements(api.achievement_categories(current_setting('t.plan')::uuid)) x where x ->> 'code' = 'PROBLEM'),
  'month', '2026-11-01', 'target_count', 4));
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'TEST Linked Co', 'sides',
  jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.admin'))))) ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990771', 'made up', 'postpaid');
select api.import_apply((api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
  jsonb_build_array(pg_temp.row(1, '9900000701', '2026-10-05', 1000), pg_temp.row(2, '9900000702', '2026-11-06', 200)));
select api.finance_row_add('invoice', jsonb_build_object('ref', 'TEST-71', 'kind', 'standalone', 'status', 'Fully Paid',
  'client_id', '990771', 'created_on', '2026-11-04', 'total_sar', 300), 'made up');
select api.finance_row_add('invoice', jsonb_build_object('ref', 'TEST-72', 'kind', 'standalone', 'status', 'Pending',
  'client_id', '990771', 'created_on', '2026-11-05', 'total_sar', 5000), 'made up');

-- an achievement each: the member's two and one of the person without Finance
select test.as_person(current_setting('t.nofin')::uuid);
select set_config('t.c', api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix, theirs", "happened_on": "2026-11-12"}') ->> 'id', true);
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.a', api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix one", "happened_on": "2026-11-10"}') ->> 'id', true);
select set_config('t.b', api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix two", "happened_on": "2026-11-11"}') ->> 'id', true);

create function pg_temp.find(ref text) returns jsonb language sql as $$ select api.finance_search(ref) -> 0 $$;
create function pg_temp.link(a text, ref text) returns jsonb language sql as $$
  select api.achievement_invoice_add(current_setting('t.' || a)::uuid, f ->> 'source', (f ->> 'invoice_id')::uuid) from pg_temp.find(ref) f $$;
create function pg_temp.inv(a text) returns text language sql as $$
  select string_agg(concat_ws(' ', x ->> 'ref', x ->> 'pay_state', coalesce((x ->> 'revenue')::numeric::int::text, 'none'),
                              case when (x ->> 'provisional')::boolean then 'provisional' end), ' | ' order by x ->> 'ref')
  from jsonb_array_elements(api.achievement_invoices(current_setting('t.' || a)::uuid)) x $$;
create function pg_temp.beside() returns text language sql as $$
  select string_agg(concat_ws(' ', x ->> 'invoices', (x ->> 'revenue')::numeric::int, case when (x ->> 'provisional')::boolean then 'provisional' end), ' | ')
  from jsonb_array_elements(api.kpi_linked_revenue()) x $$;
create function pg_temp.money() returns text language sql as $$
  select concat_ws(' | ', api.finance_period('2026-10-01', '2026-11-30'), api.finance_unified_ledger('2026-10-01', '2026-11-30') -> 'totals') $$;
grant execute on function pg_temp.find(text), pg_temp.link(text, text), pg_temp.inv(text), pg_temp.beside(), pg_temp.money() to public;

select set_config('t.money', pg_temp.money(), true);
select set_config('t.pace', api.kpi_pace()::text, true);
select test.eq(pg_temp.inv('a'), null, 'an achievement starts with no invoice');
select set_config('t.link', pg_temp.link('a', 'TEST-71') ->> 'id', true);
select pg_temp.link('a', '9900000701');
select pg_temp.link('a', 'TEST-72');
select pg_temp.link('b', 'TEST-71');
select pg_temp.link('b', '9900000702');
select test.eq(pg_temp.inv('a'), '9900000701 paid 1000 provisional | TEST-71 paid 300 provisional | TEST-72 pending none',
  'its invoices, with what each earned: an unpaid one nothing, an unknown cost Provisional');
select test.raises($$select pg_temp.link('a', 'TEST-71')$$, '23505', 'an invoice is linked to an achievement once', 'achievement.invoice_taken');
select test.raises(format($$select api.achievement_invoice_add(%L, 'manual', gen_random_uuid())$$, current_setting('t.a')), 'P0002', 'and has to be there');
select test.eq(pg_temp.beside(), '4 1500 provisional', 'beside the KPI: its four invoices, the one two achievements name counted once');
select test.eq(api.kpi_pace()::text, current_setting('t.pace'), 'the KPI''s own actual, target and pace did not move');
select test.eq(pg_temp.money(), current_setting('t.money'), 'and no Finance figure did');

-- Finance's list names them by number, and an invoice names its achievements
select test.eq((select string_agg(x ->> 'title' || ': ' || (x ->> 'invoices'), ' | ' order by x ->> 'title' collate "C")
                from jsonb_array_elements(api.finance_achievements('2026-11-01', '2026-11-30') -> 'rows') x),
  'Made-up fix one: ["9900000701", "TEST-71", "TEST-72"] | Made-up fix two: ["9900000702", "TEST-71"] | Made-up fix, theirs: []',
  'Finance''s list of achievements carries the numbers');
select test.eq((select string_agg(x ->> 'title', ' | ' order by x ->> 'title' collate "C")
                from jsonb_array_elements(api.finance_invoice_achievements((pg_temp.find('TEST-71') ->> 'invoice_id')::uuid)) x),
  'Made-up fix one | Made-up fix two', 'an invoice lists the achievements it stands under');

-- one that does not count takes its invoices from the KPI's line, and only there
select set_config('t.req', api.achievement_update(current_setting('t.b')::uuid, '{"counts_for_kpi": false, "kpi_reason": "made up"}',
  (api.achievement(current_setting('t.b')::uuid) ->> 'version')::int) ->> 'request_id', true);
select test.eq(pg_temp.beside(), '3 1300 provisional', 'an achievement that does not count brings no invoice');
select api.undo(current_setting('t.req')::uuid);

-- who sees it: a reader of Finance reads and changes nothing; without Finance there is nothing to see, even on one's own
select test.as_person(current_setting('t.look')::uuid);
select test.eq(pg_temp.beside(), '4 1500 provisional', 'View on Finance reads it');
select test.raises($$select pg_temp.link('a', '9900000702')$$, '42501', 'but links nothing: the achievement is not theirs');
select test.raises(format($$select api.achievement_invoice_remove(%L)$$, current_setting('t.link')), '42501', 'nor removes');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.theirs', pg_temp.link('c', 'TEST-71') ->> 'id', true);
select test.as_person(current_setting('t.nofin')::uuid);
select test.raises(format($$select api.achievement_invoices(%L)$$, current_setting('t.c')), '42501', 'no Finance, no invoices, on their own achievement too');
select test.raises(format($$select api.achievement_invoice_add(%L, 'manual', gen_random_uuid())$$, current_setting('t.c')), '42501', 'none linked');
select test.raises(format($$select api.achievement_invoice_remove(%L)$$, current_setting('t.theirs')), '42501', 'none removed');
select test.raises(format($$select api.finance_invoice_achievements(%L)$$, current_setting('t.c')), '42501', 'none read from the invoice');
select test.eq(api.kpi_linked_revenue(), '[]'::jsonb, 'nothing beside the KPIs');
select test.ok(api.achievement(current_setting('t.c')::uuid)::text not like '%invoice%', 'their achievement does not hint at one');
select test.ok(api.record_history('achievement', current_setting('t.c')::uuid)::text not like '%invoice%', 'nor does its history');
select test.as_owner();
select test.eq(authz.can_see_as(current_setting('t.nofin')::uuid, 'perf.achievement_invoice', current_setting('t.theirs')::uuid), false,
  'nor the log: the change is not theirs to see');
select test.eq(authz.can_see_as(current_setting('t.own')::uuid, 'perf.achievement_invoice', current_setting('t.link')::uuid), true,
  'someone with Finance sees it there');

-- removed, and back with one Undo
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.req', api.achievement_invoice_remove(current_setting('t.link')::uuid) ->> 'request_id', true);
select test.eq(pg_temp.inv('a'), '9900000701 paid 1000 provisional | TEST-72 pending none', 'a link is taken off');
select api.undo(current_setting('t.req')::uuid);
select test.eq(pg_temp.inv('a'), '9900000701 paid 1000 provisional | TEST-71 paid 300 provisional | TEST-72 pending none', 'and one Undo brings it back');

-- a rule that excludes an invoice, and one recorded here with an imported number
select test.as_person(current_setting('t.admin')::uuid);
select api.finance_row_add('invoice', jsonb_build_object('ref', '9900000702', 'kind', 'standalone', 'status', 'Fully Paid',
  'client_id', '990771', 'created_on', '2026-11-06', 'total_sar', 250), 'made up');
select test.eq(pg_temp.inv('b'), '9900000702 paid 250 provisional | TEST-71 paid 300 provisional', 'the invoice recorded here stands for the imported one');
select pg_temp.link('b', '9900000702');
select test.eq(pg_temp.inv('b'), '9900000702 paid 250 provisional | TEST-71 paid 300 provisional', 'linked by both doors it is one');
select test.eq(pg_temp.beside(), '4 1550 provisional', 'and counts once beside the KPI');

-- a closed month: linking there is allowed, moves none of it, and a later change is not read
select api.finance_month_close('2026-10-01', 'made up');
select set_config('t.money', pg_temp.money(), true);
select api.import_apply((api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up-2.csv') ->> 'id')::uuid,
  jsonb_build_array(pg_temp.row(1, '9900000701', '2026-10-05', 1800)));
select api.finance_row_add('invoice', jsonb_build_object('ref', '9900000701', 'kind', 'standalone', 'status', 'Fully Paid',
  'client_id', '990771', 'created_on', '2026-11-20', 'total_sar', 1800), 'made up');
select pg_temp.link('b', '9900000701');
select test.eq(pg_temp.inv('a'), '9900000701 paid 1000 provisional | TEST-71 paid 300 provisional | TEST-72 pending none',
  'an invoice of a closed month earns what the month was closed with');
select test.eq(pg_temp.beside(), '4 1550 provisional', 'and still once');
select test.eq(pg_temp.money(), current_setting('t.money'), 'the closed month and the open one read as before the link');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('ACH-18''s own records and people');
