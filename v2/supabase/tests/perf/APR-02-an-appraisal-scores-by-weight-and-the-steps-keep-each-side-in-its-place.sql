-- APR-02 — The appraisal's scoring and steps (Landing 62b; V515, V96, V401). Items score by their rule (ratio, points
-- band, rating, pass/fail, lower-is-better), roll up by weight into a final % and a grade; the corporate figures are
-- entered once; the steps run Draft, Self, Manager review, Calibration, Acknowledged, Locked, each side only in its own
-- step; the person does not see the manager's column before calibration; and only the person, their direct manager
-- and an admin may open an appraisal. Every template and number here is made up.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id in (current_setting('t.me')::uuid, current_setting('t.mate')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_grade_bands_save('[{"from_pct":0,"to_pct":69.99,"label":"Low"},{"from_pct":70,"to_pct":100,"label":"Good"}]');
select api.appraisal_points_table_save('pts', 'Points', 'نقاط', 3, '[{"from_pct":0,"points":0},{"from_pct":90,"points":1.5},{"from_pct":100,"points":3}]');
select set_config('t.tpl', api.appraisal_template_save(null, 'Made-up template') ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S1","title_en":"Personal","title_ar":"شخصي","weight":80}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S2","title_en":"Corporate","title_ar":"مؤسسي","weight":20}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"A","title_en":"Ratio","title_ar":"نسبة","weight":50,"target":100,"scoring":"ratio"}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S1","code":"B","title_en":"Rating","title_ar":"تقييم","weight":50,"scoring":"rating","rating_max":5}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S2","code":"C","title_en":"Cost","title_ar":"تكلفة","weight":100,"target":50,"direction":"lower","source":"corporate"}');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, '2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);
select test.as_owner();
select set_config('t.nC', (select id::text from appraisal.cycle_node where code = 'C'), true);
select set_config('t.nA', (select id::text from appraisal.cycle_node where code = 'A'), true);
select set_config('t.nB', (select id::text from appraisal.cycle_node where code = 'B'), true);
select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_corporate_set(current_setting('t.nC')::uuid, 50);
select set_config('t.ap', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select test.raises($$select api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid)$$, '23505', 'a second appraisal for the same person and cycle is refused', 'appraisal.exists');

-- draft → self by the evaluator; the person scores
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'self', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.me')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"self_value":90}');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nB')::uuid, '{"self_value":4}');
select test.raises($$select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"manager_value":50}')$$, 'P0001', 'the person cannot write the manager column', 'appraisal.step_invalid');
select test.raises($$select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nC')::uuid, '{"self_value":1}')$$, 'P0001', 'a corporate item is not scored by hand', 'appraisal.not_scorable');
select set_config('t.g', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
-- A 90 %, B 80 %: S1 = 85; C: target 50 / actual 50 = 100 %: final = 85×0.8 + 100×0.2 = 88 → Good
select test.eq((current_setting('t.g')::jsonb -> 'self' ->> 'final_pct')::numeric, 88::numeric, 'the self final is the weighted roll-up');
select test.eq(current_setting('t.g')::jsonb -> 'self' ->> 'grade', 'Good', 'its grade comes from the band');
select test.eq(current_setting('t.g')::jsonb -> 'manager', 'null'::jsonb, 'the person does not see the manager column before calibration');
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'manager_review', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);

-- the evaluator scores; a colleague cannot open it
select test.as_person(current_setting('t.mate')::uuid);
select test.raises($$select api.appraisal_get(current_setting('t.ap')::uuid)$$, 'P0002', 'a colleague cannot open another person''s appraisal', 'common.not_found');
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"manager_value":60}');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nB')::uuid, '{"manager_value":3}');
select set_config('t.g', api.appraisal_get(current_setting('t.ap')::uuid)::text, true);
-- A 60, B 60: S1 = 60; final = 60×0.8 + 100×0.2 = 68 → Low
select test.eq((current_setting('t.g')::jsonb -> 'manager' ->> 'final_pct')::numeric, 68::numeric, 'the manager final differs from the self final');
select test.eq(current_setting('t.g')::jsonb -> 'manager' ->> 'grade', 'Low', 'and has its own grade');
select api.appraisal_step_to(current_setting('t.ap')::uuid, 'calibration', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.raises($$select api.appraisal_lock(current_setting('t.ap')::uuid, null, (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int)$$, 'P0001', 'it cannot be locked before it is acknowledged', 'appraisal.step_invalid');

-- the person now sees the manager column and acknowledges
select test.as_person(current_setting('t.me')::uuid);
select test.eq((api.appraisal_get(current_setting('t.ap')::uuid) -> 'manager' ->> 'final_pct')::numeric, 68::numeric, 'from calibration the person sees the manager column');
select api.appraisal_acknowledge(current_setting('t.ap')::uuid, 'Made-up comment', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.l', api.appraisal_lock(current_setting('t.ap')::uuid, 'Made-up sign-off', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int) ::text, true);
select test.eq(current_setting('t.l')::jsonb ->> 'grade', 'Low', 'locking fixes the grade');
select test.eq((api.appraisal_list() -> 0 ->> 'final_pct_locked')::numeric, 68::numeric, 'and the final %');
select test.raises($$select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.nA')::uuid, '{"manager_value":100}')$$, 'P0001', 'a locked appraisal takes no more scores', 'appraisal.step_invalid');
select test.eq(jsonb_array_length(api.appraisal_hr_export(current_setting('t.cy')::uuid)), 1, 'the HR export has the locked appraisal');
