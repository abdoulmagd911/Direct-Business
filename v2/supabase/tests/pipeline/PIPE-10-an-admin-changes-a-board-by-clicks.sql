-- PIPE-10 — a board by clicks (V700–V702): one save renames, reorders, hides, adds and removes stages and card fields and
-- sets the funnel; a stage with cards, or on a locked meaning, is not removed; a built-in field is not either; only an
-- admin saves; one Undo takes it all back; a new board has its own stages, numbers and lost reasons. Made up throughout.
-- Sabotages: supabase/tests/sabotage/a-stage-with-cards-is-removed.sql, supabase/tests/sabotage/anyone-edits-a-board.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select set_config('t.d', api.pipeline_card_save('corporate', null, jsonb_build_object('title', 'Made-up deal',
  'partner_id', current_setting('t.p'), 'source', 'referral', 'value', 1000)) ->> 'id', true);

create function pg_temp.b(p text default 'corporate') returns jsonb language sql as $$ select api.pipeline_screen(p) -> 'board' $$;
create function pg_temp.names(k text, p text default 'corporate') returns jsonb language sql as $$
  select jsonb_agg(x ->> 'name_en' order by o) from jsonb_array_elements(pg_temp.b(p) -> k) with ordinality y(x, o) $$;
create function pg_temp.save(v jsonb, p text default 'corporate') returns jsonb language sql as $$
  select api.pipeline_board_save(p, v, (pg_temp.b(p) ->> 'version')::int) $$;
-- the stages as they are, less the ones named
create function pg_temp.but(gone text[]) returns jsonb language sql as $$
  select jsonb_agg(x order by o) from jsonb_array_elements(pg_temp.b() -> 'stages') with ordinality y(x, o)
  where not (x ->> 'key' = any (gone)) $$;

select test.eq(pg_temp.names('stages'), '["Lead", "Contacted", "Proposal", "Negotiation", "Won", "Lost"]'::jsonb, 'the starting stages');
-- a new stage goes second, Proposal is taken away, Won is renamed, a list field is added
select set_config('t.r', pg_temp.save(jsonb_build_object(
  'name_en', 'Company deals', 'name_ar', 'صفقات الشركات', 'funnel_conversion', false,
  'stages', (select jsonb_agg(case x ->> 'key' when 'won' then x || '{"name_en": "Agreed"}' when 'negotiation' then x || '{"shown": false}' else x end order by o)
             from (select x, o * 10 as o from jsonb_array_elements(pg_temp.but('{proposal}')) with ordinality y(x, o)
                   union all select '{"ref": "n1", "name_en": "Met", "name_ar": "تم اللقاء", "shown": true}', 15) z),
  'fields', (pg_temp.b() -> 'fields') || '[{"name_en": "Size", "name_ar": "الحجم", "kind": "list", "shown": true, "options": [{"en": "Small", "ar": "صغير"}, {"en": "Big", "ar": "كبير"}, {"en": " "}]}]'))
  ->> 'request_id', true);
select test.eq(pg_temp.names('stages'), '["Lead", "Met", "Contacted", "Negotiation", "Agreed", "Lost"]'::jsonb, 'added, removed, renamed, in order');
select test.eq((select jsonb_object_agg(x ->> 'key', x -> 'shown') from jsonb_array_elements(pg_temp.b() -> 'stages') x
                where x ->> 'key' in ('negotiation', 'met')), '{"met": true, "negotiation": false}'::jsonb, 'and one hidden');
select test.eq((select x -> 'options' from jsonb_array_elements(pg_temp.b() -> 'fields') x where x ->> 'key' = 'size'),
  '[{"key": "small", "en": "Small", "ar": "صغير"}, {"key": "big", "en": "Big", "ar": "كبير"}]'::jsonb, 'a list field with its choices');
select test.eq(jsonb_build_array(pg_temp.b() ->> 'name_en', pg_temp.b() -> 'funnel_conversion'), '["Company deals", false]'::jsonb,
  'the name and the funnel');

-- the card holds the new field, checked against its kind
select api.pipeline_card_save('corporate', current_setting('t.d')::uuid, '{"fields": {"size": "big"}, "next_step": "Call"}',
  (api.pipeline_card('deal', current_setting('t.d')::uuid) ->> 'version')::int);
select test.eq((select jsonb_build_array(c -> 'field_values', c -> 'next_step') from (select api.pipeline_card('deal', current_setting('t.d')::uuid) c) x),
  '[{"size": "big"}, "Call"]'::jsonb, 'a card keeps its value');
