-- APR-08 — The steps of an appraisal, by clicks (tracker row 182; V891, V892). An admin renames a step of a cycle in both
-- languages, gives it a day, and hides Draft or Acknowledged; the four steps the scores are typed and read in are never
-- hidden. With nothing changed the steps are the six they always were. Once anyone is started the names and the hidden
-- steps are settled, once one is locked the days too, an Undo included. A hidden step is passed over and nobody is
-- stuck; a new cycle takes the names, not the days; the log says a step as its cycle does. Names here are made up.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.two', test.person('Test Second', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid
where id in (current_setting('t.me')::uuid, current_setting('t.two')::uuid);

create function pg_temp.steps(p_cycle text) returns text language sql as $$
  select string_agg((s ->> 'step') || ':' || (s ->> 'title_en') || case when (s ->> 'hidden')::boolean then ' (hidden)' else '' end
                    || coalesce(' ' || (s ->> 'due_on'), ''), ', ' order by o)
  from jsonb_array_elements(api.appraisal_setup() -> 'cycles') c,
       jsonb_array_elements(c -> 'steps') with ordinality x(s, o) where c ->> 'id' = p_cycle $$;
create function pg_temp.save(p_cycle text, p_step text, p_values jsonb) returns text language sql as $$
  select api.appraisal_cycle_step_save(p_cycle::uuid, p_step, p_values) ->> 'request_id' $$;
create function pg_temp.v(p_id text) returns int language sql as $$ select (api.appraisal_get(p_id::uuid) ->> 'version')::int $$;
grant execute on function pg_temp.v(text), pg_temp.steps(text), pg_temp.save(text, text, jsonb) to authenticated;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.tpl', api.appraisal_template_add('Made-up template', true) ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"KPI","code":"A","title_en":"Made-up A","title_ar":"أ","weight":100,"target":100}');
select set_config('t.c1', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up one', '2031-04-01', '2032-03-31') ->> 'id', true);

-- ---------------------------------------------------------------- the starting set, and who may change it
select test.eq(pg_temp.steps(current_setting('t.c1')),
  'draft:Draft, self:Self, manager_review:Manager review, calibration:Calibration, acknowledged:Acknowledged, locked:Locked',
  'a cycle nobody changed has the six steps as they were');
select test.as_person(current_setting('t.boss')::uuid);
select test.raises($$select api.appraisal_cycle_step_save(current_setting('t.c1')::uuid, 'self', '{"title_en":"X"}')$$, '42501', 'a manager changes no step');
select test.as_person(current_setting('t.admin')::uuid);

-- ---------------------------------------------------------------- renamed, dated, hidden, undone
select set_config('t.r', pg_temp.save(current_setting('t.c1'), 'self', '{"title_en":"Made-up own view","title_ar":"رأي تجريبي","due_on":"2032-01-15"}'), true);
select test.eq(pg_temp.steps(current_setting('t.c1')) like '%self:Made-up own view 2032-01-15,%', true, 'a step takes a name and a day');
select api.undo(current_setting('t.r')::uuid);
select test.eq(pg_temp.steps(current_setting('t.c1')) like '%self:Self,%', true, 'and Undo gives the first name back');
select pg_temp.save(current_setting('t.c1'), 'self', '{"title_en":"  Made-up own view ","title_ar":"رأي تجريبي","due_on":"2032-01-15"}');
select pg_temp.save(current_setting('t.c1'), 'self', '{"due_on":null}');
select test.eq(pg_temp.steps(current_setting('t.c1')) like '%self:Made-up own view,%', true, 'the day is taken away, the name stays');
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'self', '{"title_ar":" "}')$$, 'P0001', 'a step needs both names', 'appraisal.step_row_invalid');
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'self', '{"due_on":"31 Feb"}')$$, 'P0001', 'a day is a day', 'appraisal.step_row_invalid');
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'review', '{"title_en":"X"}')$$, 'P0002', 'no step is added', 'common.not_found');
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'self', '{"step":"draft"}')$$, 'P0001', 'nor turned into another', 'common.field_unknown');
select test.raises(format($$select pg_temp.save(current_setting('t.c1'), %L, '{"hidden":true}')$$, s), 'P0001', s || ' is never hidden', 'appraisal.step_needed')
from unnest(array['self', 'manager_review', 'calibration', 'locked']) s;
select test.as_owner();
select test.raises($$update appraisal.cycle_step set hidden = true where step = 'self'$$, '23514', 'not by another road either');
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.save(current_setting('t.c1'), 'calibration', '{"title_en":"Made-up talk","title_ar":"حديث تجريبي"}');
select set_config('t.hide', pg_temp.save(current_setting('t.c1'), 'draft', '{"hidden":true}'), true);
select pg_temp.save(current_setting('t.c1'), 'acknowledged', '{"hidden":true}');

