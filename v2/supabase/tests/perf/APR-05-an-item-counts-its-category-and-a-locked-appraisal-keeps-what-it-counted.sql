-- APR-05 — an appraisal item tied to an achievement category (Landing 93, tracker rows 86 and 87; V750, V751, V752).
-- The item shows how many of the person's own achievements of the cycle count in the category or its sub-categories, in
-- every year's plan the cycle runs over; it never scores the item. Once an appraisal is locked its counts stay, and the
-- cycle's items and corporate figures move by no road. The HR file carries the HR number. Every value is made up.
-- Sabotages: supabase/tests/sabotage/{a-tied-item-counts-without-evidence,a-tied-item-counts-one-years-plan,
-- a-locked-appraisals-counts-still-move,an-undo-moves-a-locked-cycle,the-hr-file-has-no-hr-number}.sql.
select set_config('v2.test_now', '2026-12-15 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid, hr_number = 'HR-0007' where id = current_setting('t.me')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), 2025);
select api.plan_open(test.department('commercial'), 2026);
select test.as_owner();
update perf.plan set status = 'active' where year in (2025, 2026);
-- a sub-category of the category the item is tied to
insert into perf.achievement_category (plan_id, parent_id, code, name_en, name_ar, line_template_en, line_template_ar, created_by)
select c.plan_id, c.id, 'MADE_UP_SUB', 'Made-up sub', 'فرعي', c.line_template_en, c.line_template_ar, current_setting('t.admin')::uuid
from perf.achievement_category c join perf.plan p on p.id = c.plan_id where c.code = 'PROBLEM' and p.year = 2025;

create function pg_temp.log(cat text, d text, ev boolean default true) returns text language sql as $$
  select api.achievement_log(jsonb_build_object('category', cat, 'title', 'Made-up ' || cat || ' ' || d, 'happened_on', d),
    case when ev then jsonb_build_array(jsonb_build_object('system', 'booking', 'value', 'MADE-UP-' || cat || d)) else '[]'::jsonb end) ->> 'id'
$$;
grant execute on function pg_temp.log(text, text, boolean) to public;
select test.as_person(current_setting('t.me')::uuid);
select pg_temp.log('PROBLEM', '2025-05-10');
select pg_temp.log('PROBLEM', '2026-01-20');            -- the next year's plan, the same cycle
select pg_temp.log('MADE_UP_SUB', '2025-06-10');
select pg_temp.log('PROBLEM', '2025-07-01', false);     -- no evidence
select pg_temp.log('PROBLEM', '2025-03-31');            -- the cycle before
select pg_temp.log('AWARD', '2025-08-01');              -- another category
select test.as_person(current_setting('t.mate')::uuid);
select pg_temp.log('PROBLEM', '2025-05-12');            -- somebody else's

-- ---------------------------------------------------------------- the tie, in a template
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.tpl', api.appraisal_template_add('Made-up template', false) ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S","title_en":"Made-up","title_ar":"قسم","weight":100}');
select set_config('t.a', api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S","code":"A","title_en":"Made-up A","title_ar":"أ","weight":50,"target":4,"category":"PROBLEM"}') ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S","code":"B","title_en":"Made-up B","title_ar":"ب","weight":30,"target":10}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S","code":"C","title_en":"Made-up C","title_ar":"ج","weight":20,"target":100,"source":"corporate"}');
select test.eq((select count(*)::int from jsonb_array_elements(api.appraisal_setup() -> 'categories') c where c ->> 'code' = 'PROBLEM'), 1,
  'the set-up offers a category once, whatever the plans that have it');
select test.raises($$select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.a')::uuid, '{"category":"NO_SUCH"}')$$,
  'P0001', 'a category no plan has is refused', 'appraisal.category_unknown');
select test.raises($$select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S2","title_en":"x","title_ar":"x","category":"PROBLEM"}')$$,
  'P0001', 'only an item is tied', 'appraisal.node_invalid');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.a')::uuid, '{"weight":50}');
create function pg_temp.tie(which text) returns text language sql as $$
  select string_agg(coalesce(n ->> 'category', '-'), ',' order by n ->> 'code')
  from jsonb_array_elements(api.appraisal_setup() -> which) t, jsonb_array_elements(t -> 'nodes') n where n ->> 'kind' = 'item'
$$;
grant execute on function pg_temp.tie(text) to public;
select test.eq(pg_temp.tie('templates'), 'PROBLEM,-,-', 'an edit that does not name the category leaves it');
select set_config('t.copy', api.appraisal_template_copy(current_setting('t.tpl')::uuid, 'Made-up copy') ->> 'id', true);
select test.eq(pg_temp.tie('templates'), 'PROBLEM,PROBLEM,-,-,-,-', 'a copy keeps the tie');

