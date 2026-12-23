-- OVW-02 — What the Overview's blocks read (Landing 78, V712 to V714). Today counts the reader's tasks, or the
-- department's in the Team view; what waits on me is only what is mine to do now, with a date only where one is kept; a
-- quarter's KPI is its three months, judged by each month's own working days; my KPIs run 1 April to 31 March; a board's
-- conversion is the share of the cards that stood in one stage and reached the next or beyond. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-overviews-today-counts-a-colleagues-tasks.sql,
--            someone-elses-question-waits-on-me.sql, a-quarters-pace-ignores-its-months.sql,
--            a-hidden-kpi-shows-on-the-overview.sql, a-lost-card-counts-as-converted.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select set_config('t.b', test.person('Test Member B', 'member')::text, true);
select set_config('t.other', test.person('Test Elsewhere', 'manager', 'test_elsewhere')::text, true);
select test.as_owner();
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_overview', 'Test Overview Desk', 'فريق النظرة');
update core.person set team_id = (select id from core.team where code = 'test_overview'), manager_id = current_setting('t.mgr')::uuid
where id in (current_setting('t.a')::uuid, current_setting('t.b')::uuid);
update core.person set team_id = (select id from core.team where code = 'test_overview') where id = current_setting('t.mgr')::uuid;

-- ---------------------------------------------------------------- today
select test.as_person(current_setting('t.a')::uuid);
select set_config('t.t1', api.task_create('{"title": "Made-up due today", "work_type": "internal", "due_on": "2026-11-25"}') ->> 'id', true);
select set_config('t.t2', api.task_create('{"title": "Made-up later", "work_type": "internal", "due_on": "2026-12-20"}') ->> 'id', true);
select set_config('t.t3', api.task_create('{"title": "Made-up finished", "work_type": "internal", "due_on": "2026-11-25"}') ->> 'id', true);
select api.task_status_set(current_setting('t.t3')::uuid, 'done');
select test.as_person(current_setting('t.b')::uuid);
select set_config('t.t4', api.task_create('{"title": "Made-up of a colleague", "work_type": "internal", "due_on": "2026-11-25"}') ->> 'id', true);
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.overview_today('me') - 'rows', '{"due_today": 1, "overdue": 0, "open": 2, "done_today": 1}'::jsonb,
  'my day: one due, two open, one done today');
select test.eq((select jsonb_agg(r ->> 'title') from jsonb_array_elements(api.overview_today('me') -> 'rows') r),
  '["Made-up due today"]'::jsonb, 'and the list holds what is due');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq((api.overview_today('team') ->> 'due_today')::int, 2, 'the Team view counts the department');
select test.eq(jsonb_array_length(api.overview_today('team', 1) -> 'rows'), 1, 'and lists as many as the block asks for');
select test.as_person(current_setting('t.other')::uuid);
select test.eq((api.overview_today('team') ->> 'open')::int, 0, 'another department''s manager counts none of them');
select set_config('v2.test_now', '2026-11-26 09:00:00+03', true);
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.overview_today('me') - 'rows', '{"due_today": 0, "overdue": 1, "open": 2, "done_today": 0}'::jsonb,
  'the next Riyadh day it is overdue, and yesterday''s done is no longer today''s');
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);

-- ---------------------------------------------------------------- what waits on me
select test.eq(api.overview_waits() ->> 'total', '0', 'nothing waits on a person with nothing');
select api.escalate('task', current_setting('t.t1')::uuid, null, 'Made-up: stuck');
select api.comment_add('task', current_setting('t.t1')::uuid, 'Made-up question', current_setting('t.b')::uuid);
select test.as_person(current_setting('t.b')::uuid);
select test.eq((select jsonb_agg(jsonb_build_array(r ->> 'kind', r ->> 'who_en', r ->> 'on')) from jsonb_array_elements(api.overview_waits() -> 'rows') r),
  jsonb_build_array(jsonb_build_array('question', 'Test Member A', core.riyadh_day(now()))), 'a question waits on the one it was put to, with who asked and when');
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.overview_waits() ->> 'total', '0', 'never on the one who asked');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq((select jsonb_agg(r ->> 'kind') from jsonb_array_elements(api.overview_waits() -> 'rows') r),
  '["task_raised"]'::jsonb, 'a raised task waits on the manager it was raised to');
select api.project_save(null, '{"name": "Made-up due to start", "work_type": "internal", "status": "planned", "start_on": "2026-11-24"}');
select api.project_save(null, '{"name": "Made-up for next month", "work_type": "internal", "status": "planned", "start_on": "2026-12-24"}');
select test.eq((select jsonb_agg(r ->> 'title' order by r ->> 'title') from jsonb_array_elements(api.overview_waits() -> 'rows') r where r ->> 'kind' = 'project_start'),
  '["Made-up due to start"]'::jsonb, 'a planned project waits once its start day has come, not before');

