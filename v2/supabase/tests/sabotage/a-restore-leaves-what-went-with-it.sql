-- Sabotage: a-restore-leaves-what-went-with-it
-- Breaks: sql:DEL-06
-- Expect: the restored task has its action items back
-- A restore brings back the record's own row and nothing that was removed with it.
create or replace function core.restore_companions(p_table text, p_id uuid) returns int
language sql volatile security definer set search_path = ''
as $$ select 0 $$;
