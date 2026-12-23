-- VBD-01 — The Vision board's one read (Landing 74; V672, V527). It answers the columns and blocks set in vision.board, in
-- order, a hidden one left out and a hidden column with its blocks; the reader's own appraisal by their own column, never
-- the manager's; their tasks and achievements; and their department's plan, KPI pace and year. A block whose page the
-- reader may not open is refused and holds nothing. It changes nothing. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-vision-board-*.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
select set_config('t.other', test.person('Test Elsewhere', 'member', 'test_elsewhere')::text, true);
select set_config('t.nobody', test.person('Test No Level', null)::text, true);
select set_config('t.dept', test.department('commercial')::text, true);
select test.as_owner();
select set_config('t.start', (select d.default_value::text from core.setting_def d where d.key = 'vision.board'), true);
insert into core.team (department_id, code, name_en, name_ar) values
  (test.department('commercial'), 'test_vision', 'Test Vision Desk', 'فريق الرؤية'),
  (test.department('test_elsewhere'), 'test_vision_b', 'Test Other Desk', 'فريق آخر');
update core.person p set team_id = t.id from core.team t
where t.department_id = p.department_id and t.code in ('test_vision', 'test_vision_b')
  and p.id in (current_setting('t.me')::uuid, current_setting('t.mate')::uuid, current_setting('t.other')::uuid);
update core.person set manager_id = current_setting('t.boss')::uuid
where id in (current_setting('t.me')::uuid, current_setting('t.mate')::uuid);

-- ---------------------------------------------------------------- who may open it: a level, none or view
select test.as_person(current_setting('t.nobody')::uuid);
select test.raises('select api.vision_board()', '42501', 'a person with no level on the board is refused', 'access.needs_level');
select test.as_person(current_setting('t.viewer')::uuid);
select set_config('t.b', api.vision_board()::text, true);
select test.eq(current_setting('t.b')::jsonb ->> 'month', '2026-11-01', 'everyone else opens it, a Viewer too, on the Riyadh month');
select test.eq((current_setting('t.b')::jsonb ->> 'can_edit')::boolean, false, 'a Viewer may not change what shows');

-- ---------------------------------------------------------------- the starting board
select test.eq((select jsonb_agg(c ->> 'type' order by o) from jsonb_array_elements(current_setting('t.b')::jsonb -> 'columns') with ordinality x(c, o)),
  '["column_appraisal", "column_work", "column_department"]'::jsonb, 'the starting board has three columns');
select test.eq((select jsonb_agg(b ->> 'type' order by o, p) from jsonb_array_elements(current_setting('t.b')::jsonb -> 'columns') with ordinality x(c, o),
  jsonb_array_elements(c -> 'blocks') with ordinality y(b, p)),
  '["personal_kpis", "evidence", "my_tasks", "latest_achievements", "kpi_pace", "department_year"]'::jsonb, 'with their blocks in order');
select test.eq(current_setting('t.b')::jsonb -> 'appraisal', '{"allowed": false}'::jsonb, 'a block whose page the reader may not open holds nothing');
select test.eq(current_setting('t.b')::jsonb -> 'links' ->> 'appraisal', 'false', 'and no link to it');

-- ---------------------------------------------------------------- made-up work to read
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.plan_open(current_setting('t.dept')::uuid, 2026) ->> 'id', true);
select set_config('t.problem', (select x ->> 'id' from jsonb_array_elements(api.achievement_categories(current_setting('t.p')::uuid)) x where x ->> 'code' = 'PROBLEM'), true);
select set_config('t.contract', (select x ->> 'id' from jsonb_array_elements(api.achievement_categories(current_setting('t.p')::uuid)) x where x ->> 'code' = 'CONTRACT'), true);
select api.target_save(null, current_setting('t.p')::uuid, jsonb_build_object('category', current_setting('t.problem'), 'month', '2026-11-01', 'target_count', 2));
select api.target_save(null, current_setting('t.p')::uuid, jsonb_build_object('category', current_setting('t.contract'), 'month', '2026-11-01', 'target_count', 3));
select set_config('t.tpl', api.appraisal_template_save(null, 'Made-up template') ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S1","title_en":"First","title_ar":"أول","weight":50,"sort":1}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S2","title_en":"Second","title_ar":"ثان","weight":50,"sort":2}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S2","code":"A9","title_en":"Second first","title_ar":"بند","weight":50,"target":10,"scoring":"ratio","sort":1}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"B1","title_en":"First first","title_ar":"بند","weight":50,"target":100,"scoring":"ratio","sort":1}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"B2","title_en":"No target","title_ar":"بند","weight":50,"scoring":"rating","rating_max":5,"sort":2}');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, '2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.b', api.vision_board()::text, true);
select test.eq(current_setting('t.b')::jsonb -> 'appraisal' -> 'id', 'null'::jsonb, 'before an appraisal is started the board says there is none');
select test.eq(current_setting('t.b')::jsonb -> 'appraisal' ->> 'cycle', '2026-27', 'and names the cycle of today');
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.ap', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'self', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.me')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, (select (n ->> 'id')::uuid from jsonb_array_elements(api.appraisal_get(current_setting('t.ap')::uuid) -> 'self' -> 'nodes') n where n ->> 'code' = 'B1'), '{"self_value":62}');
select set_config('t.item', (select n ->> 'id' from jsonb_array_elements(api.appraisal_get(current_setting('t.ap')::uuid) -> 'self' -> 'nodes') n where n ->> 'code' = 'B1'), true);
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'manager_review', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.item')::uuid, '{"manager_value":11}');

