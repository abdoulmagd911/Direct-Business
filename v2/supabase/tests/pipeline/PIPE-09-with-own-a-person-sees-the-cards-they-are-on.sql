-- PIPE-09 — who sees a card (V703): with Own on the Pipeline a person sees the cards they are responsible for or made;
-- a colleague of the same department does not, until the setting opens the department's cards; a head sees them all.
-- Every value is made up.
-- Sabotage: supabase/tests/sabotage/own-sees-the-whole-departments-cards.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.am1', test.person('Test Responsible', 'member')::text, true);
select set_config('t.am2', test.person('Test Colleague', 'member')::text, true);
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select set_config('t.given', api.pipeline_card_save('corporate', null, jsonb_build_object('title', 'Made-up given deal',
  'partner_id', current_setting('t.p'), 'source', 'referral', 'owner_id', current_setting('t.am1'))) ->> 'id', true);
select test.as_person(current_setting('t.am1')::uuid);
select set_config('t.own', api.pipeline_card_save('corporate', null, jsonb_build_object('title', 'Made-up own deal',
  'partner_id', current_setting('t.p'), 'source', 'referral')) ->> 'id', true);

create function pg_temp.titles() returns jsonb language sql as $$
  select coalesce(jsonb_agg(c ->> 'title' order by c ->> 'title'), '[]') from jsonb_array_elements(api.pipeline_screen('corporate') -> 'cards') c $$;
select test.eq(pg_temp.titles(), '["Made-up given deal", "Made-up own deal"]'::jsonb, 'the responsible and the maker see their cards');
select test.as_person(current_setting('t.am2')::uuid);
select test.eq(pg_temp.titles(), '[]'::jsonb, 'a colleague with Own does not see them');
select test.raises(format('select api.pipeline_card(%L, %L)', 'deal', current_setting('t.own')), 'P0002',
  'nor one by its id', 'common.not_found');
select test.raises(format('select api.pipeline_move(%L, %L, %L)', 'deal', current_setting('t.own'), 'won'), 'P0002',
  'nor moves one', 'common.not_found');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.titles(), '["Made-up given deal", "Made-up own deal"]'::jsonb, 'a head sees them all');
select test.as_owner();
insert into core.setting (key, department_id, value, valid_from, reason)
values ('pipeline.member_sees', null, '"department"', core.riyadh_today() - 1, 'made up: open to the team');
select test.as_person(current_setting('t.am2')::uuid);
select test.eq(pg_temp.titles(), '["Made-up given deal", "Made-up own deal"]'::jsonb, 'the setting opens the department''s cards');
select test.raises(format('select api.pipeline_card_save(%L, %L, %L, 1)', 'corporate', current_setting('t.own'),
  '{"title": "Changed"}'), '42501', 'to be read, not changed', 'access.needs_level');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('PIPE-09''s own records and people');
