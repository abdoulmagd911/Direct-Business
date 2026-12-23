-- Sabotage: a-restored-note-comes-back-without-its-reminder
-- Breaks: sql:DEL-07
-- Expect: and its reminder is waiting again
-- A restore brings back the record's own row and nothing that was removed with it.
create or replace function core.restore_companions(p_table text, p_id uuid) returns int
language sql volatile security definer set search_path = ''
as $$ select 0 $$;