select test.raises(format('select api.pipeline_card_save(%L, %L, %L, 9)', 'corporate', current_setting('t.d'), '{"fields": {"size": "huge"}}'),
  'P0001', 'a choice that is not on the list is refused', 'pipeline.field_value_invalid');

-- what may not go
select test.raises($q$select pg_temp.save(jsonb_build_object('stages', pg_temp.but('{lead}')))$q$, 'P0001',
  'a stage with cards stays', 'pipeline.stage_has_cards');
select test.raises($q$select pg_temp.save(jsonb_build_object('stages', pg_temp.but('{won}')))$q$, 'P0001',
  'and Won, whatever its name', 'pipeline.stage_locked');
select test.raises($q$select pg_temp.save('{"fields": []}')$q$, 'P0001', 'and a built-in field', 'pipeline.field_locked');
select test.raises($q$select api.pipeline_board_save('corporate', '{"name_en": "Late"}', 1)$q$, 'P0001',
  'a save on an old version is a conflict', 'common.conflict');

-- one Undo
select api.pipeline_card_save('corporate', current_setting('t.d')::uuid, '{"fields": {"size": null}}',
  (api.pipeline_card('deal', current_setting('t.d')::uuid) ->> 'version')::int);
select api.undo(current_setting('t.r')::uuid);
select test.eq(pg_temp.names('stages'), '["Lead", "Contacted", "Proposal", "Negotiation", "Won", "Lost"]'::jsonb, 'one Undo brings the board back');

-- a stage added to the tenders works between the locked ones
select pg_temp.save(jsonb_build_object('stages', (select jsonb_agg(x order by o) from (
  select x, o * 10 as o from jsonb_array_elements(pg_temp.b('tender') -> 'stages') with ordinality y(x, o)
  union all select '{"name_en": "Priced", "name_ar": "مسعّرة"}', 25) z)), 'tender');
select test.eq(pg_temp.names('stages', 'tender') -> 2, '"Priced"'::jsonb, 'a tender stage is added too');

-- a new board: its own stages, numbers and lost reasons
select set_config('t.new', api.pipeline_board_save(null, jsonb_build_object('name_en', 'Events', 'name_ar', 'الفعاليات', 'prefix', 'evt',
  'stages', '[{"name_en": "Idea", "name_ar": "فكرة"}, {"name_en": "Done", "name_ar": "تمت", "meaning": "won"}, {"name_en": "Dropped", "name_ar": "متروكة", "meaning": "lost", "shown": false}]'::jsonb,
  'fields', (select jsonb_agg(x - 'id') from jsonb_array_elements(pg_temp.b() -> 'fields') x))) ->> 'key', true);
select test.eq(current_setting('t.new'), 'events', 'a new board');
select test.eq(api.pipeline_card_save('events', null, jsonb_build_object('title', 'Made-up event', 'partner_id', current_setting('t.p'),
  'source', 'event', 'stage', 'done')) ->> 'number', 'EVT-' || extract(year from core.riyadh_today()) || '-001', 'numbers its own cards');
select test.eq((select jsonb_agg(c ->> 'stage') from jsonb_array_elements(api.pipeline_screen('events') -> 'cards') c), '["done"]'::jsonb,
  'a card may start in a later stage');
select test.eq(jsonb_array_length(api.pipeline_screen('events') -> 'lost_reasons'), 4, 'with lost reasons to start from');
select test.raises($q$select api.pipeline_board_remove('events')$q$, 'P0001', 'a board with cards stays', 'pipeline.board_has_cards');
select test.raises($q$select api.pipeline_board_remove('tender')$q$, 'P0001', 'and the tenders'' board', 'pipeline.board_locked');

select api.pipeline_board_save(null, '{"name_en": "Groups", "name_ar": "المجموعات", "prefix": "GRP"}');
select test.eq(pg_temp.names('stages', 'groups'), '["Lead", "Contacted", "Proposal", "Negotiation", "Won", "Lost"]'::jsonb,
  'a board given only its name starts as Corporate deals is set up');
select test.runs($q$select api.pipeline_board_remove('groups')$q$, 'and an empty one is taken away');

select test.as_person(current_setting('t.head')::uuid);
select test.raises($q$select api.pipeline_board_save('corporate', '{"name_en": "Mine"}', 1)$q$, '42501', 'a head does not change a board');
