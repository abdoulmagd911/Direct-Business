-- APR-06 — what a locked appraisal's result and its row of the HR file are built from stays as it was at the lock
-- (Landing 93; V753). The points table, name, dates and pass mark behind it are refused a change by any road, Undo
-- included; what may still change (the grade bands, a later cycle, the person's achievements) does not reach it; and
-- the sections of the HR file still add up to its final %. Every value is made up.
-- Sabotages: supabase/tests/sabotage/{a-locked-result-is-worked-out-again,a-points-table-moves-under-a-locked-appraisal,
-- a-locked-cycles-dates-still-move,the-hr-file-lists-later-evidence}.sql.
select set_config('v2.test_now', '2026-12-15 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id in (current_setting('t.me')::uuid, current_setting('t.mate')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), 2026);
select test.as_owner();
update perf.plan set status = 'active' where year = 2026;

select test.as_person(current_setting('t.me')::uuid);
select set_config('t.win', api.achievement_log('{"category":"PROBLEM","title":"Made-up win","happened_on":"2026-05-10"}'::jsonb,
  '[{"system":"booking","value":"MADE-UP-1"}]'::jsonb) ->> 'id', true);

select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_grade_bands_save('[{"from_pct":0,"to_pct":69.99,"label":"Made-up Low"},{"from_pct":70,"to_pct":100,"label":"Made-up Good"}]');
select api.appraisal_points_table_save('used', 'Made-up used', 'مستخدم', 5, '[{"from_pct":0,"points":1}]');
select set_config('t.pts', api.appraisal_points_table_save('used', 'Made-up used', 'مستخدم', 10, '[{"from_pct":0,"points":2},{"from_pct":80,"points":8}]') ->> 'request_id', true);
select api.appraisal_points_table_save('spare', 'Made-up spare', 'احتياط', 10, '[{"from_pct":0,"points":2}]');
select set_config('t.tpl', api.appraisal_template_add('Made-up template', false) ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S","title_en":"Made-up S","title_ar":"قسم","weight":50}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"R","title_en":"Made-up R","title_ar":"قسم","weight":50}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S","code":"A","title_en":"Made-up A","title_ar":"أ","weight":100,"target":100,"scoring":"points","points_table":"used"}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"R","code":"B","title_en":"Made-up B","title_ar":"ب","weight":100,"target":100,"scoring":"ratio"}');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up 2026-27', '2026-04-01', '2027-03-31') ->> 'id', true);
select set_config('t.pass', api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"pass_mark":60,"ends_on":"2027-03-30"}') ->> 'request_id', true);

create function pg_temp.run(who text, k text) returns void language plpgsql as $$
declare
  ap uuid;
  n jsonb;
begin
  perform test.as_person(current_setting('t.boss')::uuid);
  ap := (api.appraisal_start(current_setting('t.cy')::uuid, current_setting(who)::uuid) ->> 'id')::uuid;
  perform set_config(k, ap::text, true);
  perform api.appraisal_step_to(ap, 'self', (api.appraisal_get(ap) ->> 'version')::int);
  perform test.as_person(current_setting(who)::uuid);
  perform api.appraisal_step_to(ap, 'manager_review', (api.appraisal_get(ap) ->> 'version')::int);
  perform test.as_person(current_setting('t.boss')::uuid);
  for n in select x from jsonb_array_elements(api.appraisal_get(ap) -> 'manager' -> 'nodes') x where x ->> 'kind' = 'item' loop
    perform api.appraisal_score_set(ap, (n ->> 'id')::uuid, '{"manager_value":90}');
  end loop;
  perform api.appraisal_step_to(ap, 'calibration', (api.appraisal_get(ap) ->> 'version')::int);
  perform test.as_person(current_setting(who)::uuid);
  perform api.appraisal_acknowledge(ap, 'Made up', (api.appraisal_get(ap) ->> 'version')::int);
  perform test.as_person(current_setting('t.boss')::uuid);
end
$$;
grant execute on function pg_temp.run(text, text) to public;

