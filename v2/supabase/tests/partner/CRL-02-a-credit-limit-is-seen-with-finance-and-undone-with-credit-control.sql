-- CRL-02 — a credit limit everywhere but on its record (V589, after the review of 24 Dec): whoever has no Finance finds it
-- nowhere — not in Activity, its count, filter or search, its history, a notice or Recently deleted — and only a person who
-- may set a limit undoes or restores one. Everything is made up.
-- Sabotages: supabase/tests/sabotage/anyone-with-the-client-undoes-its-credit-limit.sql,
--            supabase/tests/sabotage/a-credit-limit-shows-without-finance.sql,
--            supabase/tests/sabotage/the-clients-owner-sees-its-credit-limit-without-finance.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.nofin', test.person('Test Manager No Finance', 'manager')::text, true);
select set_config('t.own', test.person('Test Owner', 'member')::text, true);
select set_config('t.credit', test.person('Test Credit Person', 'member')::text, true);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.nofin')::uuid, 'finance', 'none', 'made up: no Finance'),
       (current_setting('t.own')::uuid, 'finance', 'none', 'made up: no Finance'),
       (current_setting('t.own')::uuid, 'activity', 'view', 'made up: opens Activity');
insert into core.person_capability (person_id, capability_key, granted, reason)
values (current_setting('t.credit')::uuid, 'finance.credit_control', true, 'made up: allowed on credit limits');

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.a', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Zeta', 'sides', jsonb_build_array(
  jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.own'))))) ->> 'id', true);
-- two on one day, so the first is a removed one
select set_config('t.gone', api.credit_limit_set(current_setting('t.a')::uuid, 41237, null, current_setting('t.head')::uuid,
  'made up: zebra terms') ->> 'id', true);
select set_config('t.r', r ->> 'request_id', true), set_config('t.id', r ->> 'id', true)
from api.credit_limit_set(current_setting('t.a')::uuid, 0, null, current_setting('t.head')::uuid,
  'made up: zebra payments') r;

create function pg_temp.seen() returns text language sql as $$
  select pg_catalog.concat_ws(' ',
    (select count(*) from jsonb_array_elements(api.activity(p_limit := 50)) x, jsonb_array_elements(x -> 'changes') c
     where c ->> 'entity' = 'credit_limit'),
    jsonb_array_length(api.activity(p_limit := 50, p_entity := 'credit_limit')),
    jsonb_array_length(api.activity(p_limit := 50, p_q := 'zebra')),
    api.activity_total(p_q := 'zebra'),
    (select count(*) from jsonb_array_elements(api.recently_deleted(100)) d where d ->> 'entity' = 'credit_limit'))
$$;
grant execute on function pg_temp.seen() to public;

-- who reads Finance finds it
select test.eq(pg_temp.seen(), '3 2 2 2 1', 'a head sees both limits in Activity and the replaced one in Recently deleted');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.seen(), '3 2 2 2 1', 'and so does a manager with Finance');

-- who does not, finds nothing
select test.as_person(current_setting('t.nofin')::uuid);
select test.eq(pg_temp.seen(), '0 0 0 0 0', 'a manager without Finance finds no credit limit anywhere');
select test.raises(format('select api.record_history(%L, %L)', 'credit_limit', current_setting('t.id')), '42501',
  'nor its history');
select test.as_person(current_setting('t.own')::uuid);
select test.eq(pg_temp.seen(), '0 0 0 0 0', 'nor does the one who looks after the client, without Finance');
select test.raises(format('select api.record_history(%L, %L)', 'credit_limit', current_setting('t.id')), '42501',
  'nor its history, for the one who looks after the client');
select test.as_owner();
select test.eq((select count(*)::int from notify.notification n where n.entity_table = 'partner.credit_limit'), 0,
  'and nobody is told of a limit they may not see');

-- only who may set one takes one back
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format('select api.undo(%L)', current_setting('t.r')), '42501',
  'a manager who may not set a limit does not undo one', 'undo.not_allowed');
select test.raises(format('select api.restore(%L, %L)', 'credit_limit', current_setting('t.gone')), '42501',
  'and does not restore one');
select test.as_person(current_setting('t.own')::uuid);
select test.raises(format('select api.undo(%L)', current_setting('t.r')), '42501',
  'nor does the one who looks after the client', 'undo.not_allowed');
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.u', api.undo(current_setting('t.r')::uuid) ->> 'request_id', true);
select test.eq((api.partner(current_setting('t.a')::uuid) #>> '{credit_limits,0,amount_sar}')::numeric, 41237::numeric,
  'the head who set it undoes it, and the limit before it is back');
-- an Undo is a write of the limit too
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format('select api.undo(%L)', current_setting('t.u')), '42501',
  'a manager does not undo the head''s Undo either', 'undo.not_allowed');

-- a person allowed on credit limits by their own setting sets one for their client, and undoes their own
select test.as_owner();
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.credit')::uuid, 'clients', 'full', 'made up: Full on Partners');
select test.as_person(current_setting('t.credit')::uuid);
select set_config('t.c', api.credit_limit_set(current_setting('t.a')::uuid, 60000, core.riyadh_today() + 30,
  current_setting('t.head')::uuid, 'made up: from next month') ->> 'request_id', true);
select api.undo(current_setting('t.c')::uuid);
select test.eq(jsonb_array_length(api.partner(current_setting('t.a')::uuid) -> 'credit_limits'), 1,
  'a person allowed on credit limits undoes the one they set');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('CRL-02''s own records and people');
