-- APR-04 — The appraisal's set-up, by clicks (Landing 62d; V669). The starting values are settings an admin changes;
-- a template is added, copied and removed; its items are added, edited, moved, hidden and removed; a cycle takes the
-- starting pass mark, leaves hidden items out, is edited, refreshed and removed while nobody is started, and corrected
-- until an appraisal of it is locked; a points table in use is not removed; only an admin does any of it. Every name
-- and number here is made up.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id = current_setting('t.me')::uuid;

-- ---------------------------------------------------------------- only an admin
select test.as_person(current_setting('t.boss')::uuid);
select test.raises($$select api.appraisal_setup()$$, '42501', 'a manager does not read the set-up');
select test.raises($$select api.appraisal_template_add('Made-up', true)$$, '42501', 'nor add a template');

-- ---------------------------------------------------------------- the starting values
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.s', api.appraisal_setup()::text, true);
select test.eq((current_setting('t.s')::jsonb -> 'starting' ->> 'pass_mark')::numeric, 70::numeric, 'the starting pass mark is 70');
select test.eq((current_setting('t.s')::jsonb -> 'starting' ->> 'item_cap_pct')::numeric, 120::numeric, 'the starting cap is 120 %');
select test.eq((select string_agg(s ->> 'weight', '/' order by o) from jsonb_array_elements(current_setting('t.s')::jsonb -> 'starting' -> 'section_weights') with ordinality x(s, o)), '70/25/5', 'the starting sections are 70 / 25 / 5');
select test.eq((current_setting('t.s')::jsonb ->> 'bands_saved')::boolean, false, 'no grade band has been saved');
select test.eq(jsonb_array_length(current_setting('t.s')::jsonb -> 'bands'), 8, 'so the eight starting bands are in force');
select test.as_owner();
select test.eq(appraisal.grade_of(64.99), 'Fail', 'under 65 is Fail');
select test.eq(appraisal.grade_of(65), 'D', '65 is D');
select test.eq(appraisal.grade_of(79.5), 'C+', '79.5 is C+');
select test.eq(appraisal.grade_of(95), 'A+', '95 is A+');
select test.eq(appraisal.grade_of(118), 'A+', 'and so is anything above');
select test.as_person(current_setting('t.admin')::uuid);

-- ---------------------------------------------------------------- a template from the starting sections
select set_config('t.tpl', api.appraisal_template_add('Made-up template', true) ->> 'id', true);
select test.as_owner();
select test.eq((select string_agg(code || ':' || weight::int, ',' order by sort) from appraisal.template_node where template_id = current_setting('t.tpl')::uuid and deleted_at is null), 'KPI:70,COMP:25,VAL:5', 'a new template starts with the sections of the setting');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.blank', api.appraisal_template_add('Made-up blank', false) ->> 'id', true);
select test.as_owner();
select test.eq((select count(*)::int from appraisal.template_node where template_id = current_setting('t.blank')::uuid), 0, 'or blank');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_template_add('  ', true)$$, 'P0001', 'a template needs a name', 'appraisal.template_invalid');

-- items: the starting cap, their place, and their order
select set_config('t.a', api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"KPI","code":"A","title_en":"Made-up A","title_ar":"أ","weight":60,"target":100,"unit":"deals"}') ->> 'id', true);
select set_config('t.b', api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"KPI","code":"B","title_en":"Made-up B","title_ar":"ب","weight":40,"target":10}') ->> 'id', true);
select set_config('t.c', api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"COMP","code":"C","title_en":"Made-up C","title_ar":"ج","weight":100,"scoring":"rating","rating_max":5,"cap_pct":100}') ->> 'id', true);
select set_config('t.v', api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"VAL","code":"V","title_en":"Made-up V","title_ar":"ق","weight":100,"scoring":"pass_fail"}') ->> 'id', true);
select test.as_owner();
select test.eq((select cap_pct from appraisal.template_node where id = current_setting('t.a')::uuid), 120::numeric, 'a new item takes the starting cap');
select test.eq((select cap_pct from appraisal.template_node where id = current_setting('t.c')::uuid), 100::numeric, 'unless one is given');
select test.eq((select string_agg(code, ',' order by sort) from appraisal.template_node where parent_id = (select parent_id from appraisal.template_node where id = current_setting('t.a')::uuid) and deleted_at is null), 'A,B', 'a new item lands last under its parent');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","parent":"KPI","code":"S9","title_en":"x","title_ar":"x"}')$$, 'P0001', 'a section does not sit under a section', 'appraisal.node_place');
select test.raises($$select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","code":"Z","title_en":"x","title_ar":"x"}')$$, 'P0001', 'an item does not sit at the top', 'appraisal.node_place');
select test.raises($$select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"group","parent":"A","code":"G9","title_en":"x","title_ar":"x"}')$$, 'P0001', 'nor a group under an item', 'appraisal.node_place');

select test.eq((api.appraisal_template_node_move(current_setting('t.tpl')::uuid, current_setting('t.b')::uuid, 'up') ->> 'moved')::boolean, true, 'an item moves up');
select test.as_owner();
select test.eq((select string_agg(code, ',' order by sort) from appraisal.template_node where parent_id = (select parent_id from appraisal.template_node where id = current_setting('t.a')::uuid) and deleted_at is null), 'B,A', 'and now comes first');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.appraisal_template_node_move(current_setting('t.tpl')::uuid, current_setting('t.b')::uuid, 'up') ->> 'moved')::boolean, false, 'the first does not move further up');
select test.raises($$select api.appraisal_template_node_move(current_setting('t.tpl')::uuid, current_setting('t.b')::uuid, 'sideways')$$, 'P0001', 'a move is up or down', 'appraisal.node_invalid');
-- moved under another section
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.b')::uuid, '{"parent":"COMP"}');
select test.as_owner();
select test.eq((select p.code from appraisal.template_node n join appraisal.template_node p on p.id = n.parent_id where n.id = current_setting('t.b')::uuid), 'COMP', 'an item moves under another section');
select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.b')::uuid, '{"parent":"KPI","title_en":"Made-up B, reworded","weight":40}');
select test.as_owner();
select test.eq((select p.code || '/' || n.title_en from appraisal.template_node n join appraisal.template_node p on p.id = n.parent_id where n.id = current_setting('t.b')::uuid), 'KPI/Made-up B, reworded', 'and back, reworded');
select test.as_person(current_setting('t.admin')::uuid);