-- before the lock everything may still change
select pg_temp.run('t.me', 't.ap');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.appraisal_setup() -> 'points_tables' -> 1 ->> 'locked')::boolean, false, 'a table nobody is locked by can change');
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_lock(current_setting('t.ap')::uuid, 'Made up', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select set_config('t.page', (api.appraisal_get(current_setting('t.ap')::uuid) - 'can')::text, true);
select set_config('t.file', api.appraisal_hr_export(current_setting('t.cy')::uuid)::text, true);
select test.eq((select avg((s ->> 'pct')::numeric) from jsonb_array_elements(current_setting('t.file')::jsonb -> 0 -> 'sections') s),
  (current_setting('t.file')::jsonb -> 0 ->> 'final_pct')::numeric, 'the sections of the file add up to its final %');
select test.eq(current_setting('t.file')::jsonb -> 0 ->> 'final_pct', '85.00', '80 by points and 90 by ratio');

-- ---------------------------------------------------------------- refused, by any road
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select api.appraisal_points_table_save('used', 'Made-up used', 'مستخدم', 100, '[{"from_pct":0,"points":1}]')$$, 'P0001',
  'the points table it was scored by does not change', 'appraisal.points_table_locked');
select test.raises($$select api.undo(current_setting('t.pts')::uuid)$$, 'P0001', 'nor by an Undo of the table', 'appraisal.points_table_locked');
select test.raises($$select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"starts_on":"2026-06-01"}')$$, 'P0001', 'nor do its dates', 'appraisal.cycle_has_locked');
select test.raises($$select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"pass_mark":99}')$$, 'P0001', 'nor its pass mark', 'appraisal.cycle_has_locked');
select test.raises($$select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"name":"Made-up other"}')$$, 'P0001', 'nor its name', 'appraisal.cycle_has_locked');
select test.raises($$select api.undo(current_setting('t.pass')::uuid)$$, 'P0001', 'nor by an Undo of the cycle', 'appraisal.cycle_has_locked');

-- ---------------------------------------------------------------- allowed, and it does not reach the locked one
select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"name":"Made-up 2026-27","pass_mark":60,"status":"locked"}');
select test.eq(api.appraisal_setup() -> 'cycles' -> 0 ->> 'status', 'locked', 'the cycle may still be closed to new appraisals');
select api.appraisal_cycle_save(current_setting('t.cy')::uuid, '{"status":"open"}');
select api.appraisal_points_table_save('spare', 'Made-up spare', 'احتياط', 10, '[{"from_pct":0,"points":5}]');
select api.appraisal_points_table_save('later', 'Made-up later', 'لاحق', 10, '[{"from_pct":0,"points":5}]');
select test.eq((select string_agg(t ->> 'key', ',') from jsonb_array_elements(api.appraisal_setup() -> 'points_tables') t where (t ->> 'locked')::boolean), 'used',
  'only the table a locked appraisal was scored by is kept');
select api.appraisal_grade_bands_save('[{"from_pct":0,"to_pct":100,"label":"Made-up New"}]');
select test.as_person(current_setting('t.me')::uuid);
select api.achievement_log('{"category":"PROBLEM","title":"Made-up late win","happened_on":"2026-06-10"}'::jsonb, '[{"system":"booking","value":"MADE-UP-2"}]'::jsonb);
select test.as_owner();
update perf.achievement set title = 'Made-up changed' where id = current_setting('t.win')::uuid;
select test.as_person(current_setting('t.boss')::uuid);
select test.eq(api.appraisal_get(current_setting('t.ap')::uuid) - 'can', current_setting('t.page')::jsonb, 'the locked page reads as it was locked');
select test.eq(api.appraisal_hr_export(current_setting('t.cy')::uuid), current_setting('t.file')::jsonb, 'and so does its row of the HR file');
select test.eq((select x ->> 'grade' from jsonb_array_elements(api.appraisal_home() -> 'appraisals') x where x ->> 'id' = current_setting('t.ap')), 'Made-up Good',
  'and its line in the list');

-- a rule the database cannot refuse (a table changed underneath, by hand) does not reach it either
select test.as_owner();
alter table appraisal.points_band disable trigger frozen;
update appraisal.points_band set points = 0;
alter table appraisal.points_band enable trigger frozen;
select test.as_person(current_setting('t.boss')::uuid);
select test.eq(api.appraisal_hr_export(current_setting('t.cy')::uuid), current_setting('t.file')::jsonb, 'the result is stored, not worked out again');
