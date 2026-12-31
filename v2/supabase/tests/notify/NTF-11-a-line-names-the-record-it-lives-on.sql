-- NTF-11 — every line of the bell names a record and opens it (V858). A task added to an organisation's work, and
-- finished, reaches the one Responsible for the organisation as that task: its number and title, its page, and what
-- changed. A remark on the organisation reads by the organisation, a person added to a project by the project. Somebody
-- who may no longer see the record gets no name and no page. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-bell-line-on-a-note-names-nothing.sql,
-- supabase/tests/sabotage/the-bell-names-where-a-row-lives-to-anyone.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_bell11', 'Test Bell Eleven', 'فريق الجرس الحادي عشر');
select set_config('t.am', test.person('Test Bell Lead', 'member')::text, true);
select set_config('t.mate', test.person('Test Bell Mate', 'member')::text, true);
select set_config('t.team', (select id from core.team where code = 'test_bell11')::text, true);
update core.person set team_id = current_setting('t.team')::uuid
where id in (current_setting('t.am')::uuid, current_setting('t.mate')::uuid);

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Eleven Co',
  'trade_name_ar', 'شركة أحد عشر المختلقة',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.am')))))
  ->> 'id', true);
-- a task of that organisation, Responsible: the admin; then finished
select set_config('t.added', api.task_create(jsonb_build_object('title', 'Made-up visa list', 'work_type', 'client',
  'partner_id', current_setting('t.p'), 'owner_id', current_setting('t.admin'), 'team_id', current_setting('t.team'),
  'due_on', (core.riyadh_today() + 5)::text))::text, true);
select set_config('t.done', api.task_status_set((current_setting('t.added')::jsonb ->> 'id')::uuid, 'done')::text, true);
-- a remark on the organisation, and somebody added to a project of the member's
select set_config('t.note', api.note_add('partner', current_setting('t.p')::uuid, 'comment', 'Made-up remark')::text, true);
select set_config('t.prj', api.project_save(null, jsonb_build_object('name', 'Made-up launch', 'work_type', 'internal',
  'owner_id', current_setting('t.am')))::text, true);
select set_config('t.put', api.project_member_set((current_setting('t.prj')::jsonb ->> 'id')::uuid,
  current_setting('t.mate')::uuid, true)::text, true);

-- the row of the project, told to somebody who may not see it
select test.as_owner();
select set_config('t.far', test.person('Test Far Eleven', 'member', 'test_other_dept')::text, true);
select test.ok(not authz.can_see_as(current_setting('t.far')::uuid, 'work.project',
  (current_setting('t.prj')::jsonb ->> 'id')::uuid), 'somebody outside may not see the project');
select test.eq(notify.lives_on('changed_by_other', (current_setting('t.put')::jsonb ->> 'request_id')::uuid,
    'work.project_member', (select m.id from work.project_member m
                            where m.project_id = (current_setting('t.prj')::jsonb ->> 'id')::uuid
                              and m.person_id = current_setting('t.mate')::uuid),
    current_setting('t.far')::uuid), '{}'::jsonb, 'and gets neither its name nor its page');

select test.as_person(current_setting('t.am')::uuid);
select set_config('t.l', (select x::text from jsonb_array_elements(api.notifications() -> 'rows') x
  where x ->> 'request_id' = current_setting('t.added')::jsonb ->> 'request_id'), true);
select test.eq(current_setting('t.l')::jsonb ->> 'title',
  (current_setting('t.added')::jsonb ->> 'number') || ' · Made-up visa list', 'a task added to my organisation is named');
select test.eq(current_setting('t.l')::jsonb -> 'home',
  jsonb_build_object('entity', 'task', 'id', current_setting('t.added')::jsonb ->> 'id'), 'and the line opens it');
select test.eq(current_setting('t.l')::jsonb -> 'change', '{"entity": "task", "action": "insert"}'::jsonb,
  'and says it was added');
select set_config('t.l', (select x::text from jsonb_array_elements(api.notifications() -> 'rows') x
  where x ->> 'request_id' = current_setting('t.done')::jsonb ->> 'request_id'), true);
select test.eq(current_setting('t.l')::jsonb ->> 'title',
  (current_setting('t.added')::jsonb ->> 'number') || ' · Made-up visa list', 'a task finished there is named too');
select test.ok(current_setting('t.l')::jsonb -> 'fields' ? 'status_id', 'with what changed on it');
select set_config('t.l', (select x::text from jsonb_array_elements(api.notifications() -> 'rows') x
  where x ->> 'request_id' = current_setting('t.note')::jsonb ->> 'request_id'), true);
select test.eq(jsonb_build_array(current_setting('t.l')::jsonb -> 'title', current_setting('t.l')::jsonb -> 'title_ar',
    current_setting('t.l')::jsonb -> 'home', current_setting('t.l')::jsonb -> 'change'),
  jsonb_build_array('Made Up Eleven Co', 'شركة أحد عشر المختلقة',
    jsonb_build_object('entity', 'partner', 'id', current_setting('t.p')), '{"entity": "note", "action": "insert"}'::jsonb),
  'a remark reads by its organisation');
select set_config('t.l', (select x::text from jsonb_array_elements(api.notifications() -> 'rows') x
  where x ->> 'request_id' = current_setting('t.put')::jsonb ->> 'request_id'), true);
select test.ok(current_setting('t.l')::jsonb ->> 'title' like 'PRJ-% · Made-up launch', 'a person added to a project names the project');
select test.eq(current_setting('t.l')::jsonb -> 'home' ->> 'entity', 'project', 'and opens it');

-- a change to a member's achievement, and its Undo: both read by its number and title
select test.as_owner();
insert into perf.plan (department_id, year, name)
select test.department('commercial'), extract(year from core.riyadh_today())::int, 'Made-up plan'
where not exists (select 1 from perf.plan p where p.department_id = test.department('commercial')
                    and p.year = extract(year from core.riyadh_today())::int and p.deleted_at is null);
select test.ok(perf.categories_seed((select p.id from perf.plan p where p.department_id = test.department('commercial')
  and p.year = extract(year from core.riyadh_today())::int and p.deleted_at is null)) is not null, 'its categories');
insert into perf.achievement (plan_id, department_id, category_id, number, title, happened_on, owner_id, draft)
select c.plan_id, test.department('commercial'), c.id, 'ACH-2026-9911', 'Made-up saving', core.riyadh_today(),
       current_setting('t.am')::uuid, false
from perf.achievement_category c join perf.plan p on p.id = c.plan_id
where p.department_id = test.department('commercial') and p.year = extract(year from core.riyadh_today())::int
  and p.deleted_at is null and c.code = 'PROBLEM' and c.deleted_at is null;
select test.eq(notify.entity_title('perf.achievement', (select a.id from perf.achievement a where a.number = 'ACH-2026-9911'),
  current_setting('t.am')::uuid) ->> 'title', 'ACH-2026-9911 · Made-up saving', 'an achievement reads by its number and title');
