-- APR-03 — What the appraisal's screens read (Landing 62c; V668, V667, V96). The Scoring tab's one read lists the cycles,
-- the appraisals a reader may open and who they may start one for; one appraisal says how each item is scored and what
-- this reader may do now; a person who is also an admin scores their own self column; and a locked appraisal and its
-- scores do not change again, by any road. Every template and number here is made up.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select set_config('t.loner', test.person('Test Nobody', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id in (current_setting('t.me')::uuid, current_setting('t.mate')::uuid);
update core.person set manager_id = current_setting('t.boss')::uuid where id = current_setting('t.admin')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_grade_bands_save('[{"from_pct":0,"to_pct":69.99,"label":"Low"},{"from_pct":70,"to_pct":100,"label":"Good"}]');
select set_config('t.tpl', api.appraisal_template_save(null, 'Made-up template') ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S1","title_en":"Personal","title_ar":"شخصي","weight":100}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"A","title_en":"Ratio","title_ar":"نسبة","weight":50,"target":100,"scoring":"ratio","unit":"deals","definition":"Made-up definition"}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"B","title_en":"Rating","title_ar":"تقييم","weight":50,"scoring":"rating","rating_max":5}');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, '2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);
select test.as_owner();
select set_config('t.nA', (select id::text from appraisal.cycle_node where code = 'A'), true);
select set_config('t.nB', (select id::text from appraisal.cycle_node where code = 'B'), true);

-- ---------------------------------------------------------------- who may be started, before anything exists
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.h', api.appraisal_home()::text, true);
select test.eq(jsonb_array_length(current_setting('t.h')::jsonb -> 'cycles'), 1, 'the read lists the cycle');
select test.eq(jsonb_array_length(current_setting('t.h')::jsonb -> 'startable'), 3, 'a manager may start an appraisal for each direct report');
select test.eq(jsonb_array_length(current_setting('t.h')::jsonb -> 'appraisals'), 0, 'and has none to open yet');
select test.as_person(current_setting('t.me')::uuid);
select test.eq(jsonb_array_length(api.appraisal_home() -> 'startable'), 0, 'a member with no reports may start none');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.h', api.appraisal_home()::text, true);
select test.eq((select count(*)::int from jsonb_array_elements(current_setting('t.h')::jsonb -> 'startable') s where (s ->> 'has_manager')::boolean), 3, 'an admin may start one for everyone who has a manager');
select test.eq((select (s ->> 'has_manager')::boolean from jsonb_array_elements(current_setting('t.h')::jsonb -> 'startable') s where s ->> 'person_id' = current_setting('t.loner')), false, 'a person with no manager is listed, marked, so the screen can say why they cannot be started');
select test.raises($$select api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.loner')::uuid)$$, 'P0001', 'and starting them is refused', 'appraisal.no_evaluator');
select test.eq(current_setting('t.h')::jsonb -> 'cycles' -> 0 -> 'sections' -> 0 ->> 'code', 'S1', 'the read carries each cycle''s sections');
select test.eq((current_setting('t.h')::jsonb -> 'cycles' -> 0 -> 'sections' -> 0 ->> 'weight')::numeric, 100::numeric, 'with their weights');
select test.eq((current_setting('t.h')::jsonb ->> 'me_has_manager')::boolean, true, 'and says the reader has a manager');
select test.as_person(current_setting('t.loner')::uuid);
select test.eq((api.appraisal_home() ->> 'me_has_manager')::boolean, false, 'or has none');
select test.as_person(current_setting('t.admin')::uuid);

-- ---------------------------------------------------------------- started: what each reader may do
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.ap', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select test.eq(jsonb_array_length(api.appraisal_home() -> 'startable'), 2, 'a started person is no longer offered');
select set_config('t.g', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
select test.eq(current_setting('t.g')::jsonb -> 'can' ->> 'next', 'self', 'in draft the evaluator may open the self step');
select test.eq((current_setting('t.g')::jsonb -> 'can' ->> 'target')::boolean, true, 'and may set the person''s own target');
select test.eq((current_setting('t.g')::jsonb -> 'can' ->> 'self')::boolean, false, 'but may not write the self column');
select test.eq(current_setting('t.g')::jsonb -> 'meta' -> current_setting('t.nB') ->> 'scoring', 'rating', 'the read says how an item is scored');
select test.eq((current_setting('t.g')::jsonb -> 'meta' -> current_setting('t.nB') ->> 'rating_max')::numeric, 5::numeric, 'and out of how many');
select test.eq(current_setting('t.g')::jsonb -> 'meta' -> current_setting('t.nA') ->> 'unit', 'deals', 'and its unit');
select test.eq((current_setting('t.g')::jsonb -> 'meta' -> current_setting('t.nA') ->> 'cap_pct')::numeric, 120::numeric, 'and its cap');
select test.eq(current_setting('t.g')::jsonb -> 'bands' -> 1 ->> 'label', 'Good', 'and the grade bands in force, lowest first');
select test.eq(current_setting('t.g')::jsonb -> 'person' ->> 'full_name_en', 'Test Owner', 'and names the person');
select test.eq(current_setting('t.g')::jsonb -> 'evaluator' ->> 'full_name_en', 'Test Boss', 'and the evaluator');
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'self', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);

select test.as_person(current_setting('t.me')::uuid);
select set_config('t.g', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
select test.eq((current_setting('t.g')::jsonb -> 'can' ->> 'self')::boolean, true, 'in the self step the person may write the self column');
select test.eq(current_setting('t.g')::jsonb -> 'can' ->> 'next', 'manager_review', 'and may send it to their manager');
select test.eq((current_setting('t.g')::jsonb -> 'can' ->> 'manager')::boolean, false, 'but may not write the manager column');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"self_value":90}');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nB')::uuid, '{"self_value":4}');
select set_config('t.h', api.appraisal_home()::text, true);
select test.eq((current_setting('t.h')::jsonb -> 'appraisals' -> 0 ->> 'self_pct')::numeric, 85::numeric, 'the list carries the person''s own score');
select test.eq(current_setting('t.h')::jsonb -> 'appraisals' -> 0 -> 'manager_pct', 'null'::jsonb, 'and not the manager''s before calibration');
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'manager_review', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);

select test.as_person(current_setting('t.mate')::uuid);
select test.eq(jsonb_array_length(api.appraisal_home() -> 'appraisals'), 0, 'a colleague''s list does not carry it');

select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"manager_value":60}');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nB')::uuid, '{"manager_value":3}');
select set_config('t.h', api.appraisal_home()::text, true);
select test.eq((current_setting('t.h')::jsonb -> 'appraisals' -> 0 ->> 'manager_pct')::numeric, 60::numeric, 'the evaluator''s list carries the manager''s score');
select test.eq(current_setting('t.h')::jsonb -> 'appraisals' -> 0 ->> 'grade', 'Low', 'and its grade');
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'calibration', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.eq((api.appraisal_get(current_setting('t.ap')::uuid) -> 'can' ->> 'send_back')::boolean, true, 'in calibration the evaluator may send it back');