-- ---------------------------------------------------------------- the count, in an appraisal
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up 2025-26', '2025-04-01', '2026-03-31') ->> 'id', true);
select test.eq(pg_temp.tie('cycles'), 'PROBLEM,-,-', 'and so does a cycle');
select set_config('t.nA', (select n ->> 'id' from jsonb_array_elements(api.appraisal_setup() -> 'cycles' -> 0 -> 'nodes') n where n ->> 'code' = 'A'), true);
select set_config('t.nB', (select n ->> 'id' from jsonb_array_elements(api.appraisal_setup() -> 'cycles' -> 0 -> 'nodes') n where n ->> 'code' = 'B'), true);
select set_config('t.nC', (select n ->> 'id' from jsonb_array_elements(api.appraisal_setup() -> 'cycles' -> 0 -> 'nodes') n where n ->> 'code' = 'C'), true);
select api.appraisal_corporate_set(current_setting('t.nC')::uuid, 90);
select set_config('t.corp', api.appraisal_corporate_set(current_setting('t.nC')::uuid, 80) ->> 'request_id', true);
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.ap', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
create function pg_temp.n(k text) returns text language sql as $$
  select coalesce(api.appraisal_get(current_setting('t.ap')::uuid) -> 'evidence' -> current_setting(k) ->> 'count', 'none')
$$;
grant execute on function pg_temp.n(text) to public;
create function pg_temp.step(who text, s text) returns void language sql as $$
  select test.as_person(current_setting(who)::uuid);
  select api.appraisal_step_to(current_setting('t.ap')::uuid, s, (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
$$;
grant execute on function pg_temp.step(text, text) to public;
select test.eq(pg_temp.n('t.nA'), '3', 'the item counts the person''s own, dated in the cycle, with evidence, of both years'' plans and of a sub-category');
select test.eq(pg_temp.n('t.nB'), 'none', 'an item that is not tied counts nothing');
select test.eq((api.appraisal_get(current_setting('t.ap')::uuid) -> 'manager' ->> 'missing')::int, 2, 'and the count scores no item');
select test.as_person(current_setting('t.me')::uuid);
select test.eq(pg_temp.n('t.nA'), '3', 'the person reads the same');
-- a cycle's item is tied by the same door until something is locked
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.tieB', api.appraisal_cycle_node_save(current_setting('t.cy')::uuid, current_setting('t.nB')::uuid, '{"category":"AWARD"}') ->> 'request_id', true);
select test.eq(pg_temp.n('t.nB'), '1', 'a cycle''s item can be tied after people were started');

-- ---------------------------------------------------------------- locked: nothing of it moves
select pg_temp.step('t.boss', 'self');
select pg_temp.step('t.me', 'manager_review');
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"manager_value":4}');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nB')::uuid, '{"manager_value":10}');
select pg_temp.step('t.boss', 'calibration');
select test.as_person(current_setting('t.me')::uuid);
select api.appraisal_acknowledge(current_setting('t.ap')::uuid, 'Made up', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_lock(current_setting('t.ap')::uuid, 'Made up', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select set_config('t.locked', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
select test.eq(pg_temp.n('t.nA'), '3', 'a locked appraisal shows what it counted');
select test.as_person(current_setting('t.me')::uuid);
select pg_temp.log('PROBLEM', '2025-09-09');
select test.as_person(current_setting('t.boss')::uuid);
select test.eq(pg_temp.n('t.nA'), '3', 'and still does when one more is logged in its cycle');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_cycle_node_save(current_setting('t.cy')::uuid, current_setting('t.nA')::uuid, '{"category":""}')$$, 'P0001',
  'its items are not untied', 'appraisal.cycle_has_locked');
select test.raises($$select api.undo(current_setting('t.tieB')::uuid)$$, 'P0001', 'nor by an Undo', 'appraisal.cycle_has_locked');
select test.raises($$select api.appraisal_corporate_set(current_setting('t.nC')::uuid, 10)$$, 'P0001', 'nor is a corporate figure changed',
  'appraisal.cycle_has_locked');
select test.raises($$select api.undo(current_setting('t.corp')::uuid)$$, 'P0001', 'by an Undo either', 'appraisal.cycle_has_locked');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, current_setting('t.a')::uuid, '{"category":""}');
select test.eq(pg_temp.tie('cycles'), 'PROBLEM,AWARD,-', 'the template still changes, and the cycle keeps its own');
select test.as_person(current_setting('t.boss')::uuid);
select test.eq(api.appraisal_get(current_setting('t.ap')::uuid), current_setting('t.locked')::jsonb, 'the whole locked appraisal reads as it was locked');

-- ---------------------------------------------------------------- the HR file
select test.eq(api.appraisal_hr_export(current_setting('t.cy')::uuid) -> 0 ->> 'hr_number', 'HR-0007', 'the HR file carries the HR number');
select test.as_person(current_setting('t.mate')::uuid);
select test.eq(jsonb_array_length(api.appraisal_hr_export(current_setting('t.cy')::uuid)), 0, 'and a colleague''s file has nobody in it');
