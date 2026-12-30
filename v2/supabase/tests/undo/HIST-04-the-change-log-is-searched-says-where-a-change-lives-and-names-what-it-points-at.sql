-- HIST-04 — the whole change log (Landing 69; F-18, F-21, F-22). A search finds a request by a value one of its
-- changes wrote, by its reason and by who made it, whatever the letters' case; it never finds a change the reader
-- may not see; fewer than two characters is no search; the total counts what was searched for. A contact's line
-- says the organisation it lives on. A change of a field that points at another record carries that record's name
-- in both languages — a settings list's entry for anyone, another record only for a reader who may see it.
-- Every value is made up.
-- Sabotages (supabase/tests/sabotage/): the-log-search-finds-what-the-reader-may-not-see, the-log-search-ignores-the-words,
--   the-log-total-ignores-the-search, the-log-search-matches-ids, a-one-letter-search-is-run, a-contacts-line-has-no-home,
--   a-home-is-named-to-anyone, a-changed-reference-carries-no-name, a-record-is-named-to-anyone,
--   the-logs-helpers-are-open-to-anyone.
select set_config('v2.test_now', now()::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_log_desk', 'Test Log Desk', 'فريق سجل الاختبار');
select set_config('t.head', test.person('Test Zaytoon Head', 'head')::text, true);
select set_config('t.outside', test.person('Test Outside Manager', 'manager')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_log_desk')
where id in (current_setting('t.head')::uuid, current_setting('t.outside')::uuid);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.outside')::uuid, 'clients', 'none', 'made up: no organisations'),
       (current_setting('t.outside')::uuid, 'suppliers_partners', 'none', 'made up: no organisations');
select test.as_owner();
insert into partner.side_tier (side, key, name_en, name_ar, sort, active)
values ('client', 'madeup_log_tier', 'Made Up Log Tier', 'فئة السجل التجريبية', 901, true);
select set_config('t.tier', (select id::text from partner.side_tier where side = 'client' and key = 'madeup_log_tier'), true);

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.made', api.partner_create('{"trade_name_en": "Made Up Qurtuba Org", "sides": [{"side": "client", "type": "corporate"}]}')::text, true);
select set_config('t.p', current_setting('t.made')::jsonb ->> 'id', true);
select set_config('t.c', api.contact_save(current_setting('t.p')::uuid, null, '{"name_en": "Made Up Contact"}') ->> 'id', true);
select set_config('t.c2', api.contact_save(current_setting('t.p')::uuid, null, '{"name_en": "Made Up Second Contact"}') ->> 'id', true);
select set_config('t.tiered', api.partner_side_set(current_setting('t.p')::uuid, 'client', '{"tier": "madeup_log_tier"}') ->> 'request_id', true);
select set_config('t.removed', api.contacts_remove(array[current_setting('t.c2')::uuid], 'made up: a Zanzibar reason') ->> 'request_id', true);

create function pg_temp.ids(p_rows jsonb) returns text[] language sql as $$
  select coalesce(pg_catalog.array_agg(r ->> 'request_id'), '{}') from pg_catalog.jsonb_array_elements(p_rows) r
$$;
create function pg_temp.line(p_request text) returns jsonb language sql as $$
  select r from pg_catalog.jsonb_array_elements(api.activity(p_limit => 500)) r where r ->> 'request_id' = p_request
$$;

-- F-18: the search
select test.ok((current_setting('t.made')::jsonb ->> 'request_id') = any (pg_temp.ids(api.activity(p_q => 'qurtuba'))),
  'a search finds a request by a value it wrote');
select test.ok((current_setting('t.made')::jsonb ->> 'request_id') = any (pg_temp.ids(api.activity(p_q => '  QURTUBA Org '))),
  'whatever the case of the letters, and with spaces around it');
select test.eq(pg_temp.ids(api.activity(p_q => 'zanzibar')), array[current_setting('t.removed')],
  'a search finds a request by its reason, and only that one');
select test.ok(pg_catalog.cardinality(pg_temp.ids(api.activity(p_q => 'zaytoon'))) >= 4,
  'a search finds a person''s requests by the person''s name');
select test.eq(pg_catalog.jsonb_array_length(api.activity(p_q => 'nothing says this xyzzy')), 0,
  'words nothing says find nothing');
select test.eq(api.activity_total(p_q => 'nothing says this xyzzy'), 0, 'and the total says none');
select test.eq(api.activity_total(p_q => 'zanzibar'), 1, 'the total counts what was searched for');
select test.eq(api.activity_total(p_q => 'q'), api.activity_total(), 'fewer than two characters is no search');
select test.eq(pg_catalog.jsonb_array_length(api.activity(p_q => current_setting('t.p'))), 0,
  'an id is not a word: searching for one finds nothing');
select test.eq(pg_temp.ids(api.activity(p_q => 'zanzibar', p_entity => 'partner')), '{}'::text[],
  'the search works with the other filters: a contact''s removal is not an organisation''s change');

-- F-18: never what the reader may not see
select test.as_person(current_setting('t.outside')::uuid);
select test.eq(pg_catalog.jsonb_array_length(api.activity(p_q => 'qurtuba')), 0,
  'a reader shut out of organisations finds none of them by searching');
select test.eq(api.activity_total(p_q => 'qurtuba'), 0, 'nor is told how many there are');
select test.eq(pg_catalog.jsonb_array_length(api.activity(p_q => 'zanzibar')), 0,
  'nor finds a contact''s removal by its reason');

-- F-18: one request, two records — the visit's note on the organisation and the task its next step made. The
-- reader shut out of organisations may see the task, so the request is in their log; the note's words are not
-- theirs to find it by.
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.logged', api.activity_log(current_setting('t.p')::uuid, 'visit', 'visit_done', core.riyadh_today() - 1,
  'Made up Samarkand words', 'Made up Bukhara next step', core.riyadh_today() + 3)::text, true);
