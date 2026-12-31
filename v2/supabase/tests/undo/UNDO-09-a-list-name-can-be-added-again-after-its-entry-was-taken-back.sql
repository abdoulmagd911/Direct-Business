-- UNDO-09 — tracker row 196 (V901): an entry added to a list in Settings and taken back with Undo keeps its row, and with
-- it the key made from its name. The same name can be added again: it gets the next key. A key an entry in use holds is
-- refused as before, hidden or not. Every name is made up (rule 7).
-- Sabotage: supabase/tests/sabotage/a-name-taken-back-stays-taken.sql, a-key-in-use-is-given-another.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.add(p_list text, p_values text) returns jsonb language sql as $$
  select api.list_save(p_list, null, p_values::jsonb) $$;
create function pg_temp.keys(p_list text) returns text language sql as $$
  select string_agg(x ->> 'key', ',' order by x ->> 'key') from jsonb_array_elements(api.list(p_list, true)) x where x ->> 'key' like 'made_up%' $$;
grant execute on function pg_temp.add(text, text), pg_temp.keys(text) to authenticated;
select test.as_person(current_setting('t.admin')::uuid);

select set_config('t.one', pg_temp.add('commission_kind', '{"key":"made_up","name_en":"Made up","name_ar":"تجربة"}') ->> 'request_id', true);
select api.undo(current_setting('t.one')::uuid);
select test.eq(pg_temp.keys('commission_kind'), null::text, 'the Undo takes the entry off the list');
select set_config('t.two', pg_temp.add('commission_kind', '{"key":"made_up","name_en":"Made up","name_ar":"تجربة"}') ->> 'request_id', true);
select test.eq(pg_temp.keys('commission_kind'), 'made_up_2', 'the same name is added again, under the next key');
select api.undo(current_setting('t.two')::uuid);
select pg_temp.add('commission_kind', '{"key":"made_up","name_en":"Made up","name_ar":"تجربة"}');
select test.eq(pg_temp.keys('commission_kind'), 'made_up_3', 'and again after a second Undo');

-- a list whose keys are kept apart by kind
select set_config('t.stage', pg_temp.add('pipeline_lost_reason', '{"key":"made_up","kind":"corporate","name_en":"Made up","name_ar":"تجربة"}') ->> 'request_id', true);
select api.undo(current_setting('t.stage')::uuid);
select pg_temp.add('pipeline_lost_reason', '{"key":"made_up","kind":"corporate","name_en":"Made up","name_ar":"تجربة"}');
select test.eq(pg_temp.keys('pipeline_lost_reason'), 'made_up_2', 'a list kept by kind too');

-- in use, or hidden: refused as before
select pg_temp.add('commission_kind', '{"key":"made_up_live","name_en":"Made up live","name_ar":"تجربة قائمة"}');
select test.raises($$select pg_temp.add('commission_kind', '{"key":"made_up_live","name_en":"Made up live","name_ar":"تجربة قائمة"}')$$, '23505', 'a key an entry in use holds is still refused', 'list.key_taken');
