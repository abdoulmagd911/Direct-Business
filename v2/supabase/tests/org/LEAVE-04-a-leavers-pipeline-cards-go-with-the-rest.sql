-- LEAVE-04 — a leaver's Pipeline cards are open work (V363; V452, V463): a deal, a tender or a partnership they are
-- Responsible for, until it comes to its end. Nobody is switched off holding one; the hand-over passes it to the named
-- person, who is told; one that is won or lost stays theirs; one Undo gives it all back. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-leaver-keeps-their-cards.sql, a-leavers-cards-are-not-counted.sql,
--            a-leavers-closed-cards-move-too.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.a', test.person('Test Leaver', 'member')::text, true);
select set_config('t.b', test.person('Test Taker', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select set_config('t.g', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Authority',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'government')))) ->> 'id', true);
create function pg_temp.card(p_board text, p_title text, p_more jsonb) returns text language sql as $$
  select api.pipeline_card_save(p_board, null, jsonb_build_object('title', p_title, 'source', 'referral',
    'partner_id', current_setting('t.p'), 'owner_id', current_setting('t.a')) || p_more) ->> 'id' $$;
select set_config('t.deal', pg_temp.card('corporate', 'Made-up open deal', '{}'), true);
select set_config('t.won', pg_temp.card('corporate', 'Made-up won deal', '{}'), true);
select api.pipeline_move('deal', current_setting('t.won')::uuid, 'won');
select set_config('t.tender', pg_temp.card('tender', 'Made-up tender', jsonb_build_object('partner_id', current_setting('t.g'))), true);
select set_config('t.opp', pg_temp.card('partnership', 'Made-up partnership', '{"side": "supplier_partner", "type": "integration"}'), true);
select api.pipeline_move('opportunity', current_setting('t.opp')::uuid, 'signed');

select test.eq((api.person_open_work(current_setting('t.a')::uuid) ->> 'cards')::int, 3,
  'open cards are open work, a signed partnership still to hand over among them');
select test.raises(format('select api.person_switch(%L, false, %L)', current_setting('t.a'), 'made up: leaving'),
  'P0001', 'nobody is switched off holding a card', 'person.open_work');
select set_config('t.r', api.person_leave(current_setting('t.a')::uuid, 'made up: left', null, current_setting('t.b')::uuid)::text, true);
select test.eq((current_setting('t.r')::jsonb #>> '{handed_over,cards}')::int, 3, 'the hand-over passes them');

select test.as_owner();
create function pg_temp.owners() returns jsonb language sql as $$
  select jsonb_build_array(
    (select owner_id from pipeline.deal where id = current_setting('t.deal')::uuid),
    (select owner_id from pipeline.tender where id = current_setting('t.tender')::uuid),
    (select owner_id from pipeline.opportunity where id = current_setting('t.opp')::uuid),
    (select owner_id from pipeline.deal where id = current_setting('t.won')::uuid)) $$;
select test.eq(pg_temp.owners(), jsonb_build_array(current_setting('t.b'), current_setting('t.b'), current_setting('t.b'),
  current_setting('t.a')), 'to the named person, and a won deal stays theirs');
select test.eq((select array_agg(n.entity_table order by n.entity_table) from notify.notification n
                where n.person_id = current_setting('t.b')::uuid and n.kind = 'assigned'
                  and n.request_id = (current_setting('t.r')::jsonb ->> 'request_id')::uuid),
  array['pipeline.deal', 'pipeline.opportunity', 'pipeline.tender'], 'who is told of each');

select set_config('t.k', core.auth_ticket_issue('undo', current_setting('t.r')::jsonb ->> 'request_id',
                                                current_setting('t.admin')::uuid)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.undo_ticketed((current_setting('t.r')::jsonb ->> 'request_id')::uuid, current_setting('t.k')::uuid);
select test.as_owner();
select test.eq(pg_temp.owners(), to_jsonb(array_fill(current_setting('t.a'), array[4])), 'one Undo gives them back');