select set_config('t.visit', current_setting('t.logged')::jsonb ->> 'request_id', true);
select test.ok(current_setting('t.visit') = any (pg_temp.ids(api.activity(p_q => 'samarkand'))),
  'who may see the note finds the request by the note''s words');
select test.as_owner();
select set_config('t.task', (select n.next_step_task_id::text from core.note n
                             where n.id = (current_setting('t.logged')::jsonb ->> 'id')::uuid), true);
select test.ok(current_setting('t.task') <> '', 'the next step made its task (the test''s own footing)');
select test.ok(authz.can_see_as(current_setting('t.outside')::uuid, 'work.task', current_setting('t.task')::uuid),
  'the made-up reader may see the task (the test''s own footing)');
select test.as_person(current_setting('t.outside')::uuid);
select test.ok(current_setting('t.visit') = any (pg_temp.ids(api.activity(p_q => 'bukhara'))),
  'a reader who sees only the task finds the request by the task''s words');
select test.ok(not (current_setting('t.visit') = any (pg_temp.ids(api.activity(p_q => 'samarkand')))),
  'and never by the words of the note they may not see');

-- F-21: where a change lives
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.line(current_setting('t.removed')) -> 'home',
  pg_catalog.jsonb_build_object('entity', 'partner', 'id', current_setting('t.p')),
  'a contact''s line says the organisation it lives on');
select test.eq(pg_temp.line(current_setting('t.tiered')) -> 'home',
  pg_catalog.jsonb_build_object('entity', 'partner', 'id', current_setting('t.p')),
  'so does a side''s line');
select test.eq(pg_temp.line(current_setting('t.made')::jsonb ->> 'request_id') -> 'home', 'null'::jsonb,
  'the organisation''s own line needs no home: it opens itself');
select test.as_owner();
select test.eq(audit.home_of(current_setting('t.head')::uuid, 'partner.contact', current_setting('t.c')::uuid),
  pg_catalog.jsonb_build_object('entity', 'partner', 'id', current_setting('t.p')), 'the rule itself, for who may see it');
select test.eq(audit.home_of(current_setting('t.outside')::uuid, 'partner.contact', current_setting('t.c')::uuid), null::jsonb,
  'a home is not named to a reader who may not see it');
select test.eq(audit.home_of(current_setting('t.head')::uuid, 'made_up.table', current_setting('t.c')::uuid), null::jsonb,
  'a table that does not exist has no home, and no error');
select test.eq(audit.home_of(current_setting('t.head')::uuid, 'work.task', current_setting('t.task')::uuid), null::jsonb,
  'a task that names an organisation does not live on it: it has its own page');
select test.eq(audit.home_of(current_setting('t.head')::uuid, 'core.note', (current_setting('t.logged')::jsonb ->> 'id')::uuid),
  pg_catalog.jsonb_build_object('entity', 'partner', 'id', current_setting('t.p')),
  'a note lives on the record it is about');

-- F-22: the names of what a change points at
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.line(current_setting('t.tiered')) -> 'names' -> current_setting('t.tier'),
  '{"en": "Made Up Log Tier", "ar": "فئة السجل التجريبية"}'::jsonb,
  'a tier set on a side is named, in both languages, by its id');
select test.as_owner();
select test.eq(audit.reference_word(current_setting('t.outside')::uuid, 'partner.partner_side', 'tier_id', current_setting('t.tier')::uuid) ->> 'en',
  'Made Up Log Tier', 'a settings list''s entry is named for anyone');
select test.eq(audit.reference_word(current_setting('t.head')::uuid, 'partner.contact', 'partner_id', current_setting('t.p')::uuid) ->> 'en',
  'Made Up Qurtuba Org', 'an organisation is named for a reader who may see it');
select test.eq(audit.reference_word(current_setting('t.outside')::uuid, 'partner.contact', 'partner_id', current_setting('t.p')::uuid), null::jsonb,
  'and not for a reader who may not');
select test.eq(audit.reference_word(current_setting('t.head')::uuid, 'partner.contact', 'name_en', current_setting('t.p')::uuid), null::jsonb,
  'a field that points at nothing has no name');

-- the helpers are the log's own: no signed-in person calls them
select test.as_person(current_setting('t.head')::uuid);
select test.raises(format('select audit.row_as_json(%L, %L)', 'partner.partner', current_setting('t.p')), '42501',
  'no signed-in person reads a row through the log''s helper');
select test.raises(format('select audit.reference_word(%L, %L, %L, %L)', current_setting('t.head'), 'partner.contact', 'partner_id', current_setting('t.p')),
  '42501', 'nor asks it for a name');

-- V727: a change to a project's people opens the project
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.prj', api.project_save(null, '{"name": "Made-up opening", "work_type": "internal"}') ->> 'id', true);
select set_config('t.joined', api.project_member_set(current_setting('t.prj')::uuid, current_setting('t.head')::uuid, true) ->> 'request_id', true);
select test.eq(pg_temp.line(current_setting('t.joined')) -> 'home',
  jsonb_build_object('entity', 'project', 'id', current_setting('t.prj')), 'a project''s people live on the project');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('HIST-04''s own records and people');
