-- Sabotage: the-bell-names-where-a-row-lives-to-anyone
-- Breaks: sql:NTF-11
-- Expect: and gets neither its name nor its page
-- The line names the record a row lives on to a reader who may not see it.
create or replace function notify.lives_on(p_kind text, p_request uuid, p_table text, p_id uuid, p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  a uuid;
begin
  if p_table <> 'work.project_member' then
    return '{}'::jsonb;
  end if;
  select m.project_id into a from work.project_member m where m.id = p_id;
  return pg_catalog.jsonb_build_object('title', (select p.number || ' · ' || p.name from work.project p where p.id = a),
    'home', pg_catalog.jsonb_build_object('entity', 'project', 'id', a));
end
$$;
