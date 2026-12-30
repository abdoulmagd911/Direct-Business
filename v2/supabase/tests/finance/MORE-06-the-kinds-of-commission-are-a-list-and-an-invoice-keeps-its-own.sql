-- MORE-06 — Landing 84 (V747): the kinds of commission are a list. It starts with the five the screens held; an admin
-- adds, renames, orders and hides one. An invoice keeps the kind it was given: a kind in use is counted and cannot be
-- removed, hiding it moves no invoice, the Ledger row still says its name, and only that invoice may be saved with it.
-- Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-kind-in-use-is-removed.sql, a-hidden-kind-is-taken-by-a-new-invoice.sql,
-- a-hidden-kind-is-refused-on-its-own-invoice.sql, a-commission-moves-with-its-kind.sql, the-ledger-says-the-kinds-key.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Finance Head', 'head')::text, true);
create function pg_temp.kind(p text) returns jsonb language sql as
$$ select x from jsonb_array_elements(api.list('commission_kind', true)) x where x ->> 'key' = p $$;
create function pg_temp.named(p text) returns text language sql as
$$ select concat_ws('|', r ->> 'commission_type', r ->> 'commission_name_en') from jsonb_array_elements(
     api.finance_unified_ledger('2026-01-01'::date, '2026-12-31'::date) -> 'rows') r where r ->> 'number' = p $$;
create function pg_temp.invoice(p text) returns text language sql as
$$ select api.finance_row_add('invoice', jsonb_build_object('ref', p, 'kind', 'standalone', 'status', 'Fully Paid',
     'created_on', '2026-09-01', 'total_sar', 5000, 'customer_name', 'Made Up Airline Co'), 'made up: typed') ->> 'id' $$;
grant execute on function pg_temp.kind(text), pg_temp.named(text), pg_temp.invoice(text) to public;

select test.as_person(current_setting('t.head')::uuid);
select test.eq((select string_agg(x ->> 'key', ',' order by (x ->> 'sort')::int) from jsonb_array_elements(api.list('commission_kind')) x),
  'airlines,provider,cashback,study_abroad,other', 'the five it starts with');
select test.raises($$select api.list_save('commission_kind', null, '{"key": "x", "name_en": "x", "name_ar": "x"}')$$, '42501',
  'only an admin keeps the list');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.added', api.list_save('commission_kind', null, '{"key": "made_up_kind", "name_en": "Made up kind", "name_ar": "نوع متخيل", "sort": 60}')
  ->> 'request_id', true);
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.a', pg_temp.invoice('KIND-A'), true);
select set_config('t.b', pg_temp.invoice('KIND-B'), true);
select api.finance_commission_set(current_setting('t.a')::uuid, 'made_up_kind', 'made up: statement', 'made up');
select test.eq(pg_temp.named('KIND-A'), 'made_up_kind|Made up kind', 'an invoice takes the new kind, and the row says its name');

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.k', pg_temp.kind('made_up_kind') ->> 'id', true);
select test.eq((api.list_usage('commission_kind', current_setting('t.k')::uuid) ->> 'total')::int, 1, 'its use is counted');
select test.raises(format('select api.list_remove(%L, %L)', 'commission_kind', current_setting('t.k')), 'P0001',
  'a kind in use is never removed', 'list.in_use');
select test.raises(format('select api.undo(%L)', current_setting('t.added')), 'P0001', 'not by the Undo of its adding either', 'list.in_use');
select test.eq((api.list_retire('commission_kind', current_setting('t.k')::uuid, (pg_temp.kind('other') ->> 'id')::uuid, 'made up')
  - 'request_id'), '{"moved": 0, "moved_removed": 0, "kept_in_history": 1, "kept_in_lists": 0}'::jsonb, 'hidden, it moves no invoice');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.named('KIND-A'), 'made_up_kind|Made up kind', 'the invoice still says what it was');
select test.raises(format('select api.finance_commission_set(%L, %L, %L, %L)', current_setting('t.b'), 'made_up_kind', 'made up', 'made up'),
  'P0001', 'a new invoice does not take a hidden kind', 'finance.commission_needs_type');
select test.runs(format('select api.finance_commission_set(%L, %L, %L, %L)', current_setting('t.a'), 'made_up_kind', 'made up: a better proof', 'made up'),
  'the invoice that has it may still be saved with a better proof');
select test.as_person(current_setting('t.admin')::uuid);
select api.list_save('commission_kind', current_setting('t.k')::uuid, '{"name_en": "Made up, renamed"}', (pg_temp.kind('made_up_kind') ->> 'version')::int);
select test.eq(pg_temp.named('KIND-A'), 'made_up_kind|Made up, renamed', 'renamed, it is renamed everywhere');
select test.as_owner();
select test.raises(format($$update finance.invoice set commission_type = 'no_such_kind' where id = %L$$, current_setting('t.a')), '23503',
  'the table itself refuses a kind that is not on the list');
