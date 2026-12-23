-- PRJ-04 — one project's page in one read (V709): progress is the tasks done of its tasks with the cancelled left out; its
-- people, its Pipeline card (one of its own partner's), its added columns and sections, and what happened on it.
-- Every value is made up.
-- Sabotages: supabase/tests/sabotage/cancelled-tasks-count-in-progress.sql,
--            supabase/tests/sabotage/a-project-takes-another-partners-card.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.on', test.person('Test Added', 'member')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_desk', 'Test Desk', 'فريق الاختبار');
update core.person set team_id = (select id from core.team where code = 'test_desk') where department_id = test.department('commercial');
select test.as_person(current_setting('t.admin')::uuid);
select api.project_layout_save(jsonb_build_object(
  'columns', (api.projects_screen() -> 'layout' -> 'columns') || '[{"name_en": "Travellers", "name_ar": "المسافرون", "kind": "number", "shown": true}]',
  'sections', (api.projects_screen() -> 'layout' -> 'sections') || '[{"name_en": "Visas", "name_ar": "التأشيرات", "shown": true}]'));

select test.as_person(current_setting('t.head')::uuid);
create function pg_temp.partner(p text) returns text language sql as $$
  select api.partner_create(jsonb_build_object('trade_name_en', p,
    'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id' $$;
create function pg_temp.card(p_partner text, p_title text) returns text language sql as $$
  select 'deal:' || (api.pipeline_card_save('corporate', null, jsonb_build_object('title', p_title, 'partner_id', p_partner,
    'source', 'referral')) ->> 'id') $$;
select set_config('t.p', pg_temp.partner('Made Up Trading'), true);
select set_config('t.q', pg_temp.partner('Made Up Other'), true);
select set_config('t.card', pg_temp.card(current_setting('t.p'), 'Made-up renewal'), true);
select set_config('t.other', pg_temp.card(current_setting('t.q'), 'Made-up other deal'), true);

select test.raises(format('select api.project_save(null, %L)', jsonb_build_object('name', 'Made up', 'partner_id', current_setting('t.p'),
  'card', current_setting('t.other'))), 'P0001', 'the card is one of its own partner''s', 'project.card_of_other_partner');
select test.raises(format('select api.project_save(null, %L)', jsonb_build_object('name', 'Made up', 'partner_id', current_setting('t.p'),
  'columns', jsonb_build_object('travellers', 'many'))), 'P0001', 'a number column holds a number', 'project.column_value_invalid');
select test.raises(format('select api.project_save(null, %L)', jsonb_build_object('name', 'Made up', 'partner_id', current_setting('t.p'),
  'value_sar', '-1')), 'P0001', 'a value is not below zero', 'project.value_invalid');
select set_config('t.prj', api.project_save(null, jsonb_build_object('name', 'Made-up 2027 renewal', 'partner_id', current_setting('t.p'),
  'card', current_setting('t.card'), 'value_sar', '1200.50', 'columns', '{"travellers": "40"}'::jsonb, 'sections', '{"visas": "Made up: two to renew"}'::jsonb)) ->> 'id', true);
create function pg_temp.prj() returns jsonb language sql as $$ select api.project(current_setting('t.prj')::uuid) $$;
select test.eq(pg_temp.prj() -> 'card' ->> 'title', 'Made-up renewal', 'its card');
select test.eq(pg_temp.prj() ->> 'partner_en', 'Made Up Trading', 'its partner by name');
select test.eq(pg_temp.prj() -> 'columns', '{"travellers": "40.00"}'::jsonb, 'its added column');
select test.eq(pg_temp.prj() -> 'sections', '{"visas": "Made up: two to renew"}'::jsonb, 'its added section');
select test.eq((pg_temp.prj() ->> 'value_sar')::numeric, 1200.50, 'and its value');

create function pg_temp.task(p text) returns uuid language sql as $$
  select (api.task_create(jsonb_build_object('title', p, 'project_id', current_setting('t.prj'))) ->> 'id')::uuid $$;
select set_config('t.t1', pg_temp.task('Made-up first')::text, true);
select set_config('t.t2', pg_temp.task('Made-up second')::text, true);
select set_config('t.t3', pg_temp.task('Made-up dropped')::text, true);
select api.task_status_set(current_setting('t.t1')::uuid, 'done');
select api.task_status_set(current_setting('t.t3')::uuid, 'cancelled', null, 'made up: not needed');
select test.eq((pg_temp.prj() ->> 'tasks_done') || ' of ' || (pg_temp.prj() ->> 'tasks_total'), '1 of 2',
  'progress leaves the cancelled task out');
select test.eq(jsonb_array_length(pg_temp.prj() -> 'tasks'), 2, 'and so does the list of its tasks');

select api.project_member_set(current_setting('t.prj')::uuid, current_setting('t.on')::uuid, true);
select test.eq(pg_temp.prj() -> 'people', jsonb_build_array(
  jsonb_build_object('id', current_setting('t.head'), 'part', 'responsible'),
  jsonb_build_object('id', current_setting('t.on'), 'part', 'member')), 'its responsible first, then its people');
select api.project_save(current_setting('t.prj')::uuid, '{"status": "on_hold"}', (pg_temp.prj() ->> 'version')::int);
select test.eq((select jsonb_agg(distinct a ->> 'kind') from jsonb_array_elements(pg_temp.prj() -> 'activity') a),
  '["created", "person", "status", "task_done"]'::jsonb, 'what happened on it');
select test.eq((select a ->> 'what_en' from jsonb_array_elements(pg_temp.prj() -> 'activity') a where a ->> 'kind' = 'status'), 'On hold',
  'the status it was moved to');
select api.project_save(current_setting('t.prj')::uuid, '{"sections": {"visas": ""}}', (pg_temp.prj() ->> 'version')::int);
select test.eq(pg_temp.prj() -> 'sections', '{}'::jsonb, 'an emptied section holds nothing');
