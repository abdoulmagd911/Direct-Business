-- LEAVE-07 — a leaver's work goes only to somebody who can open it (V886; V366 for the draft reports). Tasks, action
-- items, recurring templates, projects, partners, Pipeline cards and KPIs: whoever could not open one of them is refused
-- in words, by Mark as left and by Switch off, nothing moves and nobody is told; and the window is told who can take all
-- of it. "Own" is enough where taking the work over makes it theirs. A module that is switched off asks nothing. Every
-- value is made up.
-- Sabotages: supabase/tests/sabotage/a-leavers-tasks-go-to-anyone.sql,
--            a-leavers-tasks-go-to-another-department.sql,
--            a-leavers-items-go-to-anyone.sql,
--            a-leavers-templates-go-to-anyone.sql,
--            a-leavers-projects-go-to-anyone.sql,
--            a-leavers-partners-go-to-anyone.sql,
--            a-leavers-task-partners-go-to-anyone.sql,
--            a-leavers-template-partners-go-to-anyone.sql,
--            a-leavers-cards-go-to-anyone.sql,
--            a-leavers-kpis-go-to-anyone.sql,
--            a-switched-off-module-keeps-a-leaver.sql,
--            the-hand-over-window-offers-everyone.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
create function pg_temp.id(p_key text) returns uuid language sql as $$ select current_setting('t.' || p_key)::uuid $$;
grant execute on function pg_temp.id(text) to public;
select set_config('t.' || k, test.person('Test ' || k, r, d)::text, true)
from (values ('admin', 'admin', 'commercial'), ('a', 'member', 'commercial'), ('b', 'member', 'commercial'),
             ('no_tasks', 'member', 'commercial'), ('no_projects', 'member', 'commercial'),
             ('no_partners', 'member', 'commercial'), ('no_cards', 'member', 'commercial'),
             ('no_kpis', 'member', 'commercial'), ('elsewhere', 'member', 'other'),
             ('item', 'member', 'commercial'), ('tpl', 'member', 'commercial'), ('deal', 'member', 'commercial'),
             ('about', 'member', 'commercial'), ('tplp', 'member', 'commercial')) x(k, r, d);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_desk', 'Test Desk', 'فريق الاختبار');
update core.person set team_id = (select id from core.team where code = 'test_desk')
where id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('about'));
insert into core.person_page_level (person_id, page_key, level, reason)
values (pg_temp.id('no_tasks'), 'tasks', 'none', 'made up'), (pg_temp.id('no_projects'), 'projects', 'none', 'made up'),
       (pg_temp.id('no_partners'), 'clients', 'none', 'made up'), (pg_temp.id('no_cards'), 'pipeline', 'none', 'made up'),
       (pg_temp.id('no_partners'), 'suppliers_partners', 'none', 'made up'), (pg_temp.id('no_kpis'), 'kpis', 'none', 'made up');

