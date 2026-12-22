-- Sabotage: a-home-is-named-to-anyone
-- Breaks: sql:HIST-04
-- Expect: a home is not named to a reader who may not see it
-- The record a row lives on is named whether or not the reader may see it.
create or replace function audit.home_of(p_me uuid, p_table text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r jsonb := audit.row_as_json(p_table, p_id);
  home_table text;
  home_id uuid;
  home_key text;
  col text;
  tbl text;
begin
  if r is null then
    return null;
  end if;
  if r ->> 'entity_table' is not null and r ->> 'entity_id' is not null then
    home_table := r ->> 'entity_table';
    home_id := (r ->> 'entity_id')::uuid;
  elsif p_table = 'core.file' then
    select l.entity_table, l.entity_id into home_table, home_id
    from core.file_link l where l.file_id = p_id order by l.created_at, l.id limit 1;
  else
    -- A row lives on the record of its own family: an organisation's rows (a contact, a side, a client ID) on the
    -- organisation, a task's rows (a comment, an action item, a helper) on the task, and so on. A row of another
    -- family that only mentions one — an invoice or a tender naming its organisation, a follow-up or a side's
    -- owner naming a person — does not live there, and is given no home here.
    for col, tbl in
      select x.col, x.tbl
      from (values (1, 'partner_id', 'partner.partner', 'partner.%'),
                   (2, 'task_id', 'work.task', 'work.%'),
                   (3, 'achievement_id', 'perf.achievement', 'perf.%'),
                   (4, 'plan_id', 'perf.plan', 'perf.%'),
                   (5, 'opportunity_id', 'pipeline.opportunity', 'pipeline.%'),
                   (6, 'person_id', 'core.person', 'core.person\_%')) x (ord, col, tbl, family)
      where p_table like x.family
      order by x.ord
    loop
      if r ->> col is not null then
        home_table := tbl;
        home_id := (r ->> col)::uuid;
        exit;
      end if;
    end loop;
  end if;
  if home_table is null or home_id is null or (home_table = p_table and home_id = p_id) then
    return null;
  end if;
  select e.key into home_key from core.entity e where e.table_name = home_table and e.active;
  if home_key is null then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('entity', home_key, 'id', home_id);
exception when invalid_text_representation then
  return null;
end
$$;
