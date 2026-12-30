-- OVW-03 — The Overview and a report read the Pipeline as an admin set it (V725). Every board has a block under its own
-- name, a board an admin adds too; the block follows the board's hidden stages, its value field and its won stage, on the
-- cards the reader sees there; My pipeline holds a deal until it is won; a report holds every board, for its department,
-- whoever reads it. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-overview-forgets-an-added-board.sql, a-report-counts-only-its-readers-cards.sql,
--            a-removed-board-stops-an-arrangement.sql.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select set_config('t.b', test.person('Test Member B', 'member')::text, true);
create function pg_temp.blocks() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_array(b -> 'kind', b -> 'title_en', b -> 'shown') order by b ->> 'kind')
  from jsonb_array_elements(api.overview_layout('team') -> 'blocks') b where b ->> 'kind' like 'board:%' $$;
create function pg_temp.steps(f jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_array(s -> 'stage', s -> 'count', s -> 'value_sar', s -> 'reached', s -> 'next') order by o)
  from jsonb_array_elements(f -> 'stages') with ordinality x (s, o) $$;
grant execute on function pg_temp.blocks(), pg_temp.steps(jsonb) to authenticated;

select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.blocks(), '[["board:corporate", "Corporate deals", false], ["board:partnership", "Partnerships", false], ["board:tender", "Tenders", true]]'::jsonb,
  'a block for each board, under its own name');
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);

-- ---------------------------------------------------------------- one member's three deals: open, won, and lost late
create function pg_temp.deal(title text, val int) returns text language sql as $$
  select api.pipeline_card_save('corporate', null, jsonb_build_object('title', title, 'partner_id', current_setting('t.p'),
    'source', 'referral', 'value', val)) ->> 'id' $$;
grant execute on function pg_temp.deal(text, int) to authenticated;
select test.as_person(current_setting('t.a')::uuid);
select set_config('t.d1', pg_temp.deal('Made-up open deal', 100), true);
select set_config('t.d2', pg_temp.deal('Made-up won deal', 200), true);
select set_config('t.d3', pg_temp.deal('Made-up lost deal', 400), true);
select api.pipeline_move('deal', current_setting('t.d2')::uuid, 'won');
select api.pipeline_move('deal', current_setting('t.d3')::uuid, 'negotiation');
select api.pipeline_move('deal', current_setting('t.d3')::uuid, 'lost', null, '{"lost_reason": "price"}');
select test.eq((select jsonb_build_array(m -> 'total', m -> 'value_sar', m #> '{rows,0,title}', m #> '{rows,0,entity}') from api.overview_my_pipeline() m),
  '[1, 100, "Made-up open deal", "deal"]'::jsonb, 'my pipeline holds my open deal; the won and the lost are not waiting');

select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.steps(api.overview_funnel('corporate')),
  '[["lead", 1, 100, 3, 67], ["contacted", 0, 0, 2, 100], ["proposal", 0, 0, 2, 100], ["negotiation", 0, 0, 2, 50], ["won", 1, 200, 1, null]]'::jsonb,
  'the funnel of the board: the lost deal counts for the stages it went through');
select test.eq((select jsonb_build_array(f -> 'count', f -> 'value_sar') from api.overview_funnel('corporate') f), '[1, 100]'::jsonb,
  'open is neither lost nor yet won');

-- ---------------------------------------------------------------- what an admin sets on the board, the block follows
select test.as_person(current_setting('t.admin')::uuid);
select api.pipeline_board_save('corporate', jsonb_build_object('name_en', 'Made-up deals', 'funnel_value', false,
  'stages', (select jsonb_agg(case when x ->> 'key' = 'contacted' then x || '{"shown": false}' else x end order by o)
    from jsonb_array_elements(api.pipeline_screen('corporate') -> 'board' -> 'stages') with ordinality y (x, o))),
  (api.pipeline_screen('corporate') #>> '{board,version}')::int);
select test.eq((select jsonb_agg(s -> 'stage' order by o) from jsonb_array_elements(api.overview_funnel('corporate') -> 'stages') with ordinality x (s, o)),
  '["lead", "proposal", "negotiation", "won"]'::jsonb, 'a hidden stage leaves the block');
select test.eq((select jsonb_build_array(f -> 'name_en', f -> 'show_value', f -> 'show_count') from api.overview_funnel('corporate') f),
  '["Made-up deals", false, true]'::jsonb, 'the board''s new name and what it shows');
select set_config('t.new', api.pipeline_board_save(null, '{"name_en": "Made-up events", "name_ar": "فعاليات تجريبية", "prefix": "EVT"}') #>> '{board,key}', true);
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.blocks() @> '[["board:made_up_events", "Made-up events", false]]'::jsonb, true, 'a board an admin adds has its block');
select test.eq((api.overview_funnel('made_up_events') ->> 'count')::int, 0, 'and its own funnel, empty');

-- ---------------------------------------------------------------- a report is the department's
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);
select test.as_person(current_setting('t.admin')::uuid);
select api.access_set_person_capability(current_setting('t.b')::uuid, 'reports.write', true, 'made up: writes the month');
select test.as_person(current_setting('t.b')::uuid);
select test.eq(jsonb_array_length(api.pipeline_screen('corporate') -> 'cards'), 0, 'a colleague sees none of these cards on the board');
select set_config('t.r', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
create function pg_temp.pipe(r jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_array(b -> 'board', b -> 'count') order by o)
  from jsonb_array_elements(r -> 'sections') s, jsonb_array_elements(s #> '{data,boards}') with ordinality x (b, o)
  where s ->> 'type' = 'pipeline' $$;
grant execute on function pg_temp.pipe(jsonb) to authenticated;
select test.eq(pg_temp.pipe(api.report(current_setting('t.r')::uuid)),
  '[["corporate", 1], ["tender", 0], ["partnership", 0], ["made_up_events", 0]]'::jsonb,
  'their report still counts the department''s, on every board');

-- ---------------------------------------------------------------- a board removed while an arrangement is open (V555)
-- the head's page, opened before an admin removes the board: today moved last, the rest as it stood
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.open', (select jsonb_agg(b.v order by b.v ->> 'kind' = 'today', b.o)
  from jsonb_array_elements(api.overview_layout('team') -> 'blocks') with ordinality b (v, o))::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.pipeline_board_remove('made_up_events');
select test.as_person(current_setting('t.head')::uuid);
select test.runs(format('select api.overview_layout_save(%L, %L, null, %L)', 'team', 'person', current_setting('t.open')),
  'an arrangement opened before the board was removed is still saved');
select test.eq(api.overview_layout('team') #>> '{blocks,-1,kind}', 'today', 'with the order it was given');
select test.eq(api.overview_layout('team') ->> 'saved', 'true', 'as the person''s own');
select test.eq(pg_temp.blocks() @> '[["board:made_up_events"]]'::jsonb, false, 'and the removed board has no block');
select test.raises($q$select api.overview_layout_save('team', 'person', null, '[{"kind": "board:never_was", "width": "half", "rows": 3}]')$q$,
  'P0001', 'a board that never was is refused', 'overview.blocks_invalid');
