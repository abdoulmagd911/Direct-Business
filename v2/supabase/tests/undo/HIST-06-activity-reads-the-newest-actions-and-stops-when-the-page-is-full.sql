-- HIST-06 — Activity opens as fast on a long log as on a short one (V790). The page holds the newest actions its reader
-- may see, newest first, and the read stops once it has them; older pages follow without a gap or a repeat, also over
-- actions of one same moment; a reader whose actions lie far back still finds them. How many wait is counted up to one
-- more than a page, and so says nothing of a log the reader may not see. Every value is made up.
-- Sabotages (supabase/tests/sabotage/): the-log-is-read-to-its-end, the-log-is-read-a-step-deep,
--   actions-of-one-moment-are-skipped, no-one-is-told-that-older-actions-wait,
--   the-log-forgets-who-works-on-a-record.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.far', test.person('Test Elsewhere', 'manager', 'test_elsewhere')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_near_desk', 'Test Near Desk', 'مكتب مختلق قريب'),
       (test.department('test_elsewhere'), 'test_far_desk', 'Test Far Desk', 'مكتب مختلق بعيد');
update core.person p set team_id = t.id from core.team t
where t.code in ('test_near_desk', 'test_far_desk') and t.department_id = p.department_id
  and p.id in (current_setting('t.head')::uuid, current_setting('t.far')::uuid);
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.task', api.task_create('{"title": "Made-up task here", "work_type": "internal", "due_on": "2026-12-10"}') ->> 'id', true);
select test.as_person(current_setting('t.far')::uuid);
select set_config('t.farthest', api.task_create('{"title": "Made-up task elsewhere", "work_type": "internal", "due_on": "2026-12-10"}') ->> 'id', true);
select test.as_owner();
select test.ok(not authz.can_see_as(current_setting('t.far')::uuid, 'work.task', current_setting('t.task')::uuid)
  and not authz.can_see_as(current_setting('t.head')::uuid, 'work.task', current_setting('t.farthest')::uuid),
  'each made-up reader sees their own department''s task alone (the test''s own footing)');

-- 3,000 actions on the first task, four at each moment; before them all, three on the other
create temp table log on commit drop as
select gen_random_uuid() as id, g, case when g > 3000 then current_setting('t.farthest') else current_setting('t.task') end::uuid as task,
       timestamptz '2026-11-01 09:00:00+03' - ((g - 1) / 4) * interval '1 minute' as at
from generate_series(1, 3003) g;
insert into audit.request (id, at, actor_id, kind, reason)
select id, at, current_setting('t.head')::uuid, 'ui', 'made up: ' || g from log;
insert into audit.change (request_id, at, table_name, row_id, action, fields, before, after)
select id, at, 'work.task', task, 'update', '{title}', '{"title": "Made up before"}', '{"title": "Made up after"}' from log;
analyze audit.request; analyze audit.change;

create function pg_temp.page(p_rows jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg((r ->> 'request_id')::uuid order by n), '{}') from jsonb_array_elements(p_rows) with ordinality x (r, n) $$;
grant execute on function pg_temp.page(jsonb) to authenticated;
create function pg_temp.newest(p_skip int, p_take int) returns uuid[] language sql security definer as $$
  select array_agg(id order by at desc, id) from (select id, at from log where g <= 3000 order by at desc, id offset p_skip limit p_take) l $$;

-- each time the log asks who may see a set of rows is counted, by a stand-in that asks the real one
create temp sequence asked;
alter function authz.can_see_among(uuid, text, uuid[]) rename to can_see_among_itself;
create function authz.can_see_among(p_person uuid, p_table text, p_ids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
begin
  perform pg_catalog.nextval('pg_temp.asked');
  return authz.can_see_among_itself(p_person, p_table, p_ids);
end $$;
create temp table got (what text primary key, ids uuid[]) on commit drop;
grant all on got to authenticated;

select test.as_person(current_setting('t.head')::uuid);
insert into got values ('fifty', pg_temp.page(api.activity(p_limit => 50, p_before => '2026-11-01 09:00:00+03')));
select test.as_owner();
select test.eq((select last_value::int from asked), 2, 'the read stops once the page is full: one step, and the page itself');
select test.eq((select ids from got where what = 'fifty'), pg_temp.newest(4, 50), 'the page holds the newest fifty, newest first');

-- page after page, from the oldest action read, three at a time over moments of four
select test.as_person(current_setting('t.head')::uuid);
do $$
declare
  at timestamptz := '2026-11-01 09:00:01+03'; id uuid; page jsonb; ids uuid[] := '{}';
begin
  for i in 1..20 loop
    page := api.activity(p_limit => 3, p_before => at, p_before_id => id);
    ids := ids || pg_temp.page(page);
    at := (page -> -1 ->> 'at')::timestamptz;
    id := (page -> -1 ->> 'request_id')::uuid;
  end loop;
  insert into got values ('pages', ids);
end $$;
insert into got values ('most', pg_temp.page(api.activity(p_limit => 9000, p_before => '2026-11-01 09:00:01+03')));
select test.eq(api.activity_total(), 501, 'how many wait is counted to one more than a page, no further');
select test.eq(api.activity_total(p_q => 'made up: 2999'), 1, 'a search goes through the whole log');
select test.as_person(current_setting('t.far')::uuid);
insert into got values ('far', pg_temp.page(api.activity(p_limit => 50, p_before => '2026-11-01 09:00:01+03')));
select test.eq(api.activity_total(p_since => '2026-01-01', p_entity => 'task') < 10, true, 'nor is a reader told how long the log is');
select test.as_owner();
select test.eq((select ids from got where what = 'pages'), pg_temp.newest(0, 60), 'older pages follow without a gap or a repeat');
select test.eq((select ids from got where what = 'most'), pg_temp.newest(0, 501), 'a page is at most five hundred and the one that says more wait');
select test.eq((select ids from got where what = 'far'), (select array_agg(id order by at desc, id) from log where g > 3000),
  'a reader whose actions lie far back still finds them');

-- somebody put on one record of another department sees that one, together with others as alone
insert into work.task_helper (task_id, person_id) values (current_setting('t.task')::uuid, current_setting('t.far')::uuid);
select test.eq(authz.can_see_among(current_setting('t.far')::uuid, 'work.task',
    array[current_setting('t.task'), current_setting('t.farthest'), gen_random_uuid()::text]::uuid[]),
  array[current_setting('t.task'), current_setting('t.farthest')]::uuid[], 'whoever works on a record sees its actions');
select test.same_sight('HIST-06''s own records and people');
