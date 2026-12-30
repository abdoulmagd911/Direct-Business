-- CODE-05 — one live discount code per organisation per service (V471, V781): two live codes of one organisation never
-- share a service on the same day, whatever writes them — a new code, new terms, a last day, an Undo, a merge; a code
-- with no services covers them all; channels are named and do not split a service; the terms are read day by day; the
-- setting switches the rule off; an import holds a row whose code shares a service with another. Every value is made up.
-- Sabotage: supabase/tests/sabotage/two-codes-share-a-service.sql, a-code-without-services-covers-nothing.sql,
-- the-terms-of-a-code-forget-their-days.sql, a-merge-drops-a-codes-terms.sql, an-overlapping-code-is-imported-in-silence.sql,
-- two-older-codes-cannot-be-put-right.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.manager', test.person('Test Manager', 'manager')::text, true);
insert into core.person_capability (person_id, capability_key, granted, reason)
values (current_setting('t.manager')::uuid, 'clients.identify', false, 'made up: no identifiers');
select set_config('t.s1', (select id::text from finance.service where deleted_at is null and active order by sort, key limit 1), true);
select set_config('t.s2', (select id::text from finance.service where deleted_at is null and active order by sort, key limit 1 offset 1), true);
select set_config('t.web', (select id::text from partner.code_channel where key = 'website'), true);
select set_config('t.app', (select id::text from partner.code_channel where key = 'app'), true);
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "Made Up Theta", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "Made Up Iota", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

create function pg_temp.code(p_partner text, p_value text, p_services text[], p_from date default null, p_to date default null,
                             p_channels text[] default null) returns jsonb
language sql as $$ select api.identifier_add(p_partner::uuid, 'discount_code', p_value, 'made up', null, p_from, p_to, null,
  p_services::uuid[], p_channels::uuid[], case when p_services is not null then 5 end,
  case when p_services is not null then current_setting('t.head')::uuid end) $$;
create function pg_temp.terms(p_code text, p_services text[], p_from date) returns jsonb
language sql as $$ select api.code_terms_add(p_code::uuid, null, 5, current_setting('t.head')::uuid, '2027-01-01', p_from,
  p_services::uuid[]) $$;

select test.eq((select array_agg(x ->> 'key' order by (x ->> 'sort')::int) from jsonb_array_elements(api.list('code_channel')) x),
  array['website', 'app', 'corporate_system'], 'the channels are a list: website, app, corporate system');

-- two services, two codes
select set_config('t.r1', pg_temp.code(current_setting('t.a'), 'ALPHA1', array[current_setting('t.s1')], null, null,
  array[current_setting('t.web')])::text, true);
select set_config('t.c1', current_setting('t.r1')::jsonb ->> 'id', true);
select set_config('t.r2', pg_temp.code(current_setting('t.a'), 'ALPHA2', array[current_setting('t.s2')])::text, true);
select set_config('t.c2', current_setting('t.r2')::jsonb ->> 'id', true);
select test.ok(current_setting('t.c2') <> '', 'an organisation holds two live codes for two services');
select test.raises(format('select pg_temp.code(%L, %L, array[%L])', current_setting('t.a'), 'ALPHA3', current_setting('t.s1')),
  'P0001', 'a second code for one of these services is refused', 'identifier.one_code_per_service');
select test.raises(format('select pg_temp.code(%L, %L, array[%L], null, null, array[%L])', current_setting('t.a'), 'ALPHA3',
  current_setting('t.s1'), current_setting('t.app')), 'P0001', 'another channel does not make it another service',
  'identifier.one_code_per_service');
select test.raises(format('select pg_temp.code(%L, %L, null)', current_setting('t.a'), 'ALPHA3'),
  'P0001', 'a code with no services covers them all, so it is refused too', 'identifier.one_code_per_service');
select test.raises(format('select pg_temp.terms(%L, array[%L], %L)', current_setting('t.c2'), current_setting('t.s1'), '2027-03-01'),
  'P0001', 'new terms cannot take the other code''s service', 'identifier.one_code_per_service');
select test.raises(format('select pg_temp.terms(%L, %L, %L)', current_setting('t.c2'), '{}', '2027-03-01'),
  'P0001', 'nor every service', 'identifier.one_code_per_service');
