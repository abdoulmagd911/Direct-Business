-- LEAVE-06 — a KPI is open work of the person Responsible for it (V595; V463, V405): nobody is switched off holding one, the
-- hand-over gives it to the named person, never past the most a person may hold, and one Undo gives it back. A closed
-- plan and an earlier year keep their name. The removal of the TEST people takes theirs. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-leavers-kpis-are-not-counted.sql, a-leaver-keeps-their-kpis.sql,
--            an-earlier-years-kpi-holds-its-person.sql, a-test-users-kpis-stay.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.a', test.person('Test Leaver', 'member')::text, true);
select set_config('t.b', test.person('Test Taker', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p26', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select set_config('t.p25', api.plan_open(test.department('commercial'), 2025) ->> 'id', true);
create function pg_temp.lead(p_plan text, n int, p_person text) returns void language sql as $$
  select api.kpi_responsible_set(p_plan::uuid, (select (x ->> 'id')::uuid from jsonb_array_elements(api.achievement_categories(p_plan::uuid)) x
                                                order by x ->> 'code' offset n - 1 limit 1), p_person::uuid) $$;
grant execute on function pg_temp.lead(text, int, text) to public;
select pg_temp.lead(current_setting('t.p26'), n, current_setting('t.a')) from generate_series(1, 2) n;
select pg_temp.lead(current_setting('t.p25'), 1, current_setting('t.a'));
select pg_temp.lead(current_setting('t.p26'), n, current_setting('t.b')) from generate_series(3, 4) n;

select test.eq((api.person_open_work(current_setting('t.a')::uuid) ->> 'kpis')::int, 2, 'this year''s KPIs are open work, an earlier year''s are not');
select test.raises(format('select api.person_switch(%L, false, %L)', current_setting('t.a'), 'made up: leaving'), 'P0001',
  'nobody is switched off holding a KPI', 'person.open_work');
select test.raises(format('select api.person_leave(%L, %L, null, %L)', current_setting('t.a'), 'made up: left', current_setting('t.b')),
  'P0001', 'nobody is given more than a person may hold', 'kpi.responsible_limit');
select pg_temp.lead(current_setting('t.p26'), 4, null);
select set_config('t.r', api.person_leave(current_setting('t.a')::uuid, 'made up: left', null, current_setting('t.b')::uuid)::text, true);
select test.eq((current_setting('t.r')::jsonb #>> '{handed_over,kpis}')::int, 2, 'the hand-over passes them');
select test.as_owner();
create function pg_temp.held(p_person text) returns text language sql as $$
  select string_agg(p.year::text, ' ' order by p.year) from perf.kpi_responsible r join perf.plan p on p.id = r.plan_id
  where r.person_id = p_person::uuid and r.deleted_at is null $$;
select test.eq(pg_temp.held(current_setting('t.b')), '2026 2026 2026', 'to the named person');
select test.eq(pg_temp.held(current_setting('t.a')), '2025', 'and the earlier year keeps its name');
select set_config('t.k', core.auth_ticket_issue('undo', current_setting('t.r')::jsonb ->> 'request_id',
                                                current_setting('t.admin')::uuid)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.undo_ticketed((current_setting('t.r')::jsonb ->> 'request_id')::uuid, current_setting('t.k')::uuid);
select test.as_owner();
select test.eq(pg_temp.held(current_setting('t.a')), '2025 2026 2026', 'one Undo gives them back');

update perf.plan set status = 'closed' where id = current_setting('t.p26')::uuid;
select test.eq((core.open_work(current_setting('t.a')::uuid) ->> 'kpis')::int, 0, 'a closed plan holds nobody');
update perf.plan set status = 'active' where id = current_setting('t.p26')::uuid;
update core.person set is_test = true where id = current_setting('t.a')::uuid;
select test.runs($$select core.test_users_remove()$$, 'the removal of the TEST people is not held up');
select test.eq(pg_temp.held(current_setting('t.a')), null, 'and takes their KPIs');
