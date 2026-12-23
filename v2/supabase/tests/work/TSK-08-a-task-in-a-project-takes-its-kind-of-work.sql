-- TSK-08 — a task added to a project takes the project's own kind of work when none is sent (V724): quick add sends the
-- project and no kind, and a task on an internal project was refused. A kind that is sent is still judged, and a task in
-- no project is as before. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-task-in-an-internal-project-is-client-work.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_desk', 'Test Desk', 'فريق الاختبار');
update core.person set team_id = (select id from core.team where code = 'test_desk') where department_id = test.department('commercial');
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select set_config('t.in', api.project_save(null, '{"name": "Made-up move", "work_type": "internal"}'::jsonb) ->> 'id', true);
select set_config('t.cl', api.project_save(null, jsonb_build_object('name', 'Made-up renewal', 'work_type', 'client',
  'partner_id', current_setting('t.p'))) ->> 'id', true);
create function pg_temp.add(p_key text, p_values jsonb) returns text language sql as $$
  select set_config(p_key, api.task_create(p_values || '{"title": "Made-up task"}') ->> 'id', true) $$;
create function pg_temp.kind(p_key text) returns text language sql as $$
  select api.task(current_setting(p_key)::uuid) ->> 'work_type' $$;
select pg_temp.add('t.k1', jsonb_build_object('project_id', current_setting('t.in')));
select pg_temp.add('t.k2', jsonb_build_object('project_id', current_setting('t.cl')));
select pg_temp.add('t.k3', '{}');
select pg_temp.add('t.k4', jsonb_build_object('partner_id', current_setting('t.p')));
select test.eq(pg_temp.kind('t.k1'), 'internal', 'a task added to an internal project is internal');
select test.eq(pg_temp.kind('t.k2'), 'client', 'and one added to a client project is client work');
select test.eq(pg_temp.kind('t.k3'), 'internal', 'a task in no project is as before: internal');
select test.eq(pg_temp.kind('t.k4'), 'client', 'and client work with a partner');
select test.raises(format('select api.task_create(%L)', jsonb_build_object('title', 'Made up', 'work_type', 'client',
  'project_id', current_setting('t.in'))), 'P0001', 'a kind that is sent and is not the project''s is still refused',
  'task.work_type_not_projects');