select test.ok(pg_temp.code(current_setting('t.b'), 'BETA1', array[current_setting('t.s1')]) ->> 'id' is not null,
  'another organisation''s code is nothing to it');

-- day by day: the first gives its service up from March, and the second may take it from then, not before
select test.raises(format('select pg_temp.terms(%L, array[%L], %L)', current_setting('t.c1'), current_setting('t.s2'), '2027-03-01'),
  'P0001', 'a change of service is checked against the other code', 'identifier.one_code_per_service');
select test.raises(format('select api.code_end(%L, %L, %L)', current_setting('t.c1'), '2027-02-28', ''), 'P0001',
  'a last day needs its reason', null);
select set_config('t.end', api.code_end(current_setting('t.c1')::uuid, '2027-02-28', 'made up: replaced') ->> 'request_id', true);
select test.raises(format('select pg_temp.terms(%L, array[%L, %L], %L)', current_setting('t.c2'), current_setting('t.s1'),
  current_setting('t.s2'), '2027-02-15'), 'P0001', 'the service is still taken before that day', 'identifier.one_code_per_service');
select set_config('t.wide', pg_temp.terms(current_setting('t.c2'), array[current_setting('t.s1'), current_setting('t.s2')],
  '2027-03-01') ->> 'request_id', true);
select test.ok(current_setting('t.wide') <> '', 'from the day after, the other code may cover it: terms count from their own day');
select test.raises(format('select api.code_end(%L, %L, %L)', current_setting('t.c1'), '2027-03-01', 'made up'), 'P0001',
  'a later last day that meets it again is refused', 'identifier.one_code_per_service');

-- an Undo meets the same rule when it is saved, and a code with its terms goes back as one (each request of the app is
-- a transaction of its own, where the rule waits for the end; here it is told to wait)
set constraints all deferred;
select test.raises(format('do $d$ begin perform api.undo(%L); set constraints all immediate; end $d$', current_setting('t.end')),
  'P0001', 'an Undo that brings two codes onto one service is refused', 'identifier.one_code_per_service');
set constraints all deferred;
select api.undo(current_setting('t.wide')::uuid);
select api.undo((current_setting('t.r2')::jsonb ->> 'request_id')::uuid);
set constraints all immediate;
select test.ok(not exists (select 1 from jsonb_array_elements(api.partner(current_setting('t.a')::uuid) -> 'identifiers') i
  where i ->> 'value' = 'ALPHA2'), 'an Undo takes a code and its terms back together');

-- the code's page reads the terms
select test.eq((select jsonb_build_object('services', t -> 'services' -> 0 ->> 'id', 'channel', t -> 'channels' -> 0 ->> 'name_en',
                                          'fee', (t ->> 'fee_percent')::numeric::int, 'by', t ->> 'approved_by')
                from jsonb_array_elements(api.codes_detail(current_setting('t.c1')::uuid) -> 'terms') t),
  jsonb_build_object('services', current_setting('t.s1'), 'channel', 'Website', 'fee', 5, 'by', current_setting('t.head')),
  'the code''s page says its services, channels, discount and who approved it');
select test.raises(format('select api.identifier_add(%L, %L, %L, %L, null, null, null, null, array[%L]::uuid[])', current_setting('t.b'),
  'discount_code', 'BETA2', 'made up', current_setting('t.s2')), 'P0001', 'a scope needs its discount and approver', 'common.invalid');
select test.raises(format('select pg_temp.terms(%L, array[%L], %L)', current_setting('t.c1'), gen_random_uuid(), '2027-01-01'),
  'P0001', 'a service that is not on the list is refused', 'common.invalid');
select test.as_person(current_setting('t.manager')::uuid);
select test.raises(format('select api.code_end(%L, %L, %L)', current_setting('t.c1'), '2027-01-31', 'made up'), '42501',
  'a last day needs clients.identify', 'access.needs_capability');

-- a service or a channel a code names is in use
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.list_usage('code_channel', current_setting('t.web')::uuid) ->> 'total')::int, 1, 'a channel a code names is in use');
select test.raises(format('select api.list_remove(%L, %L)', 'code_channel', current_setting('t.web')), 'P0001',
  'and is not removed', 'list.in_use');

