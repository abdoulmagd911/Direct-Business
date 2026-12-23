-- PIPE-11 — moving a deal (V701): Lead → Negotiation passes the stages between; Won dates it; Lost needs a reason and is
-- never a move back, wherever Lost stands on the board; the card still says how far it came; bringing it back needs a
-- reason. A task from the card is an ordinary task of its organisation, one Undo for both. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-lost-card-forgets-how-far-it-came.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.am', test.person('Test Responsible', 'member')::text, true);
select test.act(current_setting('t.admin')::uuid);
insert into core.team (department_id, code, name_en, name_ar)
select department_id, 'test_deals', 'Test deals', 'فريق تجريبي' from core.person where id = current_setting('t.am')::uuid;
update core.person set team_id = (select id from core.team where code = 'test_deals') where id = current_setting('t.am')::uuid;
select test.done();
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
-- Lost goes first on the board
select api.pipeline_board_save('corporate', jsonb_build_object('stages', (select jsonb_agg(x order by (x ->> 'key') <> 'lost', o)
  from jsonb_array_elements(api.pipeline_screen('corporate') -> 'board' -> 'stages') with ordinality y(x, o))), 1);

select test.as_person(current_setting('t.am')::uuid);
select set_config('t.d', api.pipeline_card_save('corporate', null, jsonb_build_object('title', 'Made-up deal',
  'partner_id', current_setting('t.p'), 'source', 'referral', 'value', 50000, 'due', core.riyadh_today() + 5)) ->> 'id', true);
create function pg_temp.c() returns jsonb language sql as $$ select api.pipeline_card('deal', current_setting('t.d')::uuid) $$;
create function pg_temp.reached() returns text language sql as $$
  select x ->> 'key' from jsonb_array_elements(api.pipeline_screen('corporate') -> 'board' -> 'stages') x where x ->> 'id' = pg_temp.c() ->> 'reached' $$;
select test.eq(pg_temp.c() ->> 'stage', 'lead', 'a new card starts in the first open stage, not in Lost');
select test.eq(api.pipeline_move('deal', current_setting('t.d')::uuid, 'negotiation') -> 'passed', '["contacted", "proposal"]'::jsonb,
  'the stages between are passed');
select test.raises(format('select api.pipeline_move(%L, %L, %L)', 'deal', current_setting('t.d'), 'lost'), 'P0001', 'Lost needs a reason',
  'pipeline.lost_needs_reason');
select test.runs(format('select api.pipeline_move(%L, %L, %L, null, %L)', 'deal', current_setting('t.d'), 'lost', '{"lost_reason": "price"}'),
  'losing it asks for nothing more, though Lost stands before');
select test.eq(pg_temp.reached(), 'negotiation', 'a lost card says how far it came');
select test.raises(format('select api.pipeline_move(%L, %L, %L)', 'deal', current_setting('t.d'), 'won'), 'P0001', 'back from Lost needs a reason',
  'pipeline.backward_needs_reason');
select api.pipeline_move('deal', current_setting('t.d')::uuid, 'negotiation', null, '{"note": "Made up: they came back"}');
select api.pipeline_move('deal', current_setting('t.d')::uuid, 'won');
select test.eq(jsonb_build_array(pg_temp.c() ->> 'won_on', pg_temp.c() -> 'lost_reason'),
  jsonb_build_array(core.riyadh_today(), null), 'Won is dated and the lost reason gone');

select set_config('t.r', api.pipeline_task_add('deal', current_setting('t.d')::uuid, jsonb_build_object('title', 'Made-up: send the offer')) ->> 'request_id', true);
select test.eq((select jsonb_agg(t ->> 'title') from jsonb_array_elements(pg_temp.c() -> 'tasks') t), '["Made-up: send the offer"]'::jsonb,
  'the card shows its task');
select api.undo(current_setting('t.r')::uuid);
select test.eq(pg_temp.c() -> 'tasks', '[]'::jsonb, 'one Undo takes the task and its link away');
