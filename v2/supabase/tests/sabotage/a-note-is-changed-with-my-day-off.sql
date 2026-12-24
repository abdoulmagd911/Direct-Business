-- Sabotage: a-note-is-changed-with-my-day-off
-- Breaks: sql:MOD-01
-- Expect: My day off: refused to its owner
-- A note is changed by its writer while My day is off (V848).
create or replace function my.note_mine(p_id uuid)
 RETURNS my.note
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
  n my.note;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select * into n from my.note where id = p_id and deleted_at is null;
  if n.id is null or not my.note_visible(p_id, me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if n.person_id <> me then
    raise exception using errcode = '42501', message = 'note.not_yours';
  end if;
  return n;
end
$$;
