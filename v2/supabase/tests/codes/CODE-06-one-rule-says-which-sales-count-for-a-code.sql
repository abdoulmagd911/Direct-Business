-- CODE-06 — one rule says which sales count for a discount code (V820, tracker row 49): a sale counts when it carries
-- the code, held on its booking day, or when a use of the code was recorded on it by hand; once for each code. The
-- codes list, the code's page, the companies view, sales by code and the partner's Finance tab all give the same
-- answer, and Finance's own totals do not move. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-carried-code-is-not-counted.sql, a-recorded-use-is-not-counted.sql,
-- a-sale-with-code-and-use-counts-twice.sql, a-code-counts-outside-its-days.sql, a-use-is-lost-to-the-imported-copy.sql.
select set_config('t.head', test.person('Test Codes Head', 'admin')::text, true);
select test.as_person(current_setting('t.head')::uuid);
create function pg_temp.org(name text) returns text language sql as $$
  select api.partner_create(jsonb_build_object('trade_name_en', name, 'sides', '[{"side": "client", "type": "corporate"}]'::jsonb)) ->> 'id' $$;
create function pg_temp.imp(sig text, rows jsonb, promo text default null) returns void language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(p_partner => current_setting('t.x')::uuid, p_signature => sig, p_file_name => 'made-up.csv',
                               p_source_promo => promo) ->> 'id')::uuid;
  perform api.import_apply(b, rows);
end $$;
-- the five reads in one line: list | page | companies | sales by code | the holder's tab — units and revenue of each
create function pg_temp.says(code text) returns text language sql as $$
  select concat_ws(' | ',
    (select concat_ws(' ', x ->> 'units', trunc((x ->> 'total_collected')::numeric), trunc((x ->> 'total_discount')::numeric))
     from jsonb_array_elements(api.codes_list()) x where x ->> 'code' = code),
    (select concat_ws(' ', d ->> 'units', trunc((d ->> 'total_collected')::numeric), trunc((d ->> 'total_discount')::numeric))
     from (select api.codes_detail(current_setting('t.code')::uuid) -> 'totals' as d) q),
    (select concat_ws(' ', trunc((x ->> 'total_collected')::numeric), trunc((x ->> 'total_discount')::numeric))
     from jsonb_array_elements(api.codes_by_company()) x where x ->> 'partner_id' = current_setting('t.y')),
    (select concat_ws(' ', sum((x ->> 'units')::int), trunc(sum((x ->> 'revenue')::numeric)))
     from jsonb_array_elements(api.finance_sales_by_code('2026-07-01', '2026-08-31')) x where x ->> 'code' = code and x ->> 'held_by' = 'partner'),
    (select concat_ws(' ', x ->> 'units', trunc((x ->> 'revenue')::numeric))
     from jsonb_array_elements(api.company_summary(current_setting('t.x')::uuid) -> 'codes') x where x ->> 'code' = code)) $$;
create function pg_temp.finance() returns text language sql as $$
  select concat_ws(' ', t ->> 'units', trunc((t ->> 'revenue')::numeric))
  from (select api.finance_unified_ledger('2026-07-01', '2026-08-31') -> 'totals' as t) q $$;
create function pg_temp.sale(ref text, day text, amount numeric, code text default null, status text default 'Fully Paid') returns void language sql as $$
  select api.finance_import('invoices', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('ref', ref, 'status', status,
    'created_on', day, 'total_sar', amount, 'client_id', '9907701', 'discount_code', code))), now() - interval '1 day') $$;
grant execute on function pg_temp.org(text), pg_temp.imp(text, jsonb, text), pg_temp.says(text), pg_temp.finance(),
  pg_temp.sale(text, text, numeric, text, text) to public;

select set_config('t.x', pg_temp.org('TEST Code Holder'), true);
select set_config('t.y', pg_temp.org('TEST Shown Under'), true);
select api.identifier_add(current_setting('t.x')::uuid, 'payments_client_id', '9907701', 'made up', 'postpaid');
select set_config('t.code', api.identifier_add(current_setting('t.x')::uuid, 'discount_code', 'TESTSUMMER', 'made up', null,
                                               '2026-07-01'::date, '2026-07-31'::date) ->> 'id', true);
select api.codes_attribution_add(current_setting('t.code')::uuid, current_setting('t.y')::uuid, 'made up');

