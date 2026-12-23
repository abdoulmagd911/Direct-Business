-- PRJ-03 — the statuses, the list's columns and the page's sections are changed by clicks (V706, V707): renamed,
-- ordered, hidden, added and removed, in one request with one Undo. A status with projects, a built-in column or
-- section, and the last status that counts as active or as done stay. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-status-with-projects-is-removed.sql,
--            supabase/tests/sabotage/the-last-active-status-goes.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.am', test.person('Test Member', 'member')::text, true);
select test.as_person(current_setting('t.am')::uuid);
create function pg_temp.layout(p text) returns jsonb language sql as $$ select api.projects_screen() -> 'layout' -> p $$;
create function pg_temp.keys(p text) returns text language sql as $$
  select string_agg(x ->> 'key', ',' order by o) from jsonb_array_elements(pg_temp.layout(p)) with ordinality y(x, o) $$;
create function pg_temp.save(p jsonb) returns jsonb language sql as $$ select api.project_layout_save(p) $$;
create function pg_temp.with(p text, p_key text, p_patch jsonb) returns jsonb language sql as $$
  select jsonb_agg(case when x ->> 'key' = p_key then x || p_patch else x end order by o)
  from jsonb_array_elements(pg_temp.layout(p)) with ordinality y(x, o) $$;
create function pg_temp.without(p text, p_key text) returns jsonb language sql as $$
  select jsonb_agg(x order by o) from jsonb_array_elements(pg_temp.layout(p)) with ordinality y(x, o) where x ->> 'key' <> p_key $$;
select set_config('t.prj', api.project_save(null, '{"name": "Made-up project", "work_type": "internal"}') ->> 'id', true);
select test.eq((api.projects_screen() -> 'can' ->> 'edit_layout')::boolean, false, 'a member is not offered it');
select test.raises($$select api.project_layout_save('{"sections": []}')$$, '42501', 'a member changes none of it');

select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.keys('columns'), 'number,name,partner,owner,status,dates,progress,type,value', 'the starting columns');
select test.eq(pg_temp.keys('sections'), 'progress,tasks,partner,people,files,updates,activity,budget', 'the starting sections');

select set_config('t.r', pg_temp.save(jsonb_build_object(
  'statuses', pg_temp.with('statuses', 'active', '{"name_en": "Running", "name_ar": "جارٍ"}')
    || '[{"name_en": "Waiting on partner", "name_ar": "بانتظار الشريك", "category": "on_hold", "shown": true}]',
  'columns', pg_temp.with('columns', 'type', '{"shown": true}')
    || '[{"name_en": "Travel region", "name_ar": "المنطقة", "kind": "list", "shown": true, "options": [{"en": "North", "ar": "الشمال"}, {"en": "", "ar": ""}]}]',
  'sections', pg_temp.with('sections', 'files', '{"shown": false}'))) ->> 'request_id', true);
select test.eq(pg_temp.keys('statuses'), 'planned,active,on_hold,done,cancelled,waiting_on_partner', 'a status added at the end');
select test.eq(pg_temp.layout('statuses') -> 5 ->> 'category', 'on_hold', 'counting as the admin said');
select test.eq(api.project(current_setting('t.prj')::uuid) ->> 'status_en', 'Running', 'the renamed status reads on its projects');
select test.eq(pg_temp.layout('columns') -> 9 -> 'options', '[{"key": "north", "en": "North", "ar": "الشمال"}]'::jsonb,
  'a list column with its one choice, the empty one left out');
select test.eq((pg_temp.layout('sections') -> 4 ->> 'shown')::boolean, false, 'a section hidden');

select test.raises(format('select api.project_layout_save(%L)', jsonb_build_object('statuses', pg_temp.without('statuses', 'active'))),
  'P0001', 'a status with projects stays', 'project.status_has_projects');
select test.raises(format('select api.project_layout_save(%L)', jsonb_build_object('statuses', pg_temp.with('statuses', 'active', '{"shown": false}'))),
  'P0001', 'one status that counts as active stays on', 'project.status_last');
select test.raises(format('select api.project_layout_save(%L)', jsonb_build_object('columns', pg_temp.without('columns', 'owner'))),
  'P0001', 'a built-in column is hidden, never removed', 'project.part_locked');
select test.raises(format('select api.project_layout_save(%L)', jsonb_build_object('columns', pg_temp.with('columns', 'name', '{"shown": false}'))),
  'P0001', 'the project''s own name stays on the list', 'project.name_column_stays');
select test.raises(format('select api.project_layout_save(%L)', jsonb_build_object('sections', pg_temp.with('sections', 'tasks', '{"name_en": " "}'))),
  'P0001', 'every row has a name', 'project.part_name_required');
select test.raises($$select api.project_layout_save('{"columns": {"a": 1}}')$$, 'P0001', 'a list is a list', 'common.unknown_field');
select test.runs(format('select api.project_layout_save(%L)', jsonb_build_object('statuses', pg_temp.without('statuses', 'cancelled'),
  'sections', pg_temp.without('sections', 'budget'))), 'an unused status and an added section are removed');
select test.eq(pg_temp.keys('statuses'), 'planned,active,on_hold,done,waiting_on_partner', 'gone from the list');
