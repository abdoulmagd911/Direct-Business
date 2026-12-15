-- Landing 61 — the task shows the idea it became (the owner's yes, 15 Dec 2026; V433 Turn into, V454 privacy, V632).
--
-- A record made from a note already says so to a reader who may see the note (`api.from_note`: the chip "From note"
-- on an achievement or a partner's timeline). This adds one fact to that answer: whether the note was an idea, so the
-- chip can say "From idea" — the first link of the chain idea → task → achievement → KPI. Nothing about who may see
-- the note changes: a private idea is still its author's alone (V454), so the chip still shows to the author only.
-- Forward-only (V103). No row changes; the grants snapshot is unchanged (the function exists already).
create or replace function my.from_note(p_table text, p_id uuid, p_reader uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('id', n.id, 'kind', n.kind, 'idea', n.idea, 'title', n.title,
                                       'author_id', n.person_id, 'made_at', l.created_at)
  from my.note_link l join my.note n on n.id = l.note_id
  where l.entity_table = p_table and l.entity_id = p_id and l.deleted_at is null and n.deleted_at is null
    and core.record_live(p_table, p_id)
    and my.note_visible(n.id, p_reader)
$$;