select test.as_person(current_setting('t.me')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix with evidence", "happened_on": "2026-11-12"}', '[{"system": "booking", "value": "MADE-UP-1"}]');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix with none", "happened_on": "2026-11-20"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix of spring", "happened_on": "2026-02-10"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix with no day"}');
select api.task_create('{"title": "Made-up open", "work_type": "internal"}');
select api.task_create('{"title": "Made-up due", "work_type": "internal", "due_on": "2026-11-25"}');
select set_config('t.done', api.task_create('{"title": "Made-up done", "work_type": "internal"}') ->> 'id', true);
select api.task_status_set(current_setting('t.done')::uuid, 'done');
select test.as_person(current_setting('t.mate')::uuid);
select api.achievement_log('{"category": "CONTRACT", "title": "Made-up deal of a colleague", "happened_on": "2026-11-15"}');
select api.task_create('{"title": "Made-up task of a colleague", "work_type": "internal"}');
select test.as_person(current_setting('t.other')::uuid);
select api.task_create('{"title": "Made-up task elsewhere", "work_type": "internal"}');

-- ---------------------------------------------------------------- the reader's own column
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.b', api.vision_board()::text, true);
select test.eq(current_setting('t.b')::jsonb -> 'appraisal' ->> 'step', 'manager_review', 'the board says the appraisal''s step');
select test.eq((select jsonb_agg(k ->> 'title_en' order by o) from jsonb_array_elements(current_setting('t.b')::jsonb -> 'appraisal' -> 'kpis') with ordinality x(k, o)),
  '["First first", "Second first"]'::jsonb, 'personal KPIs are the items with a target, in the template''s order');
select test.eq((current_setting('t.b')::jsonb -> 'appraisal' -> 'kpis' -> 0 ->> 'actual')::numeric, 62::numeric, 'with the person''s own figure, never the manager''s');
select test.eq((current_setting('t.b')::jsonb -> 'appraisal' -> 'kpis' -> 0 ->> 'pct')::numeric, 62::numeric, 'and its percentage');
select test.eq(current_setting('t.b')::jsonb -> 'appraisal' -> 'kpis' -> 1 -> 'pct', 'null'::jsonb, 'an item with no figure yet has no percentage');
select test.eq((current_setting('t.b')::jsonb -> 'appraisal' ->> 'counted')::int, 1, 'evidence counted in the cycle');
select test.eq((current_setting('t.b')::jsonb -> 'appraisal' ->> 'not_counted')::int, 2, 'and not counted: no evidence, no date');

-- ---------------------------------------------------------------- their work
select test.eq(current_setting('t.b')::jsonb -> 'tasks', '{"allowed": true, "open": 2, "due_today": 1, "done_month": 1}'::jsonb, 'their tasks: open, due today, done this month');
select test.eq((current_setting('t.b')::jsonb -> 'achievements' ->> 'total')::int, 3, 'their dated achievements of the year');
select test.eq(current_setting('t.b')::jsonb -> 'achievements' -> 'rows' -> 0 ->> 'title', 'Made-up fix with none', 'the newest first');

