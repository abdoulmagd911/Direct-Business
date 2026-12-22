-- Landing 69 — Activity (the review of 2 Dec, findings F-18, F-21 and F-22). Forward-only (V103). The whole change
-- log (api.activity) gains three things; nothing is written anywhere, and no row changes.
--
--   1. F-18 — a search. p_q narrows the log to the requests that say the typed words: in the reason, in the words
--      of the request's own line (its label's values), in the name of the person who made it, or in a value a
--      change wrote or replaced. Only changes the reader may see are searched (authz.can_see_as), so a search never
--      tells of a record the reader could not open. api.activity_total takes the same words, so the count under
--      "Show all" is the count of what was searched for.
--   2. F-21 — where a change lives. A contact, a side, a client ID, a note, a comment or a file has no page of its
--      own, so its line in the log opened nothing. Each request now says the record whose page shows its first
--      change (`home`): the organisation a contact belongs to, the task a comment is on, the record a file is
--      attached to. Named only when the reader may see that record.
--   3. F-22 — names for what a change points at. A change of a field that points at another record (a side's type
--      or tier, a contact's role, a task's organisation) carried the two ids, and the log showed "— → —". Each
--      request now carries the names of the records its changed fields point at (`names`, by id, in English and
--      Arabic). What a field points at is read from the database's own foreign keys, never from a list kept here.
--      A name is given for a settings list's entry (anyone reads those), and otherwise only when the reader may see
--      the record.
--
-- The signatures change (one trailing default), so the old ones are dropped first: create-or-replace with a new
-- parameter would leave the old signature standing as a second overload (the precedent: 20261112000003). The
-- bodies are otherwise as 20261112000003 left them, with only the marked lines added.

drop function if exists api.activity(uuid, text, timestamptz, timestamptz, int, text[], uuid);
drop function if exists audit.activity(uuid, text, timestamptz, timestamptz, int, text[], uuid);
drop function if exists api.activity_total(uuid, text, timestamptz, text[]);
drop function if exists audit.activity_total(uuid, text, timestamptz, text[]);

