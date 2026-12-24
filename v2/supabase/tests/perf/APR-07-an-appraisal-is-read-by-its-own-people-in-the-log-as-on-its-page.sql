-- APR-07 — an appraisal, its scores and its targets are read by the person, who evaluates them, and admins; the same in
-- Activity, a record's history, its search and Undo as on the page (V754; V96). The manager's side of a score reaches
-- the person from calibration on, as on the page (V667). Every value is made up.
-- Sabotages: supabase/tests/sabotage/{an-appraisal-record-has-no-rule-of-its-own,the-managers-side-shows-early,
-- an-appraisal-is-read-without-its-page}.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.head', test.person('Test Other Head', 'head')::text, true);
select set_config('t.mgr', test.person('Test Other Manager', 'manager')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id = current_setting('t.me')::uuid;
update core.person set manager_id = current_setting('t.head')::uuid where id = current_setting('t.boss')::uuid;
-- everybody here is given the Activity page, so that it is the record's own rule that answers
insert into core.role_page_level (role_id, page_key, level) select r.id, 'activity', 'view' from core.role r where r.key in ('head', 'manager', 'member')
on conflict (role_id, page_key) where deleted_at is null do update set level = 'view';

select test.as_person(current_setting('t.admin')::uuid);
select api.appraisal_grade_bands_save('[{"from_pct":0,"to_pct":100,"label":"QQGRADE"}]');
select set_config('t.tpl', api.appraisal_template_add('Made-up template', false) ->> 'id', true);
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"section","code":"S","title_en":"Made-up S","title_ar":"قسم","weight":100}');
select api.appraisal_template_node_save(current_setting('t.tpl')::uuid, null, '{"kind":"item","parent":"S","code":"A","title_en":"Made-up A","title_ar":"أ","weight":100,"target":100}');
select set_config('t.cy', api.appraisal_cycle_open(current_setting('t.tpl')::uuid, 'Made-up cycle', '2026-04-01', '2027-03-31') ->> 'id', true);
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.ap', api.appraisal_start(current_setting('t.cy')::uuid, current_setting('t.me')::uuid) ->> 'id', true);
select set_config('t.n', (select n ->> 'id' from jsonb_array_elements(api.appraisal_get(current_setting('t.ap')::uuid) -> 'self' -> 'nodes') n where n ->> 'code' = 'A'), true);

create function pg_temp.step(who text, s text) returns void language sql as $$
  select test.as_person(current_setting(who)::uuid);
  select api.appraisal_step_to(current_setting('t.ap')::uuid, s, (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
$$;
grant execute on function pg_temp.step(text, text) to public;
-- every word of the appraisal is one nobody would say otherwise, so one look finds a leak of any of them
create function pg_temp.words(j text) returns text language sql as $$
  select coalesce(string_agg(w, ' ' order by w), '-')
  from unnest(array['QQGRADE', 'QQLEAD', 'QQNOTE', 'QQSELF', '7654']) w where strpos(j, w) > 0
$$;
create function pg_temp.log(who text) returns text language plpgsql as $$
begin
  perform test.as_person(current_setting(who)::uuid);
  return pg_temp.words((select coalesce(jsonb_agg(c), '[]') from jsonb_array_elements(api.activity(p_limit => 500)) r, jsonb_array_elements(r -> 'changes') c
                        where c ->> 'entity' in ('appraisal', 'appraisal_score', 'appraisal_item_param'))::text);
end
$$;
create function pg_temp.hist(who text, e text) returns text language plpgsql as $$
begin
  perform test.as_person(current_setting(who)::uuid);
  return pg_temp.words(api.record_history(e, current_setting('t.' || e)::uuid)::text);
exception when insufficient_privilege then return 'refused';
end
$$;
create function pg_temp.found(who text, w text) returns int language plpgsql as $$
begin
  perform test.as_person(current_setting(who)::uuid);
  return jsonb_array_length(api.activity(p_limit => 500, p_q => w));
end
$$;
grant execute on function pg_temp.words(text), pg_temp.log(text), pg_temp.hist(text, text), pg_temp.found(text, text) to public;

select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.n')::uuid, '{"target":7654}');
select pg_temp.step('t.boss', 'self');
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.selfreq', api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.n')::uuid, '{"self_value":90,"self_comment":"QQSELF"}') ->> 'request_id', true);
select test.as_owner();
select set_config('t.appraisal', current_setting('t.ap'), true);
select set_config('t.appraisal_score', (select id::text from appraisal.score where appraisal_id = current_setting('t.ap')::uuid), true);
select set_config('t.appraisal_item_param', (select id::text from appraisal.item_param where appraisal_id = current_setting('t.ap')::uuid), true);
select test.eq(pg_temp.log(w), '-', w || ' reads none of it in Activity, from the start') from unnest(array['t.head', 't.mgr', 't.mate']) w;
select test.eq(pg_temp.log('t.me'), '7654 QQSELF', 'the person reads their own side in Activity');
select test.eq(pg_temp.log('t.boss'), '7654 QQSELF', 'and so does who evaluates them');