-- ---------------------------------------------------------------- their department
select test.eq(current_setting('t.b')::jsonb -> 'plan' ->> 'status', 'draft', 'the plan of the year and its status');
select test.eq((current_setting('t.b')::jsonb -> 'pace' ->> 'total')::int, 0, 'a draft plan has no KPI in pace');
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_set_status(current_setting('t.p')::uuid, 'active', (api.plan(current_setting('t.p')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.b', api.vision_board()::text, true);
select test.eq((current_setting('t.b')::jsonb -> 'pace' ->> 'total')::int, 2, 'a plan in force has its KPIs in pace');
select test.eq((select jsonb_agg(r -> 'pace' order by r ->> 'id') from jsonb_array_elements(current_setting('t.b')::jsonb -> 'pace' -> 'rows') r),
  (select jsonb_agg(r -> 'pace' order by r ->> 'id') from jsonb_array_elements(api.kpi_pace() -> 'rows') r), 'at the same pace as Reports → KPI pace');
select test.eq((current_setting('t.b')::jsonb -> 'pace' ->> 'on_track')::int, (api.kpi_pace() -> 'counts' ->> 'on_track')::int, 'and the same count on track');
select test.eq((current_setting('t.b')::jsonb -> 'year' ->> 'achievements')::int, 4, 'the department''s dated achievements of the year');
select test.eq(current_setting('t.b')::jsonb -> 'year' -> 'tasks', '{"open": 3, "done_month": 1}'::jsonb, 'its open and done tasks, and none of another department');
select test.as_person(current_setting('t.other')::uuid);
select test.eq((api.vision_board() -> 'pace' ->> 'total')::int, 0, 'a person of another department does not read this one''s KPIs');

-- ---------------------------------------------------------------- an admin changes the board
select test.as_person(current_setting('t.me')::uuid);
select test.raises($$select api.setting_set('vision.board', null, '[]'::jsonb, null, 'Made up')$$, '42501', 'a member may not change the board');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.vision_board() ->> 'can_edit')::boolean, true, 'an admin may');
select api.setting_set('vision.board', null, '[
  {"type": "my_tasks", "title_en": "Above any column", "title_ar": "أعلى", "rows": 5, "shown": true},
  {"type": "column_plain", "title_en": "Mine", "title_ar": "لي", "rows": 5, "shown": true},
  {"type": "latest_achievements", "title_en": "The last one", "title_ar": "الأخير", "rows": 1, "shown": true},
  {"type": "evidence", "title_en": "Hidden block", "title_ar": "مخفي", "rows": 5, "shown": false},
  {"type": "column_department", "title_en": "Hidden column", "title_ar": "مخفي", "rows": 5, "shown": false},
  {"type": "kpi_pace", "title_en": "Pace", "title_ar": "وتيرة", "rows": 5, "shown": true}
]'::jsonb, null, 'Made up: another board');
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.b', api.vision_board()::text, true);
select test.eq((select jsonb_agg(c ->> 'title_en') from jsonb_array_elements(current_setting('t.b')::jsonb -> 'columns') c), '["Mine"]'::jsonb, 'a hidden column is not on the board, and a new one is');
select test.eq((select jsonb_agg(b ->> 'title_en' order by o) from jsonb_array_elements(current_setting('t.b')::jsonb -> 'columns' -> 0 -> 'blocks') with ordinality x(b, o)),
  '["Above any column", "The last one"]'::jsonb, 'a hidden block is left out, and a block above the first column joins it');
select test.eq(jsonb_array_length(current_setting('t.b')::jsonb -> 'achievements' -> 'rows'), 1, 'a list holds as many lines as its row says');
select test.eq(current_setting('t.b')::jsonb -> 'pace', 'null'::jsonb, 'what no shown block asks for is not read or sent');
select test.eq(current_setting('t.b')::jsonb -> 'appraisal', 'null'::jsonb, 'the appraisal neither');

-- a department may keep its own board
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('vision.board', test.department('test_elsewhere'), '[{"type": "column_work", "title_en": "Elsewhere", "title_ar": "هناك", "rows": 5, "shown": true}]'::jsonb, null, 'Made up: its own');
select test.as_person(current_setting('t.other')::uuid);
select test.eq(api.vision_board() -> 'columns' -> 0 ->> 'title_en', 'Elsewhere', 'a department''s own board is what its people see');
select test.as_person(current_setting('t.me')::uuid);
select test.eq(api.vision_board() -> 'columns' -> 0 ->> 'title_en', 'Mine', 'and nobody else');

-- a reader with no level on Tasks or Achievements still opens the board, and those blocks are refused
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('vision.board', null, current_setting('t.start')::jsonb, null, 'Made up: back to the start');
select api.access_set_person_level(current_setting('t.viewer')::uuid, 'tasks', 'none', 'Made up: no tasks');
select api.access_set_person_level(current_setting('t.viewer')::uuid, 'kpis', 'none', 'Made up: no achievements');
select test.as_person(current_setting('t.viewer')::uuid);
select set_config('t.b', api.vision_board()::text, true);
select test.eq(current_setting('t.b')::jsonb -> 'tasks', '{"allowed": false}'::jsonb, 'tasks are refused to a reader who may not open Tasks');
select test.eq(current_setting('t.b')::jsonb -> 'pace', '{"allowed": false}'::jsonb, 'KPI pace to one who may not open Achievements');
select test.eq(current_setting('t.b')::jsonb -> 'year', '{"allowed": false, "achievements": null, "tasks": null}'::jsonb, 'and the department''s year to one who may open neither');
