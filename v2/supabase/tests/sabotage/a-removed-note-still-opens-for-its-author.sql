-- Sabotage: a-removed-note-still-opens-for-its-author
-- Breaks: sql:DEL-07
-- Expect: a removed note is not there at its own address, for its author too
-- The note's own read answers a removed note to its author (the function as 20260930172400 left it): the page of a
-- note just removed draws the whole note, and never the "not there" page with its way to Recently deleted.
create or replace function my.note_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  n my.note;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select * into n from my.note where id = p_id;
  if n.id is null or not my.note_visible(p_id, me) or (n.deleted_at is not null and n.person_id <> me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return my.note_row(n, me);
end
$$;