select test.as_person(current_setting('t.me')::uuid);
select set_config('t.g', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
select test.eq((current_setting('t.g')::jsonb -> 'can' ->> 'acknowledge')::boolean, true, 'in calibration the person may acknowledge');
select test.eq((current_setting('t.g')::jsonb -> 'can' ->> 'lock')::boolean, false, 'and may not lock');
select test.eq((api.appraisal_home() -> 'appraisals' -> 0 ->> 'manager_pct')::numeric, 60::numeric, 'from calibration the person''s list carries the manager''s score');
select api.appraisal_acknowledge(current_setting('t.ap')::uuid, 'Made-up comment', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);

select test.as_person(current_setting('t.boss')::uuid);
select test.eq((api.appraisal_get(current_setting('t.ap')::uuid) -> 'can' ->> 'lock')::boolean, true, 'once acknowledged the evaluator may lock');
select api.appraisal_lock(current_setting('t.ap')::uuid, 'Made-up sign-off', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select set_config('t.g', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
select test.eq(current_setting('t.g')::jsonb -> 'can', '{"self":false,"manager":false,"target":false,"next":null,"send_back":false,"acknowledge":false,"lock":false}'::jsonb, 'a locked appraisal offers nothing');

-- ---------------------------------------------------------------- a locked appraisal is frozen, by any road
select test.as_owner();
select test.raises($$update appraisal.appraisal set step = 'acknowledged' where id = current_setting('t.ap')::uuid$$, 'P0001', 'a locked appraisal does not change step again', 'appraisal.locked');
select test.raises($$update appraisal.score set manager_value = 100 where appraisal_id = current_setting('t.ap')::uuid$$, 'P0001', 'a locked appraisal''s scores do not change', 'appraisal.locked');
select test.raises($$insert into appraisal.item_param (appraisal_id, cycle_node_id, target, created_by) values (current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, 1, current_setting('t.admin')::uuid)$$, 'P0001', 'nor its targets', 'appraisal.locked');

-- ---------------------------------------------------------------- a person who is also an admin scores their own self column
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.ap2', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.admin')::uuid) ->> 'id', true);
select api.appraisal_step_to(current_setting('t.ap2')::uuid, 'self', (api.appraisal_get(current_setting('t.ap2')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.appraisal_get(current_setting('t.ap2')::uuid) -> 'can' ->> 'self')::boolean, true, 'an admin who is the person may write their own self column');
select api.appraisal_score_set(current_setting('t.ap2')::uuid, current_setting('t.nA')::uuid, '{"self_value":100}');
select test.eq((api.appraisal_get(current_setting('t.ap2')::uuid) -> 'self' ->> 'missing')::int, 1, 'and the score is kept');
select set_config('t.ap3', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.mate')::uuid) ->> 'id', true);
select api.appraisal_step_to(current_setting('t.ap3')::uuid, 'self', (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int);
select test.eq((api.appraisal_get(current_setting('t.ap3')::uuid) -> 'can' ->> 'self')::boolean, false, 'an admin is not offered another person''s self column');
select test.raises($$select api.appraisal_score_set(current_setting('t.ap3')::uuid, current_setting('t.nA')::uuid, '{"self_value":1}')$$, 'P0001', 'and cannot write it', 'appraisal.step_invalid');

-- ---------------------------------------------------------------- no acknowledgement and no lock while an item is unscored
select test.as_person(current_setting('t.mate')::uuid);
select api.appraisal_score_set(current_setting('t.ap3')::uuid, current_setting('t.nA')::uuid, '{"self_value":80}');
select api.appraisal_score_set(current_setting('t.ap3')::uuid, current_setting('t.nB')::uuid, '{"self_value":4}');
select api.appraisal_step_to(current_setting('t.ap3')::uuid, 'manager_review', (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap3')::uuid, current_setting('t.nA')::uuid, '{"manager_value":70}');
select api.appraisal_step_to(current_setting('t.ap3')::uuid, 'calibration', (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.mate')::uuid);
select test.raises($$select api.appraisal_acknowledge(current_setting('t.ap3')::uuid, null, (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int)$$, 'P0001', 'a score with an item missing cannot be acknowledged', 'appraisal.unscored');
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap3')::uuid, current_setting('t.nB')::uuid, '{"manager_value":4}');
select test.as_person(current_setting('t.mate')::uuid);
select api.appraisal_acknowledge(current_setting('t.ap3')::uuid, null, (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int);
select test.as_owner();
update appraisal.score set manager_value = null where appraisal_id = current_setting('t.ap3')::uuid and cycle_node_id = current_setting('t.nB')::uuid;
select test.as_person(current_setting('t.boss')::uuid);
select test.raises($$select api.appraisal_lock(current_setting('t.ap3')::uuid, null, (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int)$$, 'P0001', 'nor locked', 'appraisal.unscored');
select test.as_owner();
update appraisal.score set manager_value = 4 where appraisal_id = current_setting('t.ap3')::uuid and cycle_node_id = current_setting('t.nB')::uuid;
select test.as_person(current_setting('t.boss')::uuid);
select test.eq(api.appraisal_lock(current_setting('t.ap3')::uuid, null, (api.appraisal_get(current_setting('t.ap3')::uuid) ->> 'version')::int) ->> 'step', 'locked', 'and locks once every item has a score');
