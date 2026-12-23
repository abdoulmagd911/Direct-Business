-- MORE-05 — Landing 84 (V746): where the bands of "Outstanding and how old" end (30, 60, 90) and from how many days the
-- Payments figures are "not refreshed" (2) are settings. A row moves to the band the admin's steps give it, the answer
-- says the steps so the words match, and no amount moves; steps out of order are refused. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-ageing-ignores-the-steps-set.sql, the-ageing-says-no-steps.sql,
-- the-steps-may-be-out-of-order.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.finance_import('invoices', jsonb_build_array(
  jsonb_build_object('ref', 'STEP-1', 'status', 'Pending', 'created_on', (core.riyadh_today() - 40)::text, 'total_sar', 1000),
  jsonb_build_object('ref', 'STEP-2', 'status', 'Pending', 'created_on', (core.riyadh_today() - 10)::text, 'total_sar', 300)),
  now() - interval '1 day');
create function pg_temp.band(p text) returns text language sql as
$$ select r ->> 'bucket' from jsonb_array_elements(api.finance_ageing(null, true) -> 'rows') r where r ->> 'number' = p $$;
grant execute on function pg_temp.band(text) to public;
select test.eq(api.finance_ageing(null, true) -> 'steps', '{"first": 30, "second": 60, "third": 90}'::jsonb, 'the steps start at 30, 60, 90');
select test.eq(pg_temp.band('STEP-1') || ' ' || pg_temp.band('STEP-2'), 'days_31_60 days_0_30', 'each row in its band');
select set_config('t.owed', api.finance_ageing(null, true) ->> 'outstanding', true);
select test.raises($$select api.setting_set('finance.ageing_days', null, '{"first": 30, "second": 30, "third": 90}',
    core.riyadh_today(), 'made up')$$, 'P0001', 'each band ends after the one before', 'setting.ageing_in_order');
select api.setting_set('finance.ageing_days', null, '{"first": 5, "second": 15, "third": 39}', core.riyadh_today(), 'made up');
select test.eq(pg_temp.band('STEP-1') || ' ' || pg_temp.band('STEP-2'), 'days_over_90 days_31_60', 'the rows follow the steps set');
select test.eq(api.finance_ageing(null, true) -> 'steps' ->> 'third', '39', 'and the answer says them');
select test.eq(api.finance_ageing(null, true) ->> 'outstanding', current_setting('t.owed'), 'no amount moves');
select test.eq(api.app_settings() -> 'finance.payments_stale_days', '2'::jsonb, 'the Payments figures are old after two days');
select api.setting_set('finance.payments_stale_days', null, '5', core.riyadh_today(), 'made up');
select test.eq(api.app_settings() -> 'finance.payments_stale_days', '5'::jsonb, 'or as many as the admin says');