-- an appraisal waits on whoever takes its next step
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.tpl', api.appraisal_template_save(null, 'Made-up template') ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S1","title_en":"Personal","title_ar":"شخصي","weight":100}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"A","title_en":"Rating","title_ar":"تقييم","weight":100,"scoring":"rating","rating_max":5}');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, '2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);
select test.as_person(current_setting('t.mgr')::uuid);
select api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.a')::uuid);
select test.as_owner();
select set_config('t.apr', (select id::text from appraisal.appraisal), true);
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq((select r ->> 'on' is null and r ->> 'who_en' = 'Test Member A' from jsonb_array_elements(api.overview_waits(20) -> 'rows') r
  where r ->> 'kind' = 'appraisal_start'), true, 'a new appraisal waits on the evaluator, naming whose; it has no due date, so none is shown');
select api.appraisal_step_to(current_setting('t.apr')::uuid, 'self', 1);
select test.as_person(current_setting('t.a')::uuid);
select test.eq((select jsonb_agg(r ->> 'kind') from jsonb_array_elements(api.overview_waits() -> 'rows') r),
  '["appraisal_self"]'::jsonb, 'then on the person');

-- ---------------------------------------------------------------- a quarter's KPIs
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p26', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select set_config('t.problem', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'PROBLEM'), true);
select api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q4', '{"count": 10}');
select test.eq(api.overview_kpi_quarter(2026, 4) -> 'rows', '[]'::jsonb, 'a plan still in draft holds no KPI');
select api.plan_set_status(current_setting('t.p26')::uuid, 'active', (api.plan(current_setting('t.p26')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.a')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix one", "happened_on": "2026-10-05"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix two", "happened_on": "2026-11-15"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix in Q3", "happened_on": "2026-09-15"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix three", "happened_on": "2026-11-16"}');
select test.as_person(current_setting('t.mgr')::uuid);
-- 4 for October (all due), 3 for November (17 of its 21 working days, Sunday to Thursday, passed or today), 3 for December
select test.eq((select jsonb_build_object('target', r -> 'target', 'actual', r -> 'actual', 'pace', r -> 'pace', 'status', r -> 'status')
  from jsonb_array_elements(api.overview_kpi_quarter(2026, 4) -> 'rows') r),
  jsonb_build_object('target', 10, 'actual', 3, 'pace',
    (select round(100 * 3 / (4 + 3 * perf.working_days('2026-11-01', '2026-11-25')::numeric / perf.working_days('2026-11-01', '2026-11-30')))::int),
    'status', 'behind'), 'three of ten in the quarter, against October whole and November''s share');
select test.eq((api.overview_kpi_quarter(2026, 4) #>> '{counts,behind}')::int, 1, 'counted as behind');
select test.eq(api.overview_kpi_quarter(2026, 4) -> 'years', '[2024, 2025, 2026, 2027]'::jsonb, 'from the first year of the setting to next year');
select test.eq(api.overview_kpi_quarter(2024, 1) -> 'rows', '[]'::jsonb, 'a year with no plan opens, empty');
select test.eq(api.overview_kpi_quarter(2027, 1) -> 'rows', '[]'::jsonb, 'and so does next year');
select test.raises($$select api.overview_kpi_quarter(2023, 1)$$, 'P0001', 'a year before the first is refused', 'overview.period_invalid');
select test.as_person(current_setting('t.other')::uuid);
select test.eq(api.overview_kpi_quarter(2026, 4) -> 'rows', '[]'::jsonb, 'another department sees none of them');

-- ---------------------------------------------------------------- my KPIs, 1 April to 31 March
select test.as_person(current_setting('t.a')::uuid);
select test.eq((select r ->> 'target' from jsonb_array_elements(api.overview_my_kpis(2026) -> 'rows') r), '10',
  'the appraisal year 2026-27 holds the KPI''s target of its own months');
select test.eq((select r ->> 'actual' from jsonb_array_elements(api.overview_my_kpis(2026) -> 'rows') r), '0',
  'and none of mine count without evidence, as Appraisal counts them');
select test.eq(api.overview_my_kpis(2025) -> 'rows', '[]'::jsonb, 'the appraisal year before holds none');
select test.as_person(current_setting('t.admin')::uuid);
select api.kpi_hide(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, true);
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.overview_my_kpis(2026) -> 'rows', '[]'::jsonb, 'a hidden KPI leaves my KPIs');
select test.eq(api.overview_kpi_quarter(2026, 4) -> 'rows', '[]'::jsonb, 'and the quarter');

-- ---------------------------------------------------------------- a board and its conversions
select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.gov', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Ministry',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'government')))) ->> 'id', true);
select test.as_owner();
create function pg_temp.bid(title text, val int) returns uuid language sql as $$
  select (api.tender_save(null, jsonb_build_object('title', title, 'partner_id', current_setting('t.gov'),
    'source', 'tender_portal', 'value_sar', val, 'happened_on', '2026-11-01')) ->> 'id')::uuid $$;