-- One row of any table of the workspace as it stands now — a removed row included — or nothing. The table's name
-- comes from the change log or from the database's own foreign keys, never from a caller: no one is granted this.
create function audit.row_as_json(p_table text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  rel regclass := pg_catalog.to_regclass(p_table);
  found jsonb;
begin
  if rel is null or p_id is null then
    return null;
  end if;
  execute pg_catalog.format('select pg_catalog.to_jsonb(t) from %s t where t.id = $1', rel) into found using p_id;
  return found;
exception when undefined_column or invalid_text_representation then
  return null;
end
$$;
comment on function audit.row_as_json(text, uuid) is 'Landing 69: one row of a workspace table as jsonb, for the change log''s own lookups (audit.home_of, audit.reference_word). Internal: granted to no one.';

-- The record whose page shows a row: the record a note, a comment or a file names outright; else, for a row of
-- that record's own family, the organisation, the task, the achievement, the plan or the opportunity it belongs to;
-- for a person's own rows (an e-mail, a level, a team), the person. Nothing when the row has no such record, when it
-- is that record itself, or when the reader may not see it.
create function audit.home_of(p_me uuid, p_table text, p_id uuid) returns jsonb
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
  if home_key is null or not authz.can_see_as(p_me, home_table, home_id) then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('entity', home_key, 'id', home_id);
exception when invalid_text_representation then
  return null;
end
$$;
comment on function audit.home_of(uuid, text, uuid) is 'Landing 69 (F-21): the record whose page shows a row — the organisation of a contact, the task of a comment, the record a file is attached to — as {entity, id}, for a reader who may see it; else null.';

-- The name of the record a field points at, in both languages. Which table the field points at is the database's
-- own foreign key. A settings list's entry is named for anyone (api.list gives those names to everyone); any other
-- record only for a reader who may see it; a table the registry does not know is never named.
create function audit.reference_word(p_me uuid, p_table text, p_field text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  rel regclass := pg_catalog.to_regclass(p_table);
  target text;
  e core.entity;
  r jsonb;
  en text;
  ar text;
begin
  if rel is null or p_id is null then
    return null;
  end if;
  select n.nspname || '.' || t.relname into target
  from pg_catalog.pg_constraint c
  join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  join pg_catalog.pg_class t on t.oid = c.confrelid
  join pg_catalog.pg_namespace n on n.oid = t.relnamespace
  where c.conrelid = rel and c.contype = 'f' and pg_catalog.cardinality(c.conkey) = 1 and a.attname = p_field
  limit 1;
  if target is null then
    return null;
  end if;
  select * into e from core.entity where table_name = target and active;
  if e.id is null or not (e.is_list or authz.can_see_as(p_me, target, p_id)) then
    return null;
  end if;
  r := audit.row_as_json(target, p_id);
  if r is null then
    return null;
  end if;
  en := coalesce(nullif(pg_catalog.btrim(r ->> 'name_en'), ''), nullif(pg_catalog.btrim(r ->> 'trade_name_en'), ''),
                 nullif(pg_catalog.btrim(r ->> 'full_name_en'), ''), nullif(pg_catalog.btrim(r ->> 'title'), ''),
                 nullif(pg_catalog.btrim(r ->> 'value_raw'), ''), nullif(pg_catalog.btrim(r ->> 'number'), ''),
                 nullif(pg_catalog.btrim(r ->> 'code'), ''), nullif(pg_catalog.btrim(r ->> 'label'), ''));
  ar := coalesce(nullif(pg_catalog.btrim(r ->> 'name_ar'), ''), nullif(pg_catalog.btrim(r ->> 'trade_name_ar'), ''),
                 nullif(pg_catalog.btrim(r ->> 'full_name_ar'), ''));
  if en is null and ar is null then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('en', en, 'ar', ar);
end
$$;
comment on function audit.reference_word(uuid, text, text, uuid) is 'Landing 69 (F-22): the name of the record a changed field points at ({en, ar}), found by the table''s own foreign key; for a settings list''s entry, or a record the reader may see; else null.';

-- Whether a change says the typed words: in a value it wrote or replaced. Ids, stamps and the version are not
-- words anyone types, and matching them would answer every search with noise.
create function audit.change_says(p_before jsonb, p_after jsonb, p_needle text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select exists (
    select 1
    from (select p_before as doc union all select p_after) d
    cross join lateral pg_catalog.jsonb_each_text(
      case when pg_catalog.jsonb_typeof(d.doc) = 'object' then d.doc else '{}'::jsonb end) kv
    where kv.value is not null
      and kv.key !~ '(^id$|_id$|_ids$|_at$|_by$|^version$)'
      and pg_catalog.strpos(pg_catalog.lower(kv.value), p_needle) > 0)
$$;
comment on function audit.change_says(jsonb, jsonb, text) is 'Landing 69 (F-18): true when a value a change wrote or replaced carries the needle (already lower-case); ids, stamps and versions are skipped.';

-- The words a search is run with: trimmed, lower-case; fewer than two characters is no search at all.
create function audit.search_needle(p_q text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case when pg_catalog.length(pg_catalog.btrim(coalesce(p_q, ''))) >= 2
              then pg_catalog.lower(pg_catalog.btrim(p_q)) end
$$;

-- Whether a request says the typed words, for this reader (F-18): its reason, the values of its own line, the name
-- of who made it, or a value one of its changes — one the reader may see — wrote or replaced.
create function audit.request_says(p_me uuid, p_request uuid, p_needle text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from audit.request q
    where q.id = p_request
      and (pg_catalog.strpos(pg_catalog.lower(coalesce(q.reason, '')), p_needle) > 0
           or exists (select 1 from pg_catalog.jsonb_each_text(
                        case when pg_catalog.jsonb_typeof(q.label_args) = 'object' then q.label_args else '{}'::jsonb end) kv
                      where pg_catalog.strpos(pg_catalog.lower(coalesce(kv.value, '')), p_needle) > 0)
           or exists (select 1 from core.person p where p.id = q.actor_id
                      and (pg_catalog.strpos(pg_catalog.lower(p.full_name_en), p_needle) > 0
                           or pg_catalog.strpos(pg_catalog.lower(coalesce(p.full_name_ar, '')), p_needle) > 0))
           or exists (select 1 from audit.change c
                      where c.request_id = q.id and audit.change_says(c.before, c.after, p_needle)
                        and authz.can_see_as(p_me, c.table_name, c.row_id))))
$$;
comment on function audit.request_says(uuid, uuid, text) is 'Landing 69 (F-18): true when a request says the needle to this reader — its reason, its line''s values, its maker''s name, or a value of a change the reader may see.';

create function audit.activity(p_actor uuid default null, p_entity text default null,
                               p_since timestamptz default null, p_before timestamptz default null,
                               p_limit int default 50, p_entities text[] default null,
                               p_before_id uuid default null,
                               -- Landing 69 (F-18)
                               p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
  tbls text[];
  -- Landing 69 (F-18)
  needle text := audit.search_needle(p_q);
begin
  if p_entities is not null and coalesce(array_length(p_entities, 1), 0) > 0 then
    select array_agg(e.table_name order by e.key) into tbls from core.entity e where e.key = any(p_entities);
    if coalesce(array_length(tbls, 1), 0) <> (select count(*)::int from (select distinct k from pg_catalog.unnest(p_entities) k) d) then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity',
        detail = (select k from pg_catalog.unnest(p_entities) k
                  where k not in (select e2.key from core.entity e2) limit 1);
    end if;
  elsif p_entity is not null then
    select array[e.table_name] into tbls from core.entity e where e.key = p_entity;
    if tbls is null then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity', detail = p_entity;
    end if;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(r order by (r ->> 'at')::timestamptz desc, r ->> 'request_id')
    from (
      select pg_catalog.jsonb_build_object(
               'request_id', q.id, 'at', q.at, 'happened_on', q.happened_on, 'actor_id', q.actor_id, 'kind', q.kind,
               'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'undone_by', q.undone_by,
               'undo_of', q.undo_of,
               'changes', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                    'entity', coalesce(e.key, c.table_name), 'id', c.row_id, 'action', c.action,
                                    'fields', c.fields, 'before', c.before, 'after', c.after) order by c.id)
                           from audit.change c left join core.entity e on e.table_name = c.table_name
                           where c.request_id = q.id and authz.can_see_as(me, c.table_name, c.row_id)),
               -- Landing 69 (F-21): the record whose page shows the request's first change
               'home', (select audit.home_of(me, c.table_name, c.row_id)
                        from audit.change c
                        where c.request_id = q.id and authz.can_see_as(me, c.table_name, c.row_id)
                        order by c.id limit 1),
               -- Landing 69 (F-22): the names of the records its changed fields point at, by id
               'names', (select pg_catalog.jsonb_object_agg(x.val, x.word)
                         from (select distinct on (v.val) v.val,
                                      audit.reference_word(me, c.table_name, f.field, v.val::uuid) as word
                               from audit.change c
                               cross join lateral pg_catalog.unnest(c.fields) f (field)
                               cross join lateral (values (c.before ->> f.field), (c.after ->> f.field)) v (val)
                               where c.request_id = q.id and c.action <> 'insert'
                                 and v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                 and authz.can_see_as(me, c.table_name, c.row_id)
                               order by v.val, c.id) x
                         where x.word is not null)) as r
      from audit.request q
      where (p_actor is null or q.actor_id = p_actor)
        and (p_since is null or q.at >= p_since)
        and (p_before is null or q.at < p_before
             or (p_before_id is not null and q.at = p_before and q.id > p_before_id))
        and (tbls is null or exists (select 1 from audit.change c where c.request_id = q.id
                                     and c.table_name = any(tbls)))
        and exists (select 1 from audit.change c where c.request_id = q.id
                    and authz.can_see_as(me, c.table_name, c.row_id))
        -- Landing 69 (F-18)
        and (needle is null or audit.request_says(me, q.id, needle))
      order by q.at desc, q.id
      limit greatest(1, least(coalesce(p_limit, 50), 500))
    ) page), '[]'::jsonb);
