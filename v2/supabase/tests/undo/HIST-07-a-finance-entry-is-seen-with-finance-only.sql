-- HIST-07 — an entry of Finance is seen with Finance only, its own author included (V844; as V167 says of a side, V589 of a
-- credit limit and V593 of an invoice's link). A person whose Finance was taken away no longer meets the invoices they
-- typed: not in Activity, its search, a record's history, Recently deleted or a notice. With Finance they still do, at Own
-- and at View; and what a person made on any other page stays theirs to see. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-author-sees-an-entry-without-its-page.sql,
--            many-entries-are-shown-to-their-author-without-the-page.sql, an-invoice-is-its-authors-without-finance.sql,
--            an-owner-never-sees-their-own-record.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.own', test.person('Test Manager With Own', 'manager')::text, true);
select test.as_owner();
insert into core.team (department_id, code, name_en, name_ar) values (test.department(), 'test_entries', 'Test Entries', 'فريق تجريبي');
update core.person set team_id = (select id from core.team where code = 'test_entries') where id = current_setting('t.mgr')::uuid;
select set_config('t.d', (core.riyadh_today() - 5)::text, true);

create function pg_temp.typed(p_ref text) returns text language sql as $$
  select api.finance_row_add('invoice', jsonb_build_object('ref', p_ref, 'kind', 'transaction', 'status', 'Fully Paid',
    'created_on', current_setting('t.d'), 'total_sar', 7331, 'customer_name', 'Made Up Entry Co'), 'made up') ->> 'id' $$;
create function pg_temp.told(p_ref text) returns boolean language sql as $$
  select position(p_ref in api.activity(p_limit => 200)::text) > 0 $$;
grant execute on function pg_temp.typed(text), pg_temp.told(text) to authenticated;

select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.i1', pg_temp.typed('9907800001'), true);
select set_config('t.i2', pg_temp.typed('9907800002'), true);
select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', current_setting('t.i1'), 'expense_type', 'Hotel', 'amount_sar', 6113, 'status', 'Approved'), 'made up');
select api.finance_rows_remove('invoice', array[current_setting('t.i2')::uuid], 'made up: typed twice');
select set_config('t.task', api.task_create('{"title": "Made-up task of a manager", "work_type": "internal"}') ->> 'id', true);
select test.eq(pg_temp.told('9907800001') and position('6113.00' in api.activity(p_limit => 200)::text) > 0, true,
  'with Finance, a person meets the invoice they typed in Activity, and its expense');
select test.eq(position(current_setting('t.i2') in api.recently_deleted()::text) > 0, true, 'and the one they removed in Recently deleted');
select test.eq(jsonb_array_length(api.record_history('invoice', current_setting('t.i1')::uuid)) >= 1, true, 'and its history');
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.i3', pg_temp.typed('9907800003'), true);

-- Finance is taken away from one and lowered to Own for the other
select test.as_owner();
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.mgr')::uuid, 'finance', 'none', 'made up: no Finance'),
       (current_setting('t.mgr')::uuid, 'tasks', 'none', 'made up: no Tasks'),
       (current_setting('t.own')::uuid, 'finance', 'own', 'made up: their own entries');

select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.told('9907800001') or pg_temp.told('9907800002'), false, 'without Finance, Activity leaves out the invoices they typed');
select test.eq(position('6113.00' in api.activity(p_limit => 200)::text), 0, 'and what they typed as its expense');
select test.eq(jsonb_array_length(api.activity(p_q => '9907800001')), 0, 'a search does not find them');
select test.eq(jsonb_array_length(api.activity(p_entity => 'invoice')), 0, 'nor does the filter by record type');
select test.raises(format('select api.record_history(%L, %L)', 'invoice', current_setting('t.i1')), '42501', 'its history is refused', 'access.needs_level');
select test.eq(position(current_setting('t.i2') in api.recently_deleted()::text), 0, 'Recently deleted leaves out the one they removed');
select test.eq(pg_temp.told('Made-up task of a manager'), true, 'a task they made is still told, with Tasks taken away too');

select test.as_person(current_setting('t.own')::uuid);
select test.eq(pg_temp.told('9907800003'), true, 'with Own on Finance, a person meets their own entry');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.told('9907800001') and pg_temp.told('9907800003'), true, 'and a reader of Finance meets everybody''s');

-- a type whose owners need its page never lists more to its author than the page does, and the others are as they were
select test.as_owner();
select test.eq((select count(*) from core.entity e where e.active and e.page_key = 'finance' and e.owners is not null and not e.owners_need_page), 0::bigint,
  'every entry of Finance that has an author is one of them');
select test.eq((select count(*) from core.entity e where e.owners_need_page and e.page_key is distinct from 'finance'), 0::bigint, 'and nothing else is');
select test.same_sight('HIST-07''s own records and people');
