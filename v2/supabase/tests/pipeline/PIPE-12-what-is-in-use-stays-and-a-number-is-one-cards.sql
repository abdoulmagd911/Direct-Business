-- PIPE-12 — undoing the adding of a board, a stage, a project status or a kind of report is refused once it is in use
-- (V364), as taking it away is; out of use again, the Undo goes through. A deals board does not take the letters of
-- Tenders or Partnerships (V365), so no two cards share a number. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-undo-takes-a-board-with-cards.sql, an-undo-takes-a-stage-with-cards.sql,
--            an-undo-takes-a-status-in-use.sql, an-undo-takes-a-report-kind-in-use.sql, a-deal-takes-a-tenders-letters.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
create function pg_temp.card(p_board text, p_more jsonb default '{}') returns uuid language sql as $$
  select (api.pipeline_card_save(p_board, null, jsonb_build_object('title', 'Made-up card', 'source', 'referral',
    'partner_id', current_setting('t.p')) || p_more) ->> 'id')::uuid $$;

-- ---------------------------------------------------------------- a stage
select set_config('t.s', api.pipeline_board_save('corporate', jsonb_build_object('stages', (b -> 'stages')
  || '[{"name_en": "Met", "name_ar": "تم اللقاء", "shown": true}]'), (b ->> 'version')::int) ->> 'request_id', true)
from (select api.pipeline_screen('corporate') -> 'board' as b) x;
select set_config('t.c', pg_temp.card('corporate', '{"stage": "met"}')::text, true);
select test.raises(format('select api.undo(%L)', current_setting('t.s')), 'P0001',
  'a stage with a card is not undone away', 'pipeline.stage_has_cards');
select api.pipeline_remove('deal', array[current_setting('t.c')::uuid], 'made up');
select test.eq(api.undo(current_setting('t.s')::uuid) ->> 'undone', current_setting('t.s'), 'with no card left it is');

-- ---------------------------------------------------------------- a board
select set_config('t.b', api.pipeline_board_save(null, '{"name_en": "Events", "name_ar": "فعاليات", "prefix": "EVT"}')::text, true);
select set_config('t.c', pg_temp.card(current_setting('t.b')::jsonb ->> 'key')::text, true);
select test.raises(format('select api.undo(%L)', current_setting('t.b')::jsonb ->> 'request_id'), 'P0001',
  'a board with a card is not undone away', 'pipeline.stage_has_cards');
select test.as_owner();
select test.raises(format('update pipeline.board set deleted_at = now(), deleted_by = %L where id = %L', current_setting('t.admin'),
  current_setting('t.b')::jsonb ->> 'id'), 'P0001', 'by no door at all', 'pipeline.board_has_cards');
select test.as_person(current_setting('t.admin')::uuid);
select api.pipeline_remove('deal', array[current_setting('t.c')::uuid], 'made up');
select test.eq(api.undo((current_setting('t.b')::jsonb ->> 'request_id')::uuid) ->> 'undone',
  current_setting('t.b')::jsonb ->> 'request_id', 'with no card left the board goes');

-- ---------------------------------------------------------------- a project status
select set_config('t.s', api.project_layout_save(jsonb_build_object('statuses', (api.projects_screen() #> '{layout,statuses}')
  || '[{"name_en": "Piloting", "name_ar": "تجربة", "category": "active"}]')) ->> 'request_id', true);
select api.project_save(null, '{"name": "Made-up project", "work_type": "internal", "status": "piloting"}');
select test.raises(format('select api.undo(%L)', current_setting('t.s')), 'P0001',
  'a status with a project is not undone away', 'project.status_has_projects');

-- ---------------------------------------------------------------- a kind of report
select test.as_owner();
insert into report.kind (name_en, name_ar, months, follows, due_day) values ('Made-up half', 'نصفي تجريبي', 6, 'department', 5);
insert into report.section (kind_id, type, sort) select id, 'notes', 10 from report.kind where name_en = 'Made-up half';
select set_config('t.k', (select id::text from report.kind where name_en = 'Made-up half'), true);
select test.as_person(current_setting('t.admin')::uuid);
select api.report_add(current_setting('t.k')::uuid, '2026-01-01');
select test.as_owner();
select test.raises(format('update report.kind set deleted_at = now(), deleted_by = %L where id = %L', current_setting('t.admin'),
  current_setting('t.k')), 'P0001', 'a kind with a report stays', 'report.kind_used');

-- ---------------------------------------------------------------- the letters
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.pipeline_board_save(null, '{"name_en": "Second", "name_ar": "ثانية", "prefix": "tnd"}')$$,
  'P0001', 'a new board does not take the tenders'' letters', 'pipeline.prefix_taken');
select test.raises(format('select api.pipeline_board_save(%L, %L, %s)', 'corporate', '{"prefix": "OPP"}',
  api.pipeline_screen('corporate') #>> '{board,version}'), 'P0001', 'nor an old one the partnerships''', 'pipeline.prefix_taken');
select test.eq(api.pipeline_board_save(null, '{"name_en": "Third", "name_ar": "ثالثة", "prefix": "CRD"}') ->> 'key', 'third',
  'two deals boards may share letters');
select pg_temp.card('corporate'), pg_temp.card('third');
select test.as_owner();
select test.eq((select count(*)::int - count(distinct number)::int from pipeline.deal where number like 'CRD-%'), 0, 'and never a number');
