-- MOD-01 — one on/off switch per module (V513, V847 to V849; tracker row 32). Only an admin switches, with a reason to
-- switch off; off closes the module's pages to everyone, admins too, and nothing else; its records are seen, changed,
-- searched, notified and restored by nobody, and not one of them is touched; its nightly jobs wait; on again, all of it
-- is as it was. The core has no switch. Undo of the switch works. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-switched-off-module-still-opens.sql,
-- an-admin-sees-into-a-switched-off-module.sql, a-note-is-changed-with-my-day-off.sql,
-- a-next-step-renames-a-task-with-tasks-off.sql, a-signed-tender-logs-with-achievements-off.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.m', test.person('Test Member', 'member')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_mod', 'Test Module Team', 'فريق الاختبار');
update core.person set team_id = (select id from core.team where code = 'test_mod')
where id in (current_setting('t.m')::uuid, current_setting('t.head')::uuid);

-- ================================================================ who switches, and what has a switch
select test.as_person(current_setting('t.head')::uuid);
select test.raises($$select api.module_set('tasks', false, 'Made up')$$, '42501', 'a head switches nothing',
  'access.needs_level');
select test.raises('select api.modules()', '42501', 'nor reads the switches', 'access.needs_level');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(api.modules()) x
                where (x ->> 'on')::boolean), 11, 'eleven modules have a switch, and all start on');
select test.eq((select x -> 'pages' from pg_catalog.jsonb_array_elements(api.modules()) x where x ->> 'key' = 'appraisal'),
  '["appraisal", "career"]'::jsonb, 'the Career view goes with Appraisal');
select test.raises(format('select api.module_set(%L, false, %L)', k, 'Made up'), 'P0002', k || ' has no switch',
  'module.no_switch') from unnest(array['partners', 'org', 'settings', 'career', 'nothing']) k;
select test.raises($$select api.module_set('tasks', false, ' ')$$, 'P0001', 'switching off needs a reason',
  'common.reason_required');

-- ================================================================ every module: its own pages close to all, no other does
select test.as_owner();
create function pg_temp.levels(p_person uuid) returns jsonb language sql as $$
  select jsonb_object_agg(pg.key, authz.level_of(p_person, pg.key)) from core.page pg where pg.active $$;
do $$
declare
  m text;
  who uuid;
  before jsonb;
  after jsonb;
  k text;
begin
  for m in select distinct core.switch_of(pg.module) from core.page pg
           where pg.active and pg.key not like 'settings.%' and core.switch_of(pg.module) is not null loop
    foreach who in array array[current_setting('t.admin')::uuid, current_setting('t.head')::uuid, current_setting('t.m')::uuid] loop
      perform test.as_owner();
      before := pg_temp.levels(who);
      perform test.as_person(current_setting('t.admin')::uuid);
      perform api.module_set(m, false, 'Made up');
      perform test.as_owner();
      after := pg_temp.levels(who);
      for k in select pg.key from core.page pg where pg.active loop
        if k not like 'settings.%' and core.switch_of((select pg.module from core.page pg where pg.key = k)) = m then
          perform test.eq(after ->> k, 'none', m || ' off closes ' || k);
        else
          perform test.eq(after ->> k, before ->> k, m || ' off leaves ' || k);
        end if;
      end loop;
      perform test.as_person(current_setting('t.admin')::uuid);
      perform api.module_set(m, true);
      perform test.as_owner();
      perform test.eq(pg_temp.levels(who), before, m || ' on again opens as before');
    end loop;
  end loop;
end $$;

-- ================================================================ Tasks: the records, the doors, the bell, the jobs
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.task', api.task_create(jsonb_build_object('title', 'Made-up quernstone task',
  'owner_id', current_setting('t.m'), 'due_on', core.riyadh_today())) ->> 'id', true);
select test.as_person(current_setting('t.m')::uuid);
select set_config('t.r', api.task_update(current_setting('t.task')::uuid, '{"title": "Made-up quernstone task 2"}',
  1) ->> 'request_id', true);
