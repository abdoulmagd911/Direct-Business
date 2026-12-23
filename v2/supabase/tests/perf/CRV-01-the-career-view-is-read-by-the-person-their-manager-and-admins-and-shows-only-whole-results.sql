-- CRV-01 — The Career view's one read (Landing 75; V673, V96). The person, their direct manager today and an admin read
-- it; everyone else is told there is no such person, and a level is needed on both the view and Appraisal. A cycle's
-- result is a whole one the reader may see, else only its step; a locked one stays as it was locked. The company KPIs
-- are the cycle's corporate items. Strength points are the person's own items from the set score on, the highest first,
-- each achievement beside one of them at most. What shows is the setting career.view. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-career-view-*.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.next', test.person('Test Next Boss', 'manager')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
select set_config('t.dept', test.department('commercial')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id = current_setting('t.me')::uuid;
update core.person set manager_id = current_setting('t.head')::uuid where id = current_setting('t.boss')::uuid;

-- ---------------------------------------------------------------- who may open it
select test.as_person(current_setting('t.viewer')::uuid);
select test.raises('select api.career_view()', '42501', 'a role with no level on the view is refused', 'access.needs_level');
select test.as_person(current_setting('t.mate')::uuid);
select test.eq((api.career_view() ->> 'cycles_on_record')::int, 0, 'a member opens their own, empty at first');
select test.raises(pg_catalog.format('select api.career_view(%L)', current_setting('t.me')), 'P0002', 'a colleague is told there is no such person', 'common.not_found');
select test.as_person(current_setting('t.head')::uuid);
select test.raises(pg_catalog.format('select api.career_view(%L)', current_setting('t.me')), 'P0002', 'and so is a manager further up', 'common.not_found');

-- ---------------------------------------------------------------- two cycles, the older one locked
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.plan_open(current_setting('t.dept')::uuid, 2026) ->> 'id', true);
select api.achievement_category_save(null, current_setting('t.p')::uuid, '{"code": "MADEITEM", "name_en": "Made-up item", "name_ar": "بند", "scope": "personal", "appraisal_section_code": "K1"}');
select api.achievement_category_save(null, current_setting('t.p')::uuid, '{"code": "MADEGROUP", "name_en": "Made-up group", "name_ar": "قسم", "scope": "personal", "appraisal_section_code": "S2"}');
select set_config('t.tpl', api.appraisal_template_save(null, 'Made-up template') ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S1","title_en":"First","title_ar":"أول","weight":60,"sort":1}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S2","title_en":"Second","title_ar":"ثان","weight":40,"sort":2}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"C1","title_en":"Made-up company figure","title_ar":"رقم","weight":20,"target":100,"unit":"SAR","source":"corporate","scoring":"ratio","sort":1}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"K1","title_en":"Made-up wins","title_ar":"فوز","weight":20,"target":10,"scoring":"ratio","sort":2}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"K2","title_en":"Made-up weak spot","title_ar":"ضعف","weight":20,"target":10,"scoring":"ratio","sort":3}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S2","code":"R1","title_en":"Made-up manner","title_ar":"سلوك","weight":20,"scoring":"rating","rating_max":5,"sort":1}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S2","code":"R2","title_en":"Made-up care","title_ar":"عناية","weight":20,"scoring":"rating","rating_max":5,"sort":2}');
select set_config('t.old', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, '2025-26', '2025-04-01', '2026-03-31') ->> 'id', true);
select set_config('t.new', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, '2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);

create function pg_temp.at_version(p uuid) returns int language sql as $$ select (api.appraisal_get(p) ->> 'version')::int $$;
create function pg_temp.node(p uuid, p_code text) returns uuid language sql as
  $$ select (n ->> 'id')::uuid from jsonb_array_elements(api.appraisal_get(p) -> 'self' -> 'nodes') n where n ->> 'code' = p_code $$;
create function pg_temp.score(p uuid, p_side text, p_scores jsonb) returns void language sql as
  $$ select api.appraisal_score_set(p, pg_temp.node(p, s.key), jsonb_build_object(p_side, s.value)) from jsonb_each(p_scores) s $$;
grant execute on all functions in schema pg_temp to authenticated;

select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.a1', api.appraisal_start(current_setting('t.old')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select set_config('t.a2', api.appraisal_start(current_setting('t.new')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_corporate_set(pg_temp.node(current_setting('t.a1')::uuid, 'C1'), 90);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_step_to(current_setting('t.a1')::uuid, 'self', pg_temp.at_version(current_setting('t.a1')::uuid));
select test.as_person(current_setting('t.me')::uuid);
select pg_temp.score(current_setting('t.a1')::uuid, 'self_value', '{"K1": 10, "K2": 10, "R1": 5, "R2": 5}');
select api.appraisal_step_to(current_setting('t.a1')::uuid, 'manager_review', pg_temp.at_version(current_setting('t.a1')::uuid));
select test.as_person(current_setting('t.boss')::uuid);
select pg_temp.score(current_setting('t.a1')::uuid, 'manager_value', '{"K1": 9, "K2": 5, "R1": 4, "R2": 5}');

-- ---------------------------------------------------------------- before the person may see the manager's figures
select test.eq((api.career_view(current_setting('t.me')::uuid) -> 'cycles' -> 1 -> 'result' ->> 'pct')::numeric, 82::numeric, 'their manager reads the whole result of the older cycle');
select test.eq(api.career_view(current_setting('t.me')::uuid) -> 'cycles' -> 0 -> 'result', 'null'::jsonb, 'a cycle with nothing scored has no result');
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.v', api.career_view()::text, true);
select test.eq(current_setting('t.v')::jsonb -> 'cycles' -> 1 -> 'result', 'null'::jsonb, 'the person reads no result before calibration');
select test.eq(current_setting('t.v')::jsonb -> 'cycles' -> 1 ->> 'step', 'manager_review', 'only the step it is at');
select test.eq(current_setting('t.v')::jsonb -> 'strengths', 'null'::jsonb, 'and no strength point, which would give the figures away');

-- ---------------------------------------------------------------- locked
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_step_to(current_setting('t.a1')::uuid, 'calibration', pg_temp.at_version(current_setting('t.a1')::uuid));
select test.as_person(current_setting('t.me')::uuid);
select api.achievement_log('{"category": "MADEITEM", "title": "Made-up win with evidence", "happened_on": "2026-01-12"}', '[{"system": "booking", "value": "MADE-UP-1"}]');
select api.achievement_log('{"category": "MADEITEM", "title": "Made-up win with none", "happened_on": "2026-02-12"}');
select api.achievement_log('{"category": "MADEGROUP", "title": "Made-up care with evidence", "happened_on": "2026-01-20"}', '[{"system": "booking", "value": "MADE-UP-2"}]');
select api.appraisal_acknowledge(current_setting('t.a1')::uuid, 'Made-up comment', pg_temp.at_version(current_setting('t.a1')::uuid));
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_lock(current_setting('t.a1')::uuid, 'Made-up sign-off', pg_temp.at_version(current_setting('t.a1')::uuid));
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.v', api.career_view()::text, true);
select test.eq((current_setting('t.v')::jsonb ->> 'cycles_on_record')::int, 2, 'two cycles on record');
select test.eq((select jsonb_agg(c ->> 'name' order by o) from jsonb_array_elements(current_setting('t.v')::jsonb -> 'cycles') with ordinality x(c, o)),
  '["2026-27", "2025-26"]'::jsonb, 'the newest first');
select test.eq(current_setting('t.v')::jsonb -> 'cycles' -> 1 -> 'result', '{"pct": 82.00, "grade": "B", "passed": true}'::jsonb, 'a locked cycle shows its result, grade and pass');
select test.eq((current_setting('t.v')::jsonb -> 'cycles' -> 1 ->> 'counted')::int, 2, 'its achievements that count');
select test.eq(current_setting('t.v')::jsonb -> 'cycles' -> 1 ->> 'evidence_from', '2025-04-01', 'and where to read them');

-- the company's figures are the cycle's corporate items, with the figure entered once for everyone
select test.eq((select jsonb_agg(k ->> 'title_en') from jsonb_array_elements(current_setting('t.v')::jsonb -> 'cycles' -> 1 -> 'company_kpis') k),
  '["Made-up company figure"]'::jsonb, 'company KPIs are the corporate items and nothing of the person''s');
select test.eq((current_setting('t.v')::jsonb -> 'cycles' -> 1 -> 'company_kpis' -> 0 ->> 'pct')::numeric, 90::numeric, 'with their score');
select test.eq(current_setting('t.v')::jsonb -> 'cycles' -> 0 -> 'company_kpis' -> 0 -> 'pct', 'null'::jsonb, 'a figure not entered has no score');

-- ---------------------------------------------------------------- strength points
select test.eq(current_setting('t.v')::jsonb ->> 'strengths_cycle', '2025-26', 'strengths come from the newest cycle with a result');
select test.eq((select jsonb_agg(s ->> 'title_en' order by o) from jsonb_array_elements(current_setting('t.v')::jsonb -> 'strengths') with ordinality x(s, o)),
  '["Made-up care", "Made-up wins", "Made-up manner"]'::jsonb, 'their own items from 80 %, the highest first, the company''s left out');
select test.eq((current_setting('t.v')::jsonb -> 'strengths' -> 1 ->> 'actual')::numeric, 9::numeric, 'with the manager''s figure, which the result was made of');
select test.eq(current_setting('t.v')::jsonb -> 'strengths' -> 1 -> 'achievement' ->> 'title', 'Made-up win with evidence', 'beside it an achievement that counts, never one with no evidence');
select test.eq(current_setting('t.v')::jsonb -> 'strengths' -> 0 -> 'achievement' ->> 'title', 'Made-up care with evidence', 'an achievement of the group stands by its highest item');
select test.eq(current_setting('t.v')::jsonb -> 'strengths' -> 2 -> 'achievement', 'null'::jsonb, 'and by no second one');

-- ---------------------------------------------------------------- a new manager; a role with no Appraisal
select test.as_owner();
update core.person set manager_id = current_setting('t.next')::uuid where id = current_setting('t.me')::uuid;
select test.as_person(current_setting('t.next')::uuid);
select set_config('t.v', api.career_view(current_setting('t.me')::uuid)::text, true);
select test.eq((current_setting('t.v')::jsonb -> 'cycles' -> 1 -> 'result' ->> 'pct')::numeric, 82::numeric, 'the manager of today reads a locked cycle another manager scored');
select test.as_person(current_setting('t.boss')::uuid);
select pg_temp.score(current_setting('t.a2')::uuid, 'target', '{"K1": 12}');
select test.raises(pg_catalog.format('select api.career_view(%L)', current_setting('t.me')), 'P0002', 'the manager of before no longer opens the view', 'common.not_found');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.career_view(current_setting('t.me')::uuid) ->> 'cycles_on_record')::int, 2, 'an admin opens anyone''s');
select api.access_set_person_level(current_setting('t.mate')::uuid, 'appraisal', 'none', 'Made up: no appraisal');
select test.as_person(current_setting('t.mate')::uuid);
select test.raises('select api.career_view()', '42501', 'with no level on Appraisal the view is refused too', 'access.needs_level');

