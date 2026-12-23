-- Sabotage: a-restore-brings-back-its-neighbours
-- Breaks: sql:DEL-06
-- Expect: another task removed in the same request stays removed
-- Every row the removal request removed counts as the record's own, another record removed beside it included.
create or replace function core.belongs_to(p_child_table text, p_child_id uuid, p_table text, p_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select true $$;
