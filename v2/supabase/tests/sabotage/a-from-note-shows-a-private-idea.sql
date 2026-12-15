-- Sabotage: a-from-note-shows-a-private-idea
-- Breaks: sql:NOTE-16
-- Expect: but is shown no note: a private idea is its author's alone
-- Anyone who may see the record is shown the note it came from, private or not.
create or replace function my.from_note(p_table text, p_id uuid, p_reader uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('id', n.id, 'kind', n.kind, 'idea', n.idea, 'title', n.title,
                                       'author_id', n.person_id, 'made_at', l.created_at)
  from my.note_link l join my.note n on n.id = l.note_id
  where l.entity_table = p_table and l.entity_id = p_id and l.deleted_at is null and n.deleted_at is null
    and core.record_live(p_table, p_id)
$$;