end
$$;

create function audit.activity_total(p_actor uuid default null, p_entity text default null,
                                     p_since timestamptz default null, p_entities text[] default null,
                                     -- Landing 69 (F-18)
                                     p_q text default null)
returns int
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
  tbls text[];
  -- Landing 69 (F-18)
  needle text := audit.search_needle(p_q);
begin
  if p_entities is not null and coalesce(array_length(p_entities, 1), 0) > 0 then
    select array_agg(e.table_name order by e.key) into tbls from core.entity e where e.key = any(p_entities);
    if coalesce(array_length(tbls, 1), 0) <> (select count(*)::int from (select distinct k from pg_catalog.unnest(p_entities) k) d) then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity',
        detail = (select k from pg_catalog.unnest(p_entities) k
                  where k not in (select e2.key from core.entity e2) limit 1);
    end if;
  elsif p_entity is not null then
    select array[e.table_name] into tbls from core.entity e where e.key = p_entity;
    if tbls is null then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity', detail = p_entity;
    end if;
  end if;
  return (select count(*)::int
          from audit.request q
          where (p_actor is null or q.actor_id = p_actor)
            and (p_since is null or q.at >= p_since)
            and (tbls is null or exists (select 1 from audit.change c where c.request_id = q.id
                                         and c.table_name = any(tbls)))
            and exists (select 1 from audit.change c where c.request_id = q.id
                        and authz.can_see_as(me, c.table_name, c.row_id))
            -- Landing 69 (F-18)
            and (needle is null or audit.request_says(me, q.id, needle)));
