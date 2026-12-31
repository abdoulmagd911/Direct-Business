-- Sabotage: a-bell-line-on-a-note-names-nothing
-- Breaks: sql:NTF-11
-- Expect: a task added to my organisation is named
-- A line on a note names nothing and opens nothing (before V858).
create or replace function notify.lives_on(p_kind text, p_request uuid, p_table text, p_id uuid, p_person uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$ select '{}'::jsonb $$;
