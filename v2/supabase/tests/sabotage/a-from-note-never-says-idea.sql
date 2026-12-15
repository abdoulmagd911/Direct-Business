-- Sabotage: a-from-note-never-says-idea
-- Breaks: sql:NOTE-16
-- Expect: and says it was an idea
-- The note's answer leaves out whether it was an idea.
create or replace function my.from_note(p_table text, p_id uuid, p_reader uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title,
                                       'author_id', n.person_id, 'made_at', l.created_at)
  from my.note_link l join my.note n on n.id = l.note_id
  where l.entity_table = p_table and l.entity_id = p_id and l.deleted_at is null and n.deleted_at is null
    and core.record_live(p_table, p_id)
    and my.note_visible(n.id, p_reader)
$$;
