-- RPT-10 — a target or a result typed into a report is read where the report shows it: under Plan indicators, which is open
-- to a reader of KPIs (V845; V718). Without KPIs Activity, its search and its filter do not tell it, as the report does not;
-- with KPIs they do; and a target of a Finance figure still needs Finance too (V775). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-typed-figure-is-told-without-its-section.sql, a-typed-figure-is-told-to-nobody.sql.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.open', test.person('Test Manager', 'manager')::text, true);
select set_config('t.shut', test.person('Test Manager Without KPIs', 'manager')::text, true);
select set_config('t.nofin', test.person('Test Manager Without Finance', 'manager')::text, true);
select test.as_owner();
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.shut')::uuid, 'kpis', 'none', 'made up: no KPIs'), (current_setting('t.nofin')::uuid, 'finance', 'none', 'made up: no Finance');
select set_config('t.quarterly', (select id::text from report.kind where months = 3), true);
create function pg_temp.rows(p_id uuid) returns jsonb language sql as $$
  select s #> '{data,rows}' from jsonb_array_elements(api.report(p_id) -> 'sections') s where s ->> 'type' = 'plan_indicators' $$;
create function pg_temp.ind(p_id uuid, k text) returns text language sql as $$
  select i ->> 'id' from jsonb_array_elements(pg_temp.rows(p_id)) i where i ->> 'source' = k $$;
create function pg_temp.told(p text) returns boolean language sql as $$ select position(p in api.activity(p_limit => 200)::text) > 0 $$;
grant execute on function pg_temp.rows(uuid), pg_temp.ind(uuid, text), pg_temp.told(text) to authenticated;

select test.as_person(current_setting('t.admin')::uuid);
select api.report_setup_save(current_setting('t.quarterly')::uuid, (
  select jsonb_build_object('kind', k, 'sections', k -> 'sections', 'numbering', s -> 'numbering', 'indicators', k -> 'indicators' ||
    '[{"source": "typed", "name_en": "Made-up visits", "shown": true}]')
  from api.report_setup() s, jsonb_array_elements(s -> 'kinds') k where k ->> 'id' = current_setting('t.quarterly')));
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.q3', api.report_add(current_setting('t.quarterly')::uuid, '2026-07-01') ->> 'id', true);
select api.report_figures_save(current_setting('t.q3')::uuid, (api.report(current_setting('t.q3')::uuid) ->> 'version')::int, jsonb_build_array(
  jsonb_build_object('id', pg_temp.ind(current_setting('t.q3')::uuid, 'typed'), 'target', 4567891, 'actual', 3456789),
  jsonb_build_object('id', pg_temp.ind(current_setting('t.q3')::uuid, 'revenue'), 'target', 7654321)));

-- the report shows them to a reader of KPIs, and so does Activity
select test.as_person(current_setting('t.open')::uuid);
select test.eq(position('4567891' in pg_temp.rows(current_setting('t.q3')::uuid)::text) > 0, true, 'with KPIs, the report shows the typed target');
select test.eq(pg_temp.told('4567891') and pg_temp.told('3456789') and pg_temp.told('7654321'), true, 'and Activity tells the typed target and result');
select test.eq(jsonb_array_length(api.activity(p_q => '4567891')), 1, 'its search finds them');

-- without KPIs neither does
select test.as_person(current_setting('t.shut')::uuid);
select test.eq((select s -> 'closed' from jsonb_array_elements(api.report(current_setting('t.q3')::uuid) -> 'sections') s where s ->> 'type' = 'plan_indicators'),
  'true'::jsonb, 'without KPIs, the section is closed in the report');
select test.eq(pg_temp.told('4567891') or pg_temp.told('3456789'), false, 'and Activity does not tell the figures typed into it');
select test.eq(pg_temp.told('7654321'), false, 'nor the target of a Finance figure, which stands in the same section');
select test.eq(jsonb_array_length(api.activity(p_q => '4567891')), 0, 'its search does not find them');
select test.eq(jsonb_path_exists(api.activity(p_entity => 'report_figure'), '$[*].changes[*] ? (@.entity == "report_figure")'), false, 'nor does its filter show them');
select test.eq(jsonb_array_length(api.activity(p_entity => 'report')) > 0, true, 'the report itself is still told');

-- with KPIs and without Finance: the typed one, not Finance's
select test.as_person(current_setting('t.nofin')::uuid);
select test.eq(jsonb_build_array(pg_temp.told('4567891'), pg_temp.told('7654321')), '[true, false]'::jsonb,
  'without Finance, the typed figure is told and the target of a Finance figure is not');
select test.same_sight('RPT-10''s own records and people');
