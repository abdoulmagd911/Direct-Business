-- UNDO-09 — tracker row 196 (V901): an entry added to a list in Settings and taken back with Undo keeps its row, and with
-- it the key made from its name. The same name can be added again: it gets the next key. A key an entry in use holds is
-- refused as before, hidden or not. Every name is made up (rule 7).
-- Sabotage: supabase/tests/sabotage/a-name-taken-back-stays-taken.sql, a-key-in-use-is-given-another.sql,
-- a-name-in-use-under-the-next-key-is-added-twice.sql, a-name-with-a-number-stops-another.sql.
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
select test.raises($$select pg_temp.add('commission_kind', '{"key":"made_up","name_en":"Made up","name_ar":"تجربة"}')$$, '23505', 'a third time it is in use, and refused', 'list.key_taken');
select api.undo(current_setting('t.two')::uuid);
select pg_temp.add('commission_kind', '{"key":"made_up","name_en":"Made up","name_ar":"تجربة"}');
select test.eq(pg_temp.keys('commission_kind'), 'made_up_3', 'and again after a second Undo');
-- "Made up new 2" has a key that ends in a number of its own: it does not stop "Made up new" coming back
select set_config('t.new', pg_temp.add('commission_kind', '{"key":"made_up_new","name_en":"Made up new","name_ar":"تجربة"}') ->> 'request_id', true);
select api.undo(current_setting('t.new')::uuid);
select pg_temp.add('commission_kind', '{"key":"made_up_new_2","name_en":"Made up new 2","name_ar":"تجربة"}');
select pg_temp.add('commission_kind', '{"key":"made_up_new","name_en":"Made up new","name_ar":"تجربة"}');
select test.eq(pg_temp.keys('commission_kind'), 'made_up_3,made_up_new_2,made_up_new_3', 'another name with a number is another entry');

-- a list whose keys are kept apart by kind
select set_config('t.stage', pg_temp.add('pipeline_lost_reason', '{"key":"made_up","kind":"corporate","name_en":"Made up","name_ar":"تجربة"}') ->> 'request_id', true);
select api.undo(current_setting('t.stage')::uuid);
select pg_temp.add('pipeline_lost_reason', '{"key":"made_up","kind":"corporate","name_en":"Made up","name_ar":"تجربة"}');
select test.eq(pg_temp.keys('pipeline_lost_reason'), 'made_up_2', 'a list kept by kind too');

-- in use, or hidden: refused as before
select pg_temp.add('commission_kind', '{"key":"made_up_live","name_en":"Made up live","name_ar":"تجربة قائمة"}');
select test.raises($$select pg_temp.add('commission_kind', '{"key":"made_up_live","name_en":"Made up live","name_ar":"تجربة قائمة"}')$$, '23505', 'a key an entry in use holds is still refused', 'list.key_taken');