-- a merge moves a code with its terms, and is refused when the two codes would share a service
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.c', api.partner_create('{"trade_name_en": "Made Up Kappa", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.d', api.partner_create('{"trade_name_en": "Made Up Lambda", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select pg_temp.code(current_setting('t.c'), 'KAPPA', array[current_setting('t.s1')]);
select pg_temp.code(current_setting('t.d'), 'LAMBDA', array[current_setting('t.s2')]);
select test.raises(format('select api.partner_merge(%L, %L, %L)', current_setting('t.c'), current_setting('t.b'), 'made up'), 'P0001',
  'a merge that leaves two codes on one service is refused', 'identifier.one_code_per_service');
select test.ok(api.partner_merge(current_setting('t.c')::uuid, current_setting('t.d')::uuid, 'made up') ->> 'request_id' is not null,
  'a merge keeps two codes of two services');
select test.eq((select t -> 'services' -> 0 ->> 'id'
                from jsonb_array_elements(api.partner(current_setting('t.c')::uuid) -> 'identifiers') i,
                     jsonb_array_elements(api.codes_detail((i ->> 'id')::uuid) -> 'terms') t
                where i ->> 'value' = 'LAMBDA'), current_setting('t.s2'), 'the moved code keeps its terms');

-- the setting off: two codes may share a service; on again, an import says so and holds the row
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('partner.one_code_per_service', null, 'false', core.riyadh_today(), 'made up: off');
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.c5', pg_temp.code(current_setting('t.b'), 'BETA5', array[current_setting('t.s1')], '2027-05-01') ->> 'id', true);
select test.ok(current_setting('t.c5') <> '', 'with the setting off a second code is taken');
select test.eq(api.import_code_check('BETA5') ->> 'state', 'found', 'and an import finds nothing to say');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('partner.one_code_per_service', null, 'true', core.riyadh_today(), 'made up: on again');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(api.import_code_check('BETA5') ->> 'state', 'overlap', 'switched on again, the preview says another code covers the service');
select test.as_owner();
select test.act(current_setting('t.head')::uuid);
insert into work.import_batch (id, partner_id, signature, file_name, created_by)
values (gen_random_uuid(), current_setting('t.b')::uuid, 'invoice_export', 'made-up-code-05.csv', current_setting('t.head')::uuid);
insert into work.import_record (partner_id, batch_id, kind, transaction_ref, record_date, amount_sar, source_promo, created_by)
select current_setting('t.b')::uuid, (select id from work.import_batch where file_name = 'made-up-code-05.csv'), 'transaction', v.tx, v.d, 100,
       'BETA5', current_setting('t.head')::uuid
from (values ('C05-IN', '2027-05-02'::date), ('C05-BEFORE', '2027-04-30'::date)) v(tx, d);
select test.done();
select test.eq((select code_state from work.import_record where transaction_ref = 'C05-IN'), 'overlap',
  'a row on a day two codes cover the service is held');
select test.eq((select code_state from work.import_record where transaction_ref = 'C05-BEFORE'), 'found', 'a row on another day is not');

-- two codes that already share a service are put right by new terms or a last day, though days behind them still overlap;
-- a change that gives a service or a day to both anew is refused as ever
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.right', pg_temp.terms(current_setting('t.c5'), array[current_setting('t.s2')], '2027-06-01') ->> 'request_id', true);
select test.ok(current_setting('t.right') <> '', 'new terms take one of two older codes off the shared service');
select test.raises(format('select pg_temp.terms(%L, array[%L], %L)', current_setting('t.c5'), current_setting('t.s1'), '2027-07-01'),
  'P0001', 'and cannot give it the shared service again', 'identifier.one_code_per_service');
select test.ok(api.code_end(current_setting('t.c5')::uuid, '2027-06-15', 'made up: put right') ->> 'request_id' is not null,
  'a last day is taken on it too');
select test.raises(format('do $d$ begin perform api.undo(%L); set constraints all immediate; end $d$', current_setting('t.right')),
  'P0001', 'an Undo does not bring the shared service back', 'identifier.one_code_per_service');
select test.ok(api.code_end(current_setting('t.c5')::uuid, '2027-05-31', 'made up: earlier') ->> 'request_id' is not null,
  'nor does an earlier last day meet the days behind it');