-- ---------------------------------------------------------------- the manager's side, before and after calibration
select pg_temp.step('t.me', 'manager_review');
select test.as_person(current_setting('t.boss')::uuid);
select set_config('t.leadreq', api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.n')::uuid, '{"manager_value":80,"manager_comment":"QQLEAD"}') ->> 'request_id', true);
select test.eq(pg_temp.log('t.me'), '7654', 'the manager''s side is not in the person''s Activity before calibration');
select test.eq(pg_temp.hist('t.me', 'appraisal_score'), 'refused', 'nor in the score''s history');
select test.eq(pg_temp.found('t.me', 'QQLEAD'), 0, 'nor found by a search');
select test.eq(pg_temp.log('t.boss'), '7654 QQLEAD QQSELF', 'who wrote it reads it');
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.n')::uuid, '{"manager_value":null,"manager_comment":null}');
select test.eq(pg_temp.log('t.me'), '7654', 'nor once it is taken away again');
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_score_set(current_setting('t.ap')::uuid, current_setting('t.n')::uuid, '{"manager_value":80,"manager_comment":"QQLEAD"}');
select pg_temp.step('t.boss', 'calibration');
select test.eq(pg_temp.log('t.me'), '7654 QQLEAD QQSELF', 'from calibration on the person reads both sides');
select pg_temp.step('t.boss', 'manager_review');
select test.eq(pg_temp.log('t.me'), '7654', 'sent back, it is the manager''s own again');
select pg_temp.step('t.boss', 'calibration');
select test.as_person(current_setting('t.me')::uuid);
select api.appraisal_acknowledge(current_setting('t.ap')::uuid, 'QQNOTE one', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);
select test.as_person(current_setting('t.boss')::uuid);
select api.appraisal_lock(current_setting('t.ap')::uuid, 'QQNOTE two', (api.appraisal_get(current_setting('t.ap')::uuid) ->> 'version')::int);

-- ---------------------------------------------------------------- who reads it once it is locked
select test.eq(pg_temp.log(w), '7654 QQGRADE QQLEAD QQNOTE QQSELF', w || ' reads all of it') from unnest(array['t.me', 't.boss', 't.admin']) w;
select test.eq(pg_temp.log(w), '-', w || ' reads none of it in Activity') from unnest(array['t.head', 't.mgr', 't.mate']) w;
select test.eq(pg_temp.hist(w, e), 'refused', w || ' is refused the history of ' || e)
from unnest(array['t.head', 't.mgr', 't.mate']) w, unnest(array['appraisal', 'appraisal_score', 'appraisal_item_param']) e;
select test.eq(pg_temp.found(w, q), 0, w || ' finds nothing for ' || q)
from unnest(array['t.head', 't.mgr', 't.mate']) w, unnest(array['QQLEAD', 'QQNOTE', 'QQSELF']) q;
select test.ok(pg_temp.found('t.boss', 'QQNOTE') > 0, 'the search itself works');
select test.ok(pg_temp.hist('t.me', 'appraisal') like '%QQNOTE%' and pg_temp.hist('t.admin', 'appraisal_score') like '%QQLEAD%', 'the history opens for its own people');
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises($$select api.undo(current_setting('t.leadreq')::uuid)$$, '42501', 'nobody else undoes a score');
-- the rest of the page's log is as it was
select test.ok(api.activity(p_limit => 500)::text like '%Made-up cycle%', 'the cycle itself is still in everyone''s Activity');

-- no Appraisal page, no appraisal in the log either
select test.as_owner();
update core.role_page_level set level = 'none' where page_key = 'appraisal' and deleted_at is null and role_id = (select role_id from core.person where id = current_setting('t.me')::uuid);
select test.eq(pg_temp.log('t.me'), '-', 'a role without the page reads none of it');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('APR-07''s own records and people');
