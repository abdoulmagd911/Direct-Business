-- V825 (tracker row 44): a note its author removed reads as not there at its own address, for its author too.
-- Until now my.note_get answered a removed note to its author, so its page drew the whole note, with Save, as if it
-- were there, and the "This note is not there" page with Open Recently deleted never showed to the one person it was
-- made for (Landing 64, B16).
--
-- my.note_get as 20260930172400 left it, with ONE line changed (marked). Unchanged: the removed note is listed to its
-- author alone in Recently deleted and comes back by Restore or Undo; who sees a note that is there
-- (my.note_visible). No table, row, grant or signature changes. Forward-only (V103).
-- Test: DEL-07. Sabotage: a-removed-note-still-opens-for-its-author.

-- One note, for whoever may see it.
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
  -- V825: was "(n.deleted_at is not null and n.person_id <> me)"
  if n.id is null or not my.note_visible(p_id, me) or n.deleted_at is not null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return my.note_row(n, me);
end
$$;