-- ---------------------------------------------------------------- a copy, and removing
select set_config('t.copy', api.appraisal_template_copy(current_setting('t.tpl')::uuid, 'Made-up template, next year') ->> 'id', true);
select test.as_owner();
select test.eq((select count(*)::int from appraisal.template_node where template_id = current_setting('t.copy')::uuid and deleted_at is null), 7, 'a copy carries every section and item');
select test.eq((select p.code from appraisal.template_node n join appraisal.template_node p on p.id = n.parent_id where n.template_id = current_setting('t.copy')::uuid and n.code = 'C'), 'COMP', 'each under its own parent');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.appraisal_template_node_remove(current_setting('t.copy')::uuid, (select (n ->> 'id')::uuid from jsonb_array_elements(api.appraisal_setup() -> 'templates') t, jsonb_array_elements(t -> 'nodes') n where t ->> 'id' = current_setting('t.copy') and n ->> 'code' = 'KPI')) ->> 'removed')::int, 3, 'removing a section removes what is under it');
select api.appraisal_template_remove(current_setting('t.copy')::uuid);
select api.appraisal_template_remove(current_setting('t.blank')::uuid);
select test.eq(jsonb_array_length(api.appraisal_setup() -> 'templates'), 1, 'a removed template leaves the list');

-- ---------------------------------------------------------------- hidden items stay out of a cycle
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.v')::uuid, '{"hidden":true}');
select api.setting_set('appraisal.pass_mark', null, '75'::jsonb, null, 'Made-up reason');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up 2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);
select test.as_owner();
select test.eq((select pass_mark from appraisal.cycle where id = current_setting('t.cy')::uuid), 75::numeric, 'a new cycle takes the pass mark of the setting');
select test.eq((select string_agg(code, ',' order by code) from appraisal.cycle_node where cycle_id = current_setting('t.cy')::uuid and deleted_at is null), 'A,B,C,COMP,KPI,VAL', 'a hidden item is left out of the cycle');
select test.as_person(current_setting('t.admin')::uuid);

-- a hidden section takes what is under it; shown again and refreshed, it is back
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, (select (n ->> 'id')::uuid from jsonb_array_elements(api.appraisal_setup() -> 'templates' -> 0 -> 'nodes') n where n ->> 'code' = 'VAL'), '{"hidden":true}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.v')::uuid, '{"hidden":false}');
select test.eq((api.appraisal_cycle_refresh(current_setting('t.cy')::uuid) ->> 'nodes')::int, 5, 'a refreshed cycle leaves a hidden section out with what is under it');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, (select (n ->> 'id')::uuid from jsonb_array_elements(api.appraisal_setup() -> 'templates' -> 0 -> 'nodes') n where n ->> 'code' = 'VAL'), '{"hidden":false}');
select test.eq((api.appraisal_cycle_refresh(current_setting('t.cy')::uuid) ->> 'nodes')::int, 7, 'and takes it back when it is shown again');

-- ---------------------------------------------------------------- a cycle is edited
select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"name":"Made-up 2026-27, renamed","pass_mark":60,"ends_on":"2027-03-30"}');
select test.as_owner();
select test.eq((select name || '/' || pass_mark::int || '/' || ends_on from appraisal.cycle where id = current_setting('t.cy')::uuid), 'Made-up 2026-27, renamed/60/2027-03-30', 'its name, pass mark and dates change');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"ends_on":"2026-01-01"}')$$, 'P0001', 'an end before the start is refused', 'appraisal.cycle_invalid');
select test.raises($$select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"template_id":"x"}')$$, 'P0001', 'and so is a field it does not take', 'common.field_unknown');

