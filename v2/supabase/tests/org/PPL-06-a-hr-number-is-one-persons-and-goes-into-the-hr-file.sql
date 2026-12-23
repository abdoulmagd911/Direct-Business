-- PPL-06 — a person's HR number (Landing 93, tracker row 86; V750). An admin types it, in either digits; one live person
-- per number, whatever its capitals, refused by name on every road, an Undo included; it is in the People list and not in
-- the directory everyone reads; and nobody but an admin changes it. Every number is made up.
-- Sabotages: supabase/tests/sabotage/{a-hr-number-is-given-twice,the-directory-shows-everyones-hr-number}.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.a', test.person('Test Owner', 'member')::text, true);
select set_config('t.b', test.person('Test Colleague', 'member')::text, true);
create function pg_temp.set_hr(who text, num text) returns text language sql as $$
  select api.person_update(current_setting(who)::uuid, jsonb_build_object('hr_number', num),
    (select (p ->> 'version')::int from jsonb_array_elements(api.people()) p where p ->> 'id' = current_setting(who)), 'made up') ->> 'request_id'
$$;
grant execute on function pg_temp.set_hr(text, text) to public;
create function pg_temp.hr(who text) returns text language sql as $$
  select coalesce((select p ->> 'hr_number' from jsonb_array_elements(api.people()) p where p ->> 'id' = current_setting(who)), 'none')
$$;
grant execute on function pg_temp.hr(text) to public;

select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.hr('t.a'), 'none', 'a person starts with no HR number');
select set_config('t.r1', pg_temp.set_hr('t.a', '  e-٠٠٤٢ '), true);
select test.eq(pg_temp.hr('t.a'), 'e-0042', 'an admin types it; it is kept without the spaces, in Western digits');
select test.raises($$select pg_temp.set_hr('t.b', 'E-0042')$$, '23505', 'the same number in capitals is refused', 'person.hr_number_taken');
select test.raises($$select api.person_create(jsonb_build_object('full_name_en', 'Test New', 'department_id', test.department('commercial'), 'hr_number', 'E-0042'))$$,
  '23505', 'and so is it on a new person', 'person.hr_number_taken');
select test.raises($$select pg_temp.set_hr('t.b', '=1+1')$$, 'P0001', 'a number is letters and digits', 'person.hr_number_invalid');
select test.eq(api.person_create(jsonb_build_object('full_name_en', 'Test New', 'department_id', test.department('commercial'), 'hr_number', '77')) ->> 'id' is not null,
  true, 'a new person takes a number of their own');
select test.eq((select p ->> 'hr_number' from jsonb_array_elements(api.people()) p where p ->> 'full_name_en' = 'Test New'), '77', 'and it is stored');

-- given up, taken by another, and the Undo that would give it to both
select set_config('t.r2', pg_temp.set_hr('t.a', ''), true);
select test.eq(pg_temp.hr('t.a'), 'none', 'an empty box takes it away');
select pg_temp.set_hr('t.b', 'E-0042');
select test.raises($$select api.undo(current_setting('t.r2')::uuid)$$, '23505', 'an Undo does not give one number to two people', 'undo.blocked_by_duplicate');
select test.eq(pg_temp.hr('t.a') || '/' || pg_temp.hr('t.b'), 'none/E-0042', 'and nothing moved');

-- who sees and changes it
select test.eq((select count(*)::int from jsonb_array_elements(api.org() -> 'people') p where p ? 'hr_number'), 0,
  'the directory everyone reads does not carry it');
select test.as_person(current_setting('t.boss')::uuid);
select test.raises($$select api.people()$$, '42501', 'a manager does not read the People list');
select test.raises($$select api.person_update(current_setting('t.b')::uuid, '{"hr_number":"9"}', 1)$$, '42501', 'nor change a number');
select test.as_person(current_setting('t.b')::uuid);
select test.raises($$select api.person_update(current_setting('t.b')::uuid, '{"hr_number":"9"}', 1)$$, '42501', 'nor does the person themselves');

-- the log, the history, the search and an Undo are no way round it
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.r3', pg_temp.set_hr('t.a', 'ZZ-9001'), true);
select set_config('t.r4', pg_temp.set_hr('t.boss', 'ZZ-9002'), true);
select test.ok(api.activity(p_limit => 500)::text like '%ZZ-9001%', 'an admin reads the change in Activity');
create function pg_temp.reads(fn text) returns text language plpgsql as $$
declare r text;
begin
  execute fn into r;
  return case when r ~ 'ZZ-9001|E-0042' then 'leaks' else 'no' end;
exception when others then return 'refused';
end $$;
grant execute on function pg_temp.reads(text) to public;
select test.eq(pg_temp.reads(format('select api.record_history(''person'', %L)::text', current_setting('t.a'))), 'leaks', 'an admin reads it in the history');
select test.as_person(current_setting('t.boss')::uuid);
select test.ok(pg_temp.reads('select api.activity(p_limit => 500)::text') <> 'leaks', 'Activity does not show a manager somebody else''s number');
select test.ok(pg_temp.reads($$select api.activity(p_q => 'ZZ-9001')::text$$) <> 'leaks', 'nor when it is searched for');
select test.ok(pg_temp.reads(format('select api.record_history(''person'', %L)::text', current_setting('t.a'))) <> 'leaks', 'nor does the person''s history');
select test.ok(pg_temp.reads($$select api.org()::text$$) <> 'leaks', 'nor the directory');
select test.raises($$select api.undo(current_setting('t.r3')::uuid)$$, '42501', 'a manager does not undo it');
select test.raises($$select api.undo(current_setting('t.r4')::uuid)$$, '42501', 'nor a change to their own');