select test.eq(jsonb_array_length(api.search('quernstone') -> 'tasks'), 1, 'found while on');
select test.eq(jsonb_array_length(api.my_day() -> 'tasks'), 1, 'on My day while on');
select set_config('t.unread', api.notifications_unread()::text, true);
select test.ok(current_setting('t.unread')::int >= 1, 'the member was told of the task');
select test.as_owner();
select set_config('t.kept', (select jsonb_agg(to_jsonb(t) order by t.id) from work.task t)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.off', api.module_set('tasks', false, 'Made up: not yet') ->> 'request_id', true);
select test.eq(api.module_set('tasks', false, 'again') -> 'request_id', 'null'::jsonb, 'off twice is one change');
select test.eq(api.me() -> 'modules_off', '["tasks"]'::jsonb, 'the browser is told');
select test.raises($$select api.task_create('{"title": "Made up"}')$$, '42501', 'no new task, not by an admin',
  'module.switched_off');
select test.raises(format('select api.undo(%L)', current_setting('t.r')), '42501',
  'an admin undoes nothing in it while it is off');
select test.as_owner();
select test.ok(not authz.can_see_as(current_setting('t.admin')::uuid, 'work.task', current_setting('t.task')::uuid)
           and not authz.can_see_as(current_setting('t.m')::uuid, 'work.task', current_setting('t.task')::uuid),
  'its records are seen by no admin and no owner');
select test.eq(authz.can_see_among(current_setting('t.admin')::uuid, 'work.task',
  array[current_setting('t.task')::uuid]), '{}'::uuid[], 'nor many at once');
select test.ok(not authz.can_of(current_setting('t.head')::uuid, 'tasks.assign'), 'its extra rights rest');
select test.eq(work.generate_recurring() + work.make_renewal_tasks(), 0, 'no task is made at night');
select test.as_person(current_setting('t.m')::uuid);
select test.eq(jsonb_array_length(api.search('quernstone') -> 'tasks'), 0, 'not found while off');
select test.eq(jsonb_array_length(api.my_day() -> 'tasks'), 0, 'not on My day while off');
select test.eq(api.my_day() -> 'three', 'null'::jsonb, 'nor its three');
select test.eq((api.weekly_review() -> 'next' ->> 'total')::int + (api.weekly_review() -> 'done' ->> 'total')::int, 0,
  'nor in the weekly review');
select test.eq(api.notifications_unread(), 0, 'its notifications are not counted');
select test.eq(jsonb_array_length(api.notifications() -> 'rows'), 0, 'nor listed');
select test.as_owner();
select test.eq((select jsonb_agg(to_jsonb(t) order by t.id) from work.task t)::text, current_setting('t.kept'),
  'not one task was touched');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.undo(%L)', current_setting('t.off')), 'Undo of the switch opens it again');
select test.as_person(current_setting('t.m')::uuid);
select test.eq(jsonb_array_length(api.my_day() -> 'tasks'), 1, 'back on My day');
select test.eq(jsonb_array_length(api.search('quernstone') -> 'tasks'), 1, 'and in search');
select test.eq(api.notifications_unread(), current_setting('t.unread')::int, 'and in the bell');
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'and its Undo works again');

-- ================================================================ My day: its notes and reminders wait
select test.as_person(current_setting('t.m')::uuid);
select set_config('t.note', api.note_capture('meeting', '{"body": "Made-up meeting note"}') ->> 'id', true);
select set_config('t.later', api.note_capture('reminder', jsonb_build_object('body', 'Made-up later',
  'remind_at', core.clock() + interval '2 days')) ->> 'id', true);