-- A carries the code; nobody recorded a use
select pg_temp.sale('9900077001', '2026-07-05', 1000, 'testsummer');
select test.eq(pg_temp.says('TESTSUMMER'), '1 1000 | 1 1000 | 1000 | 1 1000 | 1 1000', 'A: a sale that carries the code counts on every screen');
select test.eq((api.codes_list() -> 0 -> 'total_discount')::text, 'null', 'a discount nobody recorded is empty, never 0');
-- B carries nothing; a use was recorded by hand
select pg_temp.sale('9900077002', '2026-07-06', 500);
select api.code_use_add(current_setting('t.code')::uuid, '9900077002', 50, 'manual', null, 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '2 1500 50 | 2 1500 50 | 1500 50 | 2 1500 | 2 1500', 'B: a use recorded by hand counts on every screen');
-- C carries it and has a use: once
select pg_temp.sale('9900077003', '2026-07-07', 300, 'TESTSUMMER');
select api.code_use_add(current_setting('t.code')::uuid, '9900077003', 30, 'manual', null, 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '3 1800 80 | 3 1800 80 | 1800 80 | 3 1800 | 3 1800', 'C: carried and recorded is one sale');
-- D carries it, not paid; E carries it on a day nobody held the code
select pg_temp.sale('9900077004', '2026-07-08', 900, 'TESTSUMMER', 'Draft');
select pg_temp.sale('9900077005', '2026-08-02', 700, 'TESTSUMMER');
select test.eq(pg_temp.says('TESTSUMMER'), '3 1800 80 | 3 1800 80 | 1800 80 | 3 1800 | 3 1800', 'D, E: not paid, or outside the code''s days, counts for nobody');
select test.eq((select x ->> 'held_by' from jsonb_array_elements(api.finance_sales_by_code('2026-08-01', '2026-08-31')) x), 'unknown',
  'E is still named in sales by code, as nobody''s');
-- F: a person records the use on E: it is the code's, and no longer nobody's
select api.code_use_add(current_setting('t.code')::uuid, '9900077005', 70, 'manual', null, 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '4 2500 150 | 4 2500 150 | 2500 150 | 4 2500 | 4 2500', 'F: a use recorded by hand counts whatever the day');
select test.eq((select string_agg(x ->> 'held_by', ' ') from jsonb_array_elements(api.finance_sales_by_code('2026-08-01', '2026-08-31')) x),
  'partner', 'and is counted once, for the partner');
-- G: a sale from Payments' file, given its code by the list of uses. Finance counts such a sale only when Settings says
-- whose the code is (without that it is nobody's, in Finance and here)
select pg_temp.imp('invoice_export', '[{"row_no": 2, "kind": "invoice", "invoice_ref": "9900077006", "record_date": "2026-07-09",
  "amount": 400, "wallet_topup": 0, "status_text": "Fully Paid", "fully_paid": true}]');
select pg_temp.imp('promo_code_invoice_export', '[{"row_no": 2, "kind": "promo", "invoice_ref": "9900077006", "promo_before": 440,
  "promo_discount": 40, "promo_after": 400, "status_text": "Fully Paid", "fully_paid": true}]', 'TESTSUMMER');
select test.eq(pg_temp.says('TESTSUMMER'), '4 2500 150 | 4 2500 150 | 2500 150 | 4 2500 | 4 2500', 'G: an imported sale Finance does not count is no code''s');
select api.finance_merge_rule_save(null, jsonb_build_object('kind', 'discount_code', 'value', 'TESTSUMMER', 'partner_id', current_setting('t.x'),
  'reason', 'made up: their code'), null, 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '5 2900 190 | 5 2900 190 | 2900 190 | 5 2900 | 5 2900', 'G: an imported sale that carries the code counts too');
select test.eq(pg_temp.finance(), '5 2900', 'Finance''s own total is the same sales');
-- H: a use recorded on an unpaid invoice typed here follows the paid copy Finance counts
select pg_temp.imp('invoice_export', '[{"row_no": 2, "kind": "invoice", "invoice_ref": "9900077007", "record_date": "2026-07-10",
  "amount": 600, "wallet_topup": 0, "status_text": "Fully Paid", "fully_paid": true}]');
select api.finance_row_add('invoice', jsonb_build_object('ref', '9900077007', 'kind', 'standalone', 'status', 'Draft',
  'client_id', '9907701', 'created_on', '2026-07-10', 'total_sar', 600), 'made up');
select api.code_use_add(current_setting('t.code')::uuid, '9900077007', 60, 'manual', null, 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '6 3500 250 | 6 3500 250 | 3500 250 | 6 3500 | 6 3500', 'H: the use follows the copy Finance counts');

-- the code's page lists each of them once, the ones that only carry the code without a use to remove
select test.eq((select string_agg(concat_ws(' ', right(l ->> 'ref', 1), l ->> 'source', l ->> 'counted', (l ->> 'use_id' is not null)::text), ', '
                                  order by l ->> 'ref')
                from jsonb_array_elements(api.codes_detail(current_setting('t.code')::uuid) -> 'ledger') l),
  '1 invoice true false, 2 manual true true, 3 manual true true, 4 invoice false false, 5 manual true true, 6 invoice true false, 7 manual true true',
  'the page lists each sale once, and the unpaid one that counts for nothing');

-- an admin takes one out of the count and puts it back: every screen follows
select api.finance_row_exclude(current_setting('t.x')::uuid, '9900077006', 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '5 3100 210 | 5 3100 210 | 3100 210 | 5 3100 | 5 3100', 'an excluded sale leaves every screen');
select test.eq((select concat_ws(' ', l ->> 'counted', l ->> 'excluded_row_level') from jsonb_array_elements(api.codes_detail(current_setting('t.code')::uuid) -> 'ledger') l
                where l ->> 'ref' = '9900077006'), 'false true', 'and stays on the code''s page, where it can be included again');
select api.finance_row_include(current_setting('t.x')::uuid, '9900077006', 'made up');
select test.eq(pg_temp.says('TESTSUMMER'), '6 3500 250 | 6 3500 250 | 3500 250 | 6 3500 | 6 3500', 'included again, it is back');
