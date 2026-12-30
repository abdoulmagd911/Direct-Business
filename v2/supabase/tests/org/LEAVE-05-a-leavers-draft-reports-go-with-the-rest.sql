-- LEAVE-05 — a draft report is open work of the person Responsible for it (V366; V463 names it): nobody is switched off
-- holding one, the hand-over gives it to the named person, only somebody who writes reports takes it, and one Undo gives
-- it back. An issued report is closed (V715) and holds nobody. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-leavers-draft-reports-are-not-counted.sql, a-leaver-keeps-their-draft-reports.sql,
--            a-draft-report-goes-to-someone-who-cannot-open-it.sql, an-issued-report-holds-its-person.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.a', test.person('Test Leaver', 'manager')::text, true);
select set_config('t.b', test.person('Test Writer', 'manager')::text, true);
select set_config('t.m', test.person('Test Member', 'member')::text, true);
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);
select test.as_person(current_setting('t.a')::uuid);
select set_config('t.r1', api.report_add(current_setting('t.monthly')::uuid, '2026-10-01') ->> 'id', true);
select set_config('t.r2', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
select api.report_issue(current_setting('t.r1')::uuid, (api.report(current_setting('t.r1')::uuid) ->> 'version')::int);

select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.person_open_work(current_setting('t.a')::uuid) ->> 'reports')::int, 1, 'a draft is open work, an issued report is not');
select test.raises(format('select api.person_switch(%L, false, %L)', current_setting('t.a'), 'made up: leaving'),
  'P0001', 'nobody is switched off holding a draft', 'person.open_work');
select test.raises(format('select api.person_leave(%L, %L, null, %L)', current_setting('t.a'), 'made up: left', current_setting('t.m')),
  'P0001', 'it does not go to somebody who does not write reports', 'person.reports_need_a_writer');
select set_config('t.r', api.person_leave(current_setting('t.a')::uuid, 'made up: left', null, current_setting('t.b')::uuid)::text, true);
select test.eq((current_setting('t.r')::jsonb #>> '{handed_over,reports}')::int, 1, 'the hand-over passes it');
select test.as_owner();
select test.eq((select array_agg(person_id::text order by period_start) from report.report), array[current_setting('t.a'), current_setting('t.b')],
  'to the named person, and the issued one stays as it was');
select set_config('t.k', core.auth_ticket_issue('undo', current_setting('t.r')::jsonb ->> 'request_id',
                                                current_setting('t.admin')::uuid)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.undo_ticketed((current_setting('t.r')::jsonb ->> 'request_id')::uuid, current_setting('t.k')::uuid);
select test.as_owner();
select test.eq((select count(*)::int from report.report where person_id = current_setting('t.a')::uuid), 2, 'one Undo gives it back');
