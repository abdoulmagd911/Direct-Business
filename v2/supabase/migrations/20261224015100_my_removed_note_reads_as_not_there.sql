-- Landing 64 (B16), found at the merge rehearsal of 23 Dec by the landing's own browser test, on its first run:
-- a note its author removed still opened at its own address AS IF IT WERE THERE — the whole note, with its boxes and
-- its Save — because my.note_get answered a removed note to its author. The page's "This note is not there", and the
-- button Landing 64 put on it (Open Recently deleted), were therefore never shown for the one case they were made
-- for: the author who has just removed the note.
--
-- my.note_get again, the statement the database held (20260930172400), word for word, with ONE line changed (marked):
-- a removed note reads as not there, for its author too. Nothing else changes: the removed note is still its
-- author's alone in Recently deleted (core.recently_deleted) and is restored from there or by Undo; who may see a
-- note that is there (my.note_visible) is untouched. No table, column, row, grant or signature changes.
-- Forward-only (V103). Test: DEL-07. Sabotage: a-removed-note-still-opens-for-its-author.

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
  -- Landing 64: was "(n.deleted_at is not null and n.person_id <> me)" — a removed note is not there for anyone
  if n.id is null or not my.note_visible(p_id, me) or n.deleted_at is not null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return my.note_row(n, me);
end
$$;