-- a second cycle opened by mistake is removed
select set_config('t.cy2', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up mistake', '2027-04-01', '2028-03-31') ->> 'id', true);
select api.appraisal_cycle_remove(current_setting('t.cy2')::uuid);
select test.eq(jsonb_array_length(api.appraisal_setup() -> 'cycles'), 1, 'a cycle with nobody started is removed');

-- ---------------------------------------------------------------- once someone is started
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.ap', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_cycle_refresh(current_setting('t.cy')::uuid)$$, 'P0001', 'a cycle with someone started is not refreshed', 'appraisal.cycle_started');
select test.raises($$select api.appraisal_cycle_remove(current_setting('t.cy')::uuid)$$, 'P0001', 'nor removed', 'appraisal.cycle_started');
select set_config('t.nA', (select n ->> 'id' from jsonb_array_elements(api.appraisal_setup() -> 'cycles' -> 0 -> 'nodes') n where n ->> 'code' = 'A'), true);
select api.appraisal_cycle_node_save(current_setting('t.cy')::uuid, current_setting('t.nA')::uuid, '{"target":200,"title_en":"Made-up A, corrected","cap_pct":150}');
select test.as_owner();
select test.eq((select title_en || '/' || target::int || '/' || cap_pct::int from appraisal.cycle_node where id = current_setting('t.nA')::uuid), 'Made-up A, corrected/200/150', 'an item of the cycle is corrected');
select test.eq((select title_en from appraisal.template_node where id = current_setting('t.a')::uuid), 'Made-up A', 'and the template is not touched');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_cycle_node_save(current_setting('t.cy')::uuid, current_setting('t.nA')::uuid, '{"scoring":"rating"}')$$, 'P0001', 'how it is scored is not changed in a cycle', 'common.field_unknown');
select test.raises($$select api.appraisal_cycle_node_save(current_setting('t.cy')::uuid, current_setting('t.nA')::uuid, '{"cap_pct":50}')$$, 'P0001', 'a cap under 100 % is refused', 'appraisal.node_invalid');

-- the grade bands an admin saves replace the starting ones
select api.appraisal_grade_bands_save('[{"from_pct":0,"to_pct":59.99,"label":"Made-up Low"},{"from_pct":60,"to_pct":100,"label":"Made-up Good"}]');
select test.as_owner();
select test.eq(appraisal.grade_of(64), 'Made-up Good', 'saved grade bands replace the starting ones');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.appraisal_setup() ->> 'bands_saved')::boolean, true, 'and the set-up says so');

-- ---------------------------------------------------------------- a points table in use stays
select api.appraisal_points_table_save('made_up', 'Made-up points', 'نقاط', 10, '[{"from_pct":0,"points":0},{"from_pct":100,"points":10}]');
select api.appraisal_points_table_save('spare', 'Made-up spare', 'احتياط', 5, '[{"from_pct":0,"points":0},{"from_pct":100,"points":5}]');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.b')::uuid, '{"scoring":"points","points_table":"made_up"}');
select test.raises($$select api.appraisal_points_table_remove('made_up')$$, 'P0001', 'a points table an item uses is not removed', 'appraisal.in_use');
select api.appraisal_points_table_remove('spare');
select test.eq((select string_agg(t ->> 'key', ',') from jsonb_array_elements(api.appraisal_setup() -> 'points_tables') t), 'made_up', 'one nothing uses is');
select test.eq((api.appraisal_setup() -> 'points_tables' -> 0 ->> 'used')::int, 1, 'and the set-up counts the items that use one');

-- ---------------------------------------------------------------- nothing moves once an appraisal of the cycle is locked
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'self', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.me')::uuid);
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'manager_review', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, (select (n ->> 'id')::uuid from jsonb_array_elements(api.appraisal_get(current_setting('t.ap')::uuid) -> 'manager' -> 'nodes') n where n ->> 'code' = c.code),
  case c.code when 'C' then '{"manager_value":4}'::jsonb when 'V' then '{"manager_value":1}'::jsonb else '{"manager_value":100}'::jsonb end)
from (values ('A'), ('B'), ('C'), ('V')) c(code);
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'calibration', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.me')::uuid);
select api.appraisal_acknowledge(current_setting('t.ap')::uuid, 'Made-up acknowledgement', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_lock(current_setting('t.ap')::uuid, 'Made-up sign-off', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_cycle_node_save(current_setting('t.cy')::uuid, current_setting('t.nA')::uuid, '{"target":300}')$$, 'P0001', 'an item is not corrected once an appraisal of the cycle is locked', 'appraisal.cycle_has_locked');
select test.eq((api.appraisal_setup() -> 'cycles' -> 0 ->> 'locked')::int, 1, 'and the set-up counts the locked appraisals');