-- ---------------------------------------------------------------- a new cycle takes the names and the hidden steps, no day
select pg_temp.save(current_setting('t.c1'), 'locked', '{"due_on":"2032-03-01"}');
select set_config('t.c2', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up two', '2032-04-01', '2033-03-31') ->> 'id', true);
select test.eq(pg_temp.steps(current_setting('t.c2')),
  'draft:Draft (hidden), self:Made-up own view, manager_review:Manager review, calibration:Made-up talk, acknowledged:Acknowledged (hidden), locked:Locked',
  'the next cycle starts with the names and the hidden steps, without the days');

-- ---------------------------------------------------------------- started: names and hiding are settled, the days are not
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.a', api.appraisal_start(current_setting('t.c1')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select test.eq(api.appraisal_get(current_setting('t.a')::uuid) ->> 'step', 'self', 'with Draft hidden an appraisal starts at the self step');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'self', '{"title_en":"Another"}')$$, 'P0001', 'no new name once somebody is started', 'appraisal.steps_started');
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'draft', '{"hidden":false}')$$, 'P0001', 'no step comes back', 'appraisal.steps_started');
select test.raises($$select api.undo(current_setting('t.hide')::uuid)$$, 'P0001', 'an Undo is refused the same way', 'appraisal.steps_started');
select pg_temp.save(current_setting('t.c1'), 'manager_review', '{"due_on":"2020-01-01"}');
select test.eq(pg_temp.steps(current_setting('t.c1')) like '%manager_review:Manager review 2020-01-01,%', true, 'a day may still be set');

-- ---------------------------------------------------------------- walked to the lock, past the day, over the hidden steps
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.node', (select n ->> 'id' from jsonb_array_elements(api.appraisal_get(current_setting('t.a')::uuid) -> 'self' -> 'nodes') n where n ->> 'code' = 'A'), true);
select api.appraisal_score_set(current_setting('t.a')::uuid, current_setting('t.node')::uuid, '{"self_value":90}');
select api.appraisal_step_to(current_setting('t.a')::uuid, 'manager_review', pg_temp.v(current_setting('t.a')));
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.moved', api.appraisal_step_to(current_setting('t.a')::uuid, 'calibration', pg_temp.v(current_setting('t.a'))) ->> 'request_id', true);
select test.eq(api.appraisal_get(current_setting('t.a')::uuid) -> 'can' ->> 'lock', 'true', 'with Acknowledged hidden the evaluator locks from calibration');
select test.raises($$select api.appraisal_lock(current_setting('t.a')::uuid, null, pg_temp.v(current_setting('t.a')))$$, 'P0001', 'never with an item unscored', 'appraisal.unscored');
select api.appraisal_score_set(current_setting('t.a')::uuid, current_setting('t.node')::uuid, '{"manager_value":80}');
select test.eq((select string_agg(r ->> 'kind', ',') from jsonb_array_elements(api.overview_waits() -> 'rows') r where r ->> 'id' = current_setting('t.a')), 'appraisal_lock', 'and it waits on them');
select test.as_person(current_setting('t.me')::uuid);
select test.eq(api.appraisal_get(current_setting('t.a')::uuid) -> 'manager' ->> 'missing', '0', 'the person still reads the manager side first');
select test.eq(api.appraisal_get(current_setting('t.a')::uuid) -> 'can' ->> 'acknowledge', 'false', 'and is not asked to acknowledge');
select test.eq((select count(*)::int from jsonb_array_elements(api.overview_waits() -> 'rows') r where r ->> 'id' = current_setting('t.a')), 0, 'nothing waits on them');
select test.eq((select c -> 'step_name' ->> 'title_en' from jsonb_array_elements(api.career_view() -> 'cycles') c where c ->> 'id' = current_setting('t.a')), 'Made-up talk', 'their Career view says the step by its new name');
select test.eq(api.vision_board() -> 'appraisal' -> 'step_name' ->> 'title_ar', 'حديث تجريبي', 'and so does their Vision board');
select test.eq((select a -> 'step_name' ->> 'title_en' || ' ' || (a ->> 'starts_on') from jsonb_array_elements(api.appraisal_list()) a where a ->> 'id' = current_setting('t.a')), 'Made-up talk 2031-04-01', 'their own page says the step by its new name, and the days');
select test.raises($$select api.appraisal_acknowledge(current_setting('t.a')::uuid, null, pg_temp.v(current_setting('t.a')))$$, 'P0001', 'a hidden step is not reached', 'appraisal.step_invalid');