-- what the leaver holds: one of each
create function pg_temp.partner(p_name text, p_owner text) returns text language sql as $$
  select api.partner_create(jsonb_build_object('trade_name_en', p_name, 'sides', jsonb_build_array(jsonb_strip_nulls(
    jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', p_owner))))) ->> 'id' $$;
create function pg_temp.deal(p_owner text) returns text language sql as $$
  select api.pipeline_card_save('corporate', null, jsonb_build_object('title', 'Made-up deal', 'source', 'referral',
    'partner_id', current_setting('t.p0'), 'owner_id', p_owner)) ->> 'id' $$;
grant execute on function pg_temp.partner(text, text), pg_temp.deal(text) to public;
select test.as_person(pg_temp.id('admin'));
select set_config('t.p0', pg_temp.partner('Made Up Trading', null), true);
select pg_temp.partner('Made Up Leaving Co', current_setting('t.a'));
select pg_temp.deal(current_setting('t.a'));
select pg_temp.deal(current_setting('t.deal'));
select set_config('t.plan', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select api.kpi_responsible_set(pg_temp.id('plan'),
  (select (x ->> 'id')::uuid from jsonb_array_elements(api.achievement_categories(pg_temp.id('plan'))) x limit 1), pg_temp.id('a'));
select test.as_person(pg_temp.id('a'));
select set_config('t.t', api.task_create(jsonb_build_object('title', 'Made-up open task')) ->> 'id', true);
select set_config('t.prj', api.project_save(null, jsonb_build_object('name', 'Made-up project', 'work_type', 'internal')) ->> 'id', true);
-- and the other leavers, one thing each: an item on a task of b, a task about a partner, a template (and a deal, above)
select test.as_person(pg_temp.id('b'));
select set_config('t.bt', api.task_create(jsonb_build_object('title', 'Made-up task of b')) ->> 'id', true);
select test.as_owner();
insert into work.action_item (task_id, text, owner_id, sort) values (pg_temp.id('bt'), 'Made-up item', pg_temp.id('item'), 1);
select test.as_person(pg_temp.id('about'));
select api.task_create(jsonb_build_object('title', 'Made-up task about a partner', 'work_type', 'client', 'partner_id', current_setting('t.p0'), 'owner_id', current_setting('t.about')));
select test.as_person(pg_temp.id('admin'));
select api.task_template_save(null, jsonb_build_object('title', 'Made-up weekly check', 'work_type', 'internal',
  'owner_id', current_setting('t.tpl'), 'starts_on', core.riyadh_today() + 7,
  'rule', jsonb_build_object('freq', 'weekly', 'lead_days', 0, 'weekdays', jsonb_build_array(1))));
-- a partner with nobody Responsible: the template's own person gets its tasks
select set_config('t.p1', pg_temp.partner('Made Up Unowned Co', null), true);
select test.as_owner();
delete from partner.side_owner where partner_id = pg_temp.id('p1');
select test.as_person(pg_temp.id('admin'));
select api.task_template_save(null, jsonb_build_object('title', 'Made-up check about a partner', 'work_type', 'client',
  'partner_id', current_setting('t.p1'), 'owner_id', current_setting('t.tplp'), 'starts_on', core.riyadh_today() + 7,
  'rule', jsonb_build_object('freq', 'weekly', 'lead_days', 0, 'weekdays', jsonb_build_array(1))));

create function pg_temp.refused(p_from text, p_to text, p_code text) returns void language plpgsql as $$
begin
  perform test.raises(format('select api.person_leave(%L, %L, null, %L)', pg_temp.id(p_from), 'made up: left', pg_temp.id(p_to)),
    'P0001', 'the work of ' || p_from || ' does not go to ' || p_to, p_code);
  perform test.ok(not (api.person_open_work(pg_temp.id(p_from)) -> 'receivers') ? pg_temp.id(p_to)::text,
    'and the window does not offer ' || p_to || ' the work of ' || p_from);
end $$;
create function pg_temp.offered(p_from text, p_to text) returns void language plpgsql as $$
begin
  perform test.ok((api.person_open_work(pg_temp.id(p_from)) -> 'receivers') ? pg_temp.id(p_to)::text,
    'the window offers ' || p_to || ' the work of ' || p_from);
end $$;
select test.as_owner();
grant execute on function pg_temp.refused(text, text, text), pg_temp.offered(text, text) to public;
select test.as_person(pg_temp.id('admin'));
select pg_temp.refused('a', 'no_tasks', 'person.cannot_take_tasks');
select pg_temp.refused('a', 'elsewhere', 'person.cannot_take_tasks');
select pg_temp.refused('a', 'no_projects', 'person.cannot_take_projects');
select pg_temp.refused('a', 'no_partners', 'person.cannot_take_partners');
select pg_temp.refused('a', 'no_cards', 'person.cannot_take_cards');
select pg_temp.refused('a', 'no_kpis', 'person.cannot_take_kpis');
select pg_temp.refused('tpl', 'no_tasks', 'person.cannot_take_tasks');
select pg_temp.refused('tplp', 'no_partners', 'person.cannot_take_partners');
select pg_temp.offered('tplp', 'b');
select pg_temp.refused('about', 'no_partners', 'person.cannot_take_partners');
select pg_temp.refused('item', 'no_tasks', 'person.cannot_take_tasks');
-- each is asked only for what there is to take
select pg_temp.offered('tpl', 'no_cards');
select pg_temp.offered('item', 'no_projects');
select pg_temp.offered('a', 'b');
select test.ok(not (api.person_open_work(pg_temp.id('a')) -> 'receivers') ? current_setting('t.a'), 'nor the leaver');
select test.raises(format('select api.person_switch(%L, false, %L, %L)', current_setting('t.a'), 'made up: off', current_setting('t.no_tasks')),
  'P0001', 'Switch off refuses the same', 'person.cannot_take_tasks');
select test.as_owner();
select test.eq((select owner_id from work.task where id = pg_temp.id('t')), pg_temp.id('a'), 'nothing moved');
select test.eq((select count(*)::int from notify.notification n where n.person_id in (pg_temp.id('no_tasks'), pg_temp.id('no_kpis'))),
  0, 'and nobody was told');

-- "Own" is enough for what becomes theirs, and all of it opens
select test.as_person(pg_temp.id('admin'));
select test.runs(format('select api.person_leave(%L, %L, null, %L)', current_setting('t.a'), 'made up: left', current_setting('t.b')),
  'somebody who can open all of it takes it');
select test.as_owner();
select test.ok(work.row_level('work.task', pg_temp.id('t'), pg_temp.id('b')) >= 'view'
  and work.row_level('work.project', pg_temp.id('prj'), pg_temp.id('b')) >= 'view'
  and (select bool_and(pipeline.row_level(c.card_table, c.id, pg_temp.id('b')) >= 'view') from pipeline.open_cards(pg_temp.id('b')) c),
  'and can open it');

-- a module that is switched off is open to nobody: a leaver who holds some of it can still be marked as left
select test.as_person(pg_temp.id('admin'));
select pg_temp.refused('deal', 'no_cards', 'person.cannot_take_cards');
select api.module_set('pipeline', false, 'made up');
select pg_temp.offered('deal', 'no_cards');
select test.runs(format('select api.person_leave(%L, %L, null, %L)', current_setting('t.deal'), 'made up: left', current_setting('t.b')),
  'the work of a switched-off module holds nobody back');
