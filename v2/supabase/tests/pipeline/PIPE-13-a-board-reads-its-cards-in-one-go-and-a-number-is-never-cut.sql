-- PIPE-13 — a board asks who the reader is and which departments they see once, however many cards it holds (V367), and
-- every reader still gets exactly the cards, and on each the level, that pipeline.row_level gives. The 1,000th card of a
-- year, the 10,000th task and the 10,000th organisation keep every digit of their number (V368), and stand after the
-- one before. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-board-asks-for-every-card.sql, a-board-shows-a-member-every-card.sql,
--            a-board-shows-other-departments-cards.sql, a-long-number-is-cut.sql, an-organisations-long-number-is-cut.sql,
--            a-long-number-stands-before-a-short-one.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.m1', test.person('Test Member One', 'member')::text, true);
select set_config('t.m2', test.person('Test Member Two', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
create function pg_temp.card(p_board text, p_owner text, p_more jsonb default '{}') returns uuid language sql as $$
  select (api.pipeline_card_save(p_board, null, jsonb_build_object('title', 'Made-up card', 'source', 'referral',
    'partner_id', current_setting('t.p'), 'owner_id', current_setting(p_owner)) || p_more) ->> 'id')::uuid $$;
select count(pg_temp.card('corporate', case when i % 3 = 0 then 't.m1' else 't.head' end)) from generate_series(1, 12) i;
select pg_temp.card('partnership', 't.m1', '{"side": "supplier_partner", "type": "integration"}');
select test.as_owner();
-- one card of another department
insert into core.department (code, name_en, name_ar) values ('made_up_other', 'Made-up other', 'قسم مختلق');
update pipeline.deal set department_id = (select id from core.department where code = 'made_up_other')
where number = 'CRD-2026-002';

-- ---------------------------------------------------------------- the same cards and the same level as one by one
create function pg_temp.differ(p_table text, p_who text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from %s c full join pipeline.card_rows(%L, %L) r on r.card_id = c.id
    where coalesce(r.card ->> ''level'', ''none'') <> pipeline.row_level(%L, c.id, %L)::text', p_table, p_table,
    current_setting(p_who), p_table, current_setting(p_who)) into n;
  return n;
end $$;
select test.eq(pg_temp.differ(t, w), 0, 'each reader gets the cards and the level the rule gives: ' || t || ', ' || w)
from unnest(array['pipeline.deal', 'pipeline.opportunity']) t, unnest(array['t.admin', 't.head', 't.m1', 't.m2']) w;
select test.eq((select array_agg((select count(*)::int from pipeline.card_rows('pipeline.deal', current_setting(w)::uuid)) order by o)
                from unnest(array['t.admin', 't.head', 't.m1', 't.m2']) with ordinality x (w, o)), array[12, 11, 4, 0],
  'an admin every card, a head the department''s, a member their own');

-- ---------------------------------------------------------------- asked once
create sequence pg_temp.asked;
select set_config('t.asked', 'pg_temp.asked'::regclass::oid::text, true);
create or replace function work.sees_department(p_person uuid, p_department uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform pg_catalog.nextval(current_setting('t.asked')::oid::regclass);
  return true;
end $$;
select test.as_person(current_setting('t.head')::uuid);
select test.eq(jsonb_array_length(api.pipeline_screen('corporate') -> 'cards'), 12, 'the board of 12 cards is read');
select test.as_owner();
select test.eq(nextval('pg_temp.asked') - 1 <= (select count(*) from core.department), true,
  'a board asks for each department once, not for each card');

-- ---------------------------------------------------------------- a number is never cut
update core.counter set last = 998 where kind = 'deal_crd' and year = 2026;
update core.counter set last = 9999 where kind = 'partner' and year = 2000;
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.card('corporate', 't.head'), pg_temp.card('corporate', 't.head');
select test.eq((select array_agg(c ->> 'number' order by o) from jsonb_array_elements(api.pipeline_screen('corporate') -> 'cards')
                with ordinality x (c, o) where o > 12), array['CRD-2026-999', 'CRD-2026-1000'],
  'the 1,000th card has a number of its own and stands after the 999th');
select test.eq(api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Ten Thousand',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'number' like '%-10000', true,
  'so does the 10,000th organisation');
select test.eq(core.format_number('TSK', 2026, 10000), 'TSK-2026-10000', 'and the 10,000th task');