select test.as_owner();
insert into core.reminder (person_id, text, remind_at, created_by)
values (current_setting('t.m')::uuid, 'Made-up reminder', core.clock() - interval '1 minute', current_setting('t.m')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select api.module_set('my_day', false, 'Made up');
select test.as_owner();
select set_config('t.rem', (select id::text from core.reminder where person_id = current_setting('t.m')::uuid
                            and remind_at > core.clock()), true);
select set_config('t.kept', (select jsonb_agg(to_jsonb(n) order by n.id) from my.note n)::text
                          || (select jsonb_agg(to_jsonb(r) order by r.id) from core.reminder r)::text, true);
select test.as_person(current_setting('t.m')::uuid);
select test.raises(format('select api.my_note(%L)', current_setting('t.note')), 'P0002',
  'My day off: a note is not read by its own writer');
select test.raises(format(q, current_setting('t.note')), '42501', 'My day off: refused to its owner: ' || q,
  'module.switched_off')
from unnest(array[$$select api.note_update(%L, '{"body": "x"}', 1)$$, $$select api.my_notes_remove(array[%L::uuid])$$,
                  $$select api.note_finish_meeting(%L)$$, $$select api.note_turn_into(%L, 'task')$$]) q;
select test.raises(format(q, current_setting('t.rem')), '42501', 'My day off: refused to its owner: ' || q,
  'module.switched_off')
from unnest(array[$$select api.reminder_move(%L, now() + interval '3 days')$$,
                  $$select api.reminders_remove(array[%L::uuid])$$]) q;
select test.as_owner();
select test.eq((select jsonb_agg(to_jsonb(n) order by n.id) from my.note n)::text
            || (select jsonb_agg(to_jsonb(r) order by r.id) from core.reminder r)::text, current_setting('t.kept'),
  'My day off: not one note or reminder was touched');
select test.eq(notify.send_reminders(), 0, 'no reminder rings while My day is off');
select test.as_person(current_setting('t.admin')::uuid);
select api.module_set('my_day', true);
select test.as_owner();
select test.eq(notify.send_reminders(), 1, 'and it rings when My day is on again');

-- ================================================================ Tasks off: a next step leaves its task as it was
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Switch Co',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'government',
                                                'owner_id', current_setting('t.m'))))) ->> 'id', true);
select test.as_person(current_setting('t.m')::uuid);
select set_config('t.act', api.activity_log(current_setting('t.p')::uuid, 'visit', 'visit_done', core.riyadh_today(),
  'Made-up visit', 'Made-up first step', core.riyadh_today() + 3) ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);
select api.module_set('tasks', false, 'Made up');
select test.as_person(current_setting('t.m')::uuid);
select set_config('t.r', api.note_edit(current_setting('t.act')::uuid, jsonb_build_object('next_step', 'Made-up second step',
  'next_step_on', core.riyadh_today() + 5), 1) ->> 'request_id', true);
select test.as_owner();
select test.eq((select t.title || ' ' || t.due_on from work.task t join core.note n on n.next_step_task_id = t.id
                where n.id = current_setting('t.act')::uuid), 'Made-up first step ' || (core.riyadh_today() + 3),
  'Tasks off: a next step changes no task');
select test.as_person(current_setting('t.m')::uuid);
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'Tasks off: and that edit can be undone');
select test.as_person(current_setting('t.admin')::uuid);
select api.module_set('tasks', true);

-- ================================================================ Achievements off: a signed tender logs none
select test.as_owner();
select perf.plans_open_missing(array[extract(year from core.riyadh_today())::int]);
select test.as_person(current_setting('t.m')::uuid);
select set_config('t.tender', api.tender_save(null, jsonb_build_object('title', 'Made-up tender', 'partner_id',
  current_setting('t.p'), 'source', 'tender_portal', 'value_sar', 300000)) ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);
select api.module_set('perf', false, 'Made up');
select test.as_person(current_setting('t.m')::uuid);
select set_config('t.move', api.pipeline_move('tender', current_setting('t.tender')::uuid, 'signed', null,
  '{"awarded_value_sar": 280000}')::text, true);
select test.eq(current_setting('t.move')::jsonb -> 'achievement', 'null'::jsonb,
  'Achievements off: Signed logs no achievement');
select test.as_owner();
select test.eq((select count(*)::int from perf.achievement where tender_id = current_setting('t.tender')::uuid), 0,
  'Achievements off: and none is hidden behind it');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.undo(%L)', current_setting('t.move')::jsonb ->> 'request_id'),
  'Achievements off: the move can be undone');
select api.module_set('perf', true);
select test.as_person(current_setting('t.m')::uuid);
select test.ok(api.pipeline_move('tender', current_setting('t.tender')::uuid, 'signed', null,
  '{"awarded_value_sar": 280000}') -> 'achievement' ->> 'number' like 'ACH-%', 'on again, Signed logs it as before');

-- ================================================================ the log says it
select test.as_owner();
select test.ok(exists (select 1 from audit.request where label_key = 'module.switched_off' and reason = 'Made up: not yet'),
  'switching off is logged with its reason');
