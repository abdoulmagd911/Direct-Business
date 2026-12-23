-- HIST-05 — a record's own History carries what the whole log does (Landing 82; V733, after F-21 and F-22): the changed
-- row, the record it lives on, and the names of the records its changed fields point at, only those the reader may see.
-- Every value is made up.
-- Sabotages (supabase/tests/sabotage/): a-records-history-names-nothing, a-records-history-opens-nothing.
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_hist5', 'Test History Five', 'فريق السجل ٥');
select set_config('t.head', test.person('Test History Five Head', 'head')::text, true);
select set_config('t.shut', test.person('Test History Five Shut Out', 'manager')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_hist5')
where id in (current_setting('t.head')::uuid, current_setting('t.shut')::uuid);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.shut')::uuid, 'clients', 'none', 'made up: no organisations'),
       (current_setting('t.shut')::uuid, 'suppliers_partners', 'none', 'made up: no organisations');

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "Made Up History Org", "trade_name_ar": "جهة السجل", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.p0', api.partner_create('{"trade_name_en": "Made Up Earlier Org", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.task', api.task_create(jsonb_build_object('title', 'Made-up task of an organisation',
  'partner_id', current_setting('t.p0'))) ->> 'id', true);
select api.task_helpers_set(current_setting('t.task')::uuid, array[current_setting('t.shut')::uuid]);
select set_config('t.v', api.task(current_setting('t.task')::uuid) ->> 'version', true);
select api.task_update(current_setting('t.task')::uuid, jsonb_build_object('partner_id', current_setting('t.p')),
  current_setting('t.v')::int);

create function pg_temp.line(p_entity text, p_field text default null) returns jsonb language sql as $$
  select x from pg_catalog.jsonb_array_elements(api.record_history('task', current_setting('t.task')::uuid)) x
  where x ->> 'entity' = p_entity and (p_field is null or x -> 'fields' ? p_field) limit 1
$$;
select test.eq(pg_temp.line('task_helper') -> 'home', jsonb_build_object('entity', 'task', 'id', current_setting('t.task')),
  'a helper''s line says the task it lives on');
select test.ok((pg_temp.line('task_helper') ->> 'id') <> current_setting('t.task'), 'and carries the changed row''s own id');
select test.eq(pg_temp.line('task', 'partner_id') -> 'names' -> current_setting('t.p') ->> 'en', 'Made Up History Org',
  'a changed organisation is named');
select test.eq(pg_temp.line('task', 'partner_id') -> 'names' -> current_setting('t.p') ->> 'ar', 'جهة السجل', 'in both languages');
select test.as_person(current_setting('t.shut')::uuid);
select test.ok(pg_temp.line('task', 'partner_id') is not null, 'a reader shut out of organisations sees the task''s line');
select test.eq(coalesce(pg_temp.line('task', 'partner_id') -> 'names' -> current_setting('t.p'), 'null'::jsonb), 'null'::jsonb,
  'but is not told the organisation''s name');