grant execute on function pg_temp.bid(text, int) to authenticated;
select test.as_person(current_setting('t.a')::uuid);
select set_config('t.b1', pg_temp.bid('Made-up bid one', 100)::text, true);
select set_config('t.b2', pg_temp.bid('Made-up bid two', 200)::text, true);
select set_config('t.b3', pg_temp.bid('Made-up bid three', 300)::text, true);
select set_config('t.b4', pg_temp.bid('Made-up bid four', 400)::text, true);
select api.pipeline_move('tender', current_setting('t.b1')::uuid, 'submitted', '2026-11-10');
select api.pipeline_move('tender', current_setting('t.b2')::uuid, 'submitted', '2026-11-10');
select api.pipeline_move('tender', current_setting('t.b2')::uuid, 'lost', '2026-11-12', '{"lost_reason": "price"}');
select api.pipeline_move('tender', current_setting('t.b3')::uuid, 'lost', '2026-11-12', '{"lost_reason": "price"}');
select test.eq((select jsonb_build_array(m -> 'total', m -> 'value_sar', jsonb_agg(r ->> 'title' order by r ->> 'title'))
  from (select api.overview_my_pipeline() m) x, jsonb_array_elements(m -> 'rows') r group by m),
  '[2, 500, ["Made-up bid four", "Made-up bid one"]]'::jsonb, 'my pipeline is my open cards and their value, the lost ones out');
select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.f', api.overview_funnel('tender')::text, true);
select test.eq((select jsonb_object_agg(s ->> 'stage', jsonb_build_array(s -> 'count', s -> 'value_sar', s -> 'reached', s -> 'conversion'))
  from jsonb_array_elements(current_setting('t.f')::jsonb -> 'stages') s where s ->> 'stage' in ('identified', 'preparing', 'submitted', 'awarded')),
  '{"identified": [1, 400, 4, null], "preparing": [0, 0, 2, 50], "submitted": [1, 100, 2, 100], "awarded": [0, 0, 0, null]}'::jsonb,
  'four stood in the first stage and two went on (past Preparing, which they skipped), one of them lost after; losing is no step forward, and a stage nobody reached has no share to give');
select test.eq(jsonb_build_array(current_setting('t.f')::jsonb -> 'count', current_setting('t.f')::jsonb -> 'value_sar'), '[2, 500]'::jsonb, 'two cards are open, worth 500');
select test.as_person(current_setting('t.b')::uuid);
select test.eq((api.overview_my_pipeline() ->> 'total')::int, 0, 'a colleague''s cards are not mine');
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises($$select api.overview_funnel('nothing')$$, 'P0002', 'a board that is not one is refused', 'pipeline.unknown_board');

-- ---------------------------------------------------------------- projects
select set_config('t.prj', api.project_save(null, '{"name": "Made-up campaign", "work_type": "internal", "status": "active"}') ->> 'id', true);
select api.task_create(jsonb_build_object('title', 'Made-up open part', 'work_type', 'internal', 'project_id', current_setting('t.prj')));
select set_config('t.pt', api.task_create(jsonb_build_object('title', 'Made-up done part', 'work_type', 'internal',
  'project_id', current_setting('t.prj'))) ->> 'id', true);
select api.task_status_set(current_setting('t.pt')::uuid, 'done');
select test.eq((select jsonb_build_array(r -> 'tasks', r -> 'done', r -> 'pct') from jsonb_array_elements(api.overview_projects('me') -> 'rows') r
  where r ->> 'name' = 'Made-up campaign'), '[2, 1, 50]'::jsonb, 'one of two tasks done is half');
select test.as_person(current_setting('t.a')::uuid);
select test.eq((api.overview_projects('me') ->> 'total')::int, 0, 'a project someone else owns is not one of mine');
select test.as_person(current_setting('t.mgr')::uuid);
select api.project_member_set(current_setting('t.prj')::uuid, current_setting('t.a')::uuid, true);
select test.as_person(current_setting('t.a')::uuid);
select test.eq((select jsonb_agg(r ->> 'name') from jsonb_array_elements(api.overview_projects('me') -> 'rows') r), '["Made-up campaign"]'::jsonb,
  'once added to its people, it is one of mine, as the Projects page lists it (V708, V727)');
