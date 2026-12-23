-- MORE-08 — Landing 84 (V749): an outcome is added with what it means — a meeting was set, a demo was set (its day is
-- asked and its task made), a demo was held (it counts as a demo) — and several outcomes may mean the same. The meaning
-- is fixed after; an outcome in use is counted and never removed, only hidden, and an old record keeps it. No other list
-- takes a meaning. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-second-demo-outcome-is-no-demo.sql, an-outcome-in-use-is-removed.sql,
-- a-used-outcome-changes-its-meaning.sql, a-meeting-set-is-found-by-key.sql, any-list-takes-a-meaning.sql.
select set_config('v2.test_now', '2026-11-18 10:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.am', test.person('Test Account Manager', 'manager')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_means', 'Test Meanings Desk', 'فريق المعاني');
update core.person set team_id = (select id from core.team where code = 'test_means') where id = current_setting('t.am')::uuid;
create function pg_temp.outcome(p_type text, p_key text, p_meaning text) returns uuid language sql as
$$ select (api.list_save('activity_outcome', null, jsonb_strip_nulls(jsonb_build_object('key', p_key, 'name_en', 'Made up ' || p_key,
     'name_ar', 'نتيجة متخيلة', 'meaning', p_meaning,
     'activity_type_id', (select x ->> 'id' from jsonb_array_elements(api.list('activity_type')) x where x ->> 'key' = p_type)))) ->> 'id')::uuid $$;
grant execute on function pg_temp.outcome(text, text, text) to public;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.set', pg_temp.outcome('meeting', 'meeting_demo_set', 'demo_set')::text, true);
select set_config('t.held', pg_temp.outcome('visit', 'visit_demo_held', 'demo_held')::text, true);
select set_config('t.booked', pg_temp.outcome('call', 'booked_by_mail', 'meeting_set')::text, true);
select set_config('t.plain', pg_temp.outcome('call', 'voicemail', null)::text, true);
select test.raises($$select pg_temp.outcome('call', 'made_up', 'party')$$, 'P0001', 'one of the three, or none', 'list.invalid');
select test.raises($$select api.list_save('priority', null, '{"key": "x", "name_en": "x", "name_ar": "x", "meaning": "executive_directive"}')$$,
  'P0001', 'no other list takes a meaning', 'list.meaning_locked');
select test.raises(format('select api.list_save(%L, %L, %L)', 'activity_outcome', current_setting('t.plain'), '{"meaning": "demo_held"}'),
  'P0001', 'a meaning is chosen when the outcome is added', 'list.meaning_locked');

select test.as_person(current_setting('t.am')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Meanings Co', 'sides',
  jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.am'))))) ->> 'id', true);
select test.raises(format('select api.activity_log(%L, %L, %L, %L)', current_setting('t.p'), 'meeting', 'meeting_demo_set', '2026-11-16'),
  'P0001', 'a demo set asks its day, whatever the outcome is called', 'partner.demo_day_required');
select api.activity_log(current_setting('t.p')::uuid, 'meeting', 'meeting_demo_set', '2026-11-16', null, null, '2026-11-25');
select api.activity_log(current_setting('t.p')::uuid, 'visit', 'visit_demo_held', '2026-11-17');
select api.activity_log(current_setting('t.p')::uuid, 'call', 'booked_by_mail', '2026-11-17');
select api.activity_log(current_setting('t.p')::uuid, 'call', 'voicemail', '2026-11-17');
select test.as_owner();
select test.eq((select count(*)::int from work.task t where t.owner_id = current_setting('t.am')::uuid and t.due_on = date '2026-11-25'), 1,
  'and makes the demo''s task');
select test.eq(measure.partner_demos(null, 'person', current_setting('t.am')::uuid, date '2026-11-01', date '2026-11-18')::text, '(2,t,2)',
  'both count as demos');
select test.eq(measure.partner_calls('{"outcomes": ["meeting_set"]}', 'person', current_setting('t.am')::uuid, date '2026-11-01',
  date '2026-11-18')::text, '(1,t,1)', 'a KPI of meetings set counts every outcome that means one');

select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.list_usage('activity_outcome', current_setting('t.plain')::uuid) ->> 'total')::int, 1, 'an outcome''s use is counted');
select test.raises(format('select api.list_remove(%L, %L)', 'activity_outcome', current_setting('t.plain')), 'P0001',
  'in use it is never removed', 'list.in_use');
select test.runs(format('select api.list_save(%L, %L, %L, 1)', 'activity_outcome', current_setting('t.held'), '{"active": false}'),
  'it is hidden');
select test.as_owner();
select test.eq(measure.partner_demos(null, 'person', current_setting('t.am')::uuid, date '2026-11-01', date '2026-11-18')::text, '(2,t,2)',
  'and the demo held stays a demo');
select test.raises(format('update partner.activity_outcome set counts_as_demo = false where id = %L', current_setting('t.held')),
  'P0001', 'whatever writes it', 'list.meaning_locked');
