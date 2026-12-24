-- Sabotage: an-older-file-overwrites-a-newer-status
-- Breaks: sql:IMP-15
-- Expect: an older file fills what is empty and overwrites nothing
-- The time of a status is not read, so the file imported last wins, however old it is (V541, D21).
create or replace function work.status_older(p_new timestamptz, p_stored timestamptz) returns boolean
language sql immutable set search_path = ''
as $$ select false $$;