end
$$;

revoke all on function audit.row_as_json(text, uuid), audit.home_of(uuid, text, uuid),
  audit.reference_word(uuid, text, text, uuid), audit.change_says(jsonb, jsonb, text), audit.search_needle(text),
  audit.request_says(uuid, uuid, text), audit.activity(uuid, text, timestamptz, timestamptz, int, text[], uuid, text),
  audit.activity_total(uuid, text, timestamptz, text[], text) from public;
grant execute on function audit.activity(uuid, text, timestamptz, timestamptz, int, text[], uuid, text),
  audit.activity_total(uuid, text, timestamptz, text[], text) to authenticated;

-- The door (V124): the same trailing defaults, so every existing call keeps working.
create function api.activity(p_actor uuid default null, p_entity text default null,
                             p_since timestamptz default null, p_before timestamptz default null,
                             p_limit int default 50, p_entities text[] default null,
                             p_before_id uuid default null, p_q text default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select audit.activity(p_actor, p_entity, p_since, p_before, p_limit, p_entities, p_before_id, p_q) $$;

create function api.activity_total(p_actor uuid default null, p_entity text default null,
                                    p_since timestamptz default null, p_entities text[] default null,
                                    p_q text default null)
returns int
language sql stable security invoker set search_path = ''
as $$ select audit.activity_total(p_actor, p_entity, p_since, p_entities, p_q) $$;

revoke all on function api.activity(uuid, text, timestamptz, timestamptz, int, text[], uuid, text),
  api.activity_total(uuid, text, timestamptz, text[], text) from public;
grant execute on function api.activity(uuid, text, timestamptz, timestamptz, int, text[], uuid, text),
  api.activity_total(uuid, text, timestamptz, text[], text) to authenticated;