-- ---------------------------------------------------------------- an admin changes what shows
select test.as_person(current_setting('t.me')::uuid);
select test.raises($$select api.setting_set('career.view', null, '[]'::jsonb, null, 'Made up')$$, '42501', 'a member may not change what shows');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('career.view', null, '[
  {"type": "strengths", "title_en": "Made-up best", "title_ar": "الأفضل", "rows": 1, "shown": true},
  {"type": "company_kpis", "title_en": "Hidden", "title_ar": "مخفي", "rows": 5, "shown": false},
  {"type": "cycles", "title_en": "Made-up years", "title_ar": "سنوات", "rows": 1, "shown": true}
]'::jsonb, null, 'Made up: another view');
select api.setting_set('career.strength_from_pct', null, '90'::jsonb, null, 'Made up: a higher bar');
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.v', api.career_view()::text, true);
select test.eq((select jsonb_agg(b ->> 'title_en' order by o) from jsonb_array_elements(current_setting('t.v')::jsonb -> 'blocks') with ordinality x(b, o)),
  '["Made-up best", "Made-up years"]'::jsonb, 'the blocks stand as an admin set them, a hidden one left out');
select test.eq(jsonb_array_length(current_setting('t.v')::jsonb -> 'cycles'), 1, 'a list holds as many cycles as its row says');
select test.eq((current_setting('t.v')::jsonb ->> 'cycles_on_record')::int, 2, 'while the count stays whole');
select test.eq(current_setting('t.v')::jsonb -> 'cycles' -> 0 -> 'company_kpis', 'null'::jsonb, 'what no shown block asks for is not sent');
select test.eq((select jsonb_agg(s ->> 'title_en') from jsonb_array_elements(current_setting('t.v')::jsonb -> 'strengths') s),
  '["Made-up care"]'::jsonb, 'strengths hold one line, as set');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('career.view', null, '[{"type": "strengths", "title_en": "Made-up best", "title_ar": "الأفضل", "rows": 9, "shown": true}]'::jsonb, null, 'Made up: more lines');
select test.as_person(current_setting('t.me')::uuid);
select test.eq((select jsonb_agg(s ->> 'title_en' order by o) from jsonb_array_elements(api.career_view() -> 'strengths') with ordinality x(s, o)),
  '["Made-up care", "Made-up wins"]'::jsonb, 'a strength starts at the score an admin set');