-- ---------------------------------------------------------------- the log says the step as the cycle does
select test.eq((select r -> 'names' -> 'step:calibration' ->> 'en' from jsonb_array_elements(api.record_history('appraisal', current_setting('t.a')::uuid)) r
                where r ->> 'request_id' = current_setting('t.moved')), 'Made-up talk', 'the history names the step as renamed');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((select r -> 'names' -> 'step:calibration' ->> 'ar' from jsonb_array_elements(api.activity(p_entity => 'appraisal')) r
                where r ->> 'request_id' = current_setting('t.moved')), 'حديث تجريبي', 'and so does Activity');

-- ---------------------------------------------------------------- locked: nothing about the steps moves
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_lock(current_setting('t.a')::uuid, null, pg_temp.v(current_setting('t.a')));
select test.eq(api.appraisal_get(current_setting('t.a')::uuid) ->> 'step', 'locked', 'the appraisal is locked');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises($$select pg_temp.save(current_setting('t.c1'), 'self', '{"due_on":"2032-02-02"}')$$, 'P0001', 'no day moves after a lock', 'appraisal.steps_locked');

-- ---------------------------------------------------------------- with nothing hidden, the six steps as before
select pg_temp.save(current_setting('t.c2'), 'draft', '{"hidden":false}');
select pg_temp.save(current_setting('t.c2'), 'acknowledged', '{"hidden":false}');
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.b', api.appraisal_start(current_setting('t.c2')::uuid, current_setting('t.two')::uuid) ->> 'id', true);
select test.eq(api.appraisal_get(current_setting('t.b')::uuid) ->> 'step', 'draft', 'an appraisal starts at Draft');
select api.appraisal_step_to(current_setting('t.b')::uuid, 'self', pg_temp.v(current_setting('t.b')));
select test.as_person(current_setting('t.two')::uuid);
select api.appraisal_step_to(current_setting('t.b')::uuid, 'manager_review', pg_temp.v(current_setting('t.b')));
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.b')::uuid, (select n ->> 'id' from jsonb_array_elements(api.appraisal_get(current_setting('t.b')::uuid) -> 'self' -> 'nodes') n where n ->> 'code' = 'A')::uuid, '{"manager_value":80}');
select api.appraisal_step_to(current_setting('t.b')::uuid, 'calibration', pg_temp.v(current_setting('t.b')));
select test.raises($$select api.appraisal_lock(current_setting('t.b')::uuid, null, pg_temp.v(current_setting('t.b')))$$, 'P0001', 'no lock before the person has acknowledged', 'appraisal.step_invalid');
select test.as_person(current_setting('t.two')::uuid);
select test.eq(api.appraisal_get(current_setting('t.b')::uuid) -> 'can' ->> 'acknowledge', 'true', 'the person acknowledges');
