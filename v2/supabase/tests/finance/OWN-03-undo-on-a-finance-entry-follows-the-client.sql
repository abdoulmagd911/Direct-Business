-- OWN-03 — Undo on a Finance entry follows the rule of its edit (V545, Landing 63). A person with Own on Finance undoes
-- their own change while the client is theirs; once it is a colleague's, Undo is refused as the edit is. Full on Finance
-- undoes both. Every value is made up.
-- Sabotages: supabase/tests/sabotage/undo-forgets-whose-client-it-is.sql.
create function pg_temp.total() returns int language sql security definer as $$
  select total_sar::int from finance.invoice where id = current_setting('t.i')::uuid and deleted_at is null $$;
grant execute on function pg_temp.total() to public;
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.one', test.person('Test One', 'member')::text, true);
select set_config('t.two', test.person('Test Two', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'TEST Whose Co', 'sides', jsonb_build_array(
  jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.one'))))) ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select set_config('t.i', api.finance_row_add('invoice', '{"ref": "TEST-1", "kind": "standalone", "client_id": "990571", "status": "Fully Paid",
  "created_on": "2026-10-05", "total_sar": 500}', 'made up') ->> 'id', true);

-- theirs: an edit, an expense and a removal are each undone by them
select test.as_person(current_setting('t.one')::uuid);
select set_config('t.r', api.finance_row_edit('invoice', current_setting('t.i')::uuid, '{"total_sar": 900}', 1, 'made up') ->> 'request_id', true);
select test.eq(pg_temp.total(), 900, 'the edit is kept');
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'they undo their own edit');
select test.eq(pg_temp.total(), 500, 'and the amount is back');
select set_config('t.r', api.finance_row_add('expense_line', jsonb_build_object('invoice_id', current_setting('t.i'), 'amount_sar', 30,
  'expense_type', 'Hotel', 'status', 'Approved'), 'made up') ->> 'request_id', true);
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'and an expense they added');
select set_config('t.r', api.finance_rows_remove('invoice', array[current_setting('t.i')::uuid], 'made up') ->> 'request_id', true);
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'and a removal');
select test.eq(pg_temp.total(), 500, 'the invoice is back');

-- the client goes to a colleague: neither the edit nor its Undo is theirs any more
select test.as_owner();
select set_config('t.ver', (select version::text from finance.invoice where id = current_setting('t.i')::uuid), true);
select test.as_person(current_setting('t.one')::uuid);
select set_config('t.r', api.finance_row_edit('invoice', current_setting('t.i')::uuid, '{"total_sar": 900}', current_setting('t.ver')::int, 'made up') ->> 'request_id', true);
select set_config('t.x', api.finance_row_add('expense_line', jsonb_build_object('invoice_id', current_setting('t.i'), 'amount_sar', 30,
  'expense_type', 'Hotel', 'status', 'Approved'), 'made up') ->> 'request_id', true);
select test.as_owner();
update partner.side_owner set person_id = current_setting('t.two')::uuid where partner_id = current_setting('t.p')::uuid and side = 'client';
select test.as_person(current_setting('t.one')::uuid);
select test.raises(format('select api.finance_row_edit(%L, %L, %L::jsonb, null, %L)', 'invoice', current_setting('t.i'), '{"total_sar": 1}', 'made up'),
  '42501', 'a colleague''s client is not edited', 'finance.own_clients_only');
select test.raises(format('select api.undo(%L)', current_setting('t.r')), '42501', 'nor is the edit undone', 'undo.not_allowed');
select test.raises(format('select api.undo(%L)', current_setting('t.x')), '42501', 'nor the expense', 'undo.not_allowed');
select test.eq(pg_temp.total(), 900, 'nothing moved');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'an Admin still undoes it');
