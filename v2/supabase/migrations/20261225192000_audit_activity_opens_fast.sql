-- V790 — Activity opens fast however long the log is. A Head's or a Manager's page asked who may see each change one row
-- at a time, and went through the whole log on every open: about 45 seconds at 47,000 actions. Now the rows of one table
-- are asked about together (authz.can_see_among), the log is walked from its newest end and the walk stops when the
-- page is full (audit.newest_seen). Who sees what does not change: the rules asked are the ones named in core.entity,
-- and test.same_sight compares the two answers row by row.
-- The newest actions first, as Activity reads them: the page stops at the first ones it needs.
create index audit_request_newest on audit.request (at desc, id);

-- The set twin of authz.can_see_as (V790): which of these rows of one table the person may see. It asks the same rules,
-- named on the same registry row, in the same way: once for the table where the answer is one for all its rows, else
-- the rows together in one statement and not one at a time.
create function authz.can_see_among(p_person uuid, p_table text, p_ids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity;
  says text[] := '{}';
  seen uuid[];
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null or pg_catalog.cardinality(p_ids) = 0 then
    return '{}';
  end if;
  if not e.rule_only then
    if exists (select 1 from core.person p join core.role r on r.id = p.role_id
               where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null) then
      return p_ids;
    end if;
    if not e.private and e.page_key is distinct from 'settings.profile' then
      if e.level is not null then
        says := says || pg_catalog.format('%s($2, x.id, $1) >= ''view''::core.level',
                                          pg_catalog.to_regprocedure(e.level || '(text, uuid, uuid)')::regproc);
      elsif e.page_key is not null and authz.level_of(p_person, e.page_key) >= 'view' then
        return p_ids;
      end if;
    end if;
    if pg_catalog.strpos(e.owners, '.') > 0 then
      says := says || pg_catalog.format('$1 in (select %s(x.id))',
                                        pg_catalog.to_regprocedure(e.owners || '(uuid)')::regproc);
    elsif e.owners is not null then
      says := says || pg_catalog.format('exists (select 1 from %s t where t.id = x.id and t.%I = $1)',
                                        pg_catalog.to_regclass(p_table), e.owners);
    end if;
  end if;
  if e.visible is not null then
    says := says || pg_catalog.format('%s(x.id, $1)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc);
  end if;
  if pg_catalog.cardinality(says) = 0 then
    return '{}';
  end if;
  execute 'select pg_catalog.array_agg(x.id) from pg_catalog.unnest($3) x (id) where '
          || pg_catalog.array_to_string(says, ' or ')
    into seen using p_person, p_table, p_ids;
  return coalesce(seen, '{}');
end
$$;

-- Does a request say the searched words in its own line: its reason or the names its label carries. What its changes say
-- is asked apart, because a change counts only for a reader who may see it.
create function audit.request_line_says(p_reason text, p_label_args jsonb, p_needle text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select pg_catalog.strpos(pg_catalog.lower(coalesce(p_reason, '')), p_needle) > 0
      or exists (select 1 from pg_catalog.jsonb_each_text(
                   case when pg_catalog.jsonb_typeof(p_label_args) = 'object' then p_label_args else '{}'::jsonb end) kv
                 where pg_catalog.strpos(pg_catalog.lower(coalesce(kv.value, '')), p_needle) > 0)
$$;

-- The newest requests the reader may see, at most p_most of them: the log is walked from its newest end in steps, and
-- the walk ends when it has enough, so a longer history does not make the page slower.
create function audit.newest_seen(p_me uuid, p_most int, p_actor uuid, p_tables text[], p_since timestamptz,
                                  p_before timestamptz, p_before_id uuid, p_needle text) returns uuid[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  found_ids uuid[] := '{}';
  step uuid[];
  step_size int := case when p_needle is null then greatest(200, p_most + p_most / 5) else 5000 end;
  last_at timestamptz := 'infinity';
  last_id uuid;
  -- a quote, a backslash or a control character is written another way in a row's text than in its field
  plain boolean := p_needle !~ '["\\[:cntrl:]]';
  -- who the words name: a search finds what a person did by the person's name
  named uuid[];
begin
  if p_needle is not null then
    select pg_catalog.array_agg(p.id) into named from core.person p
    where pg_catalog.strpos(pg_catalog.lower(p.full_name_en), p_needle) > 0
       or pg_catalog.strpos(pg_catalog.lower(coalesce(p.full_name_ar, '')), p_needle) > 0;
  end if;
  loop
    select pg_catalog.array_agg(s.id order by s.at desc, s.id) into step
    from (select q.id, q.at from audit.request q
          where q.at <= last_at and (last_id is null or q.at < last_at or q.id > last_id)
            and (p_actor is null or q.actor_id = p_actor)
            and (p_since is null or q.at >= p_since)
            and (p_before is null or q.at < p_before
                 or (p_before_id is not null and q.at = p_before and q.id > p_before_id))
            and (p_tables is null or exists (select 1 from audit.change c where c.request_id = q.id
                                             and c.table_name = any(p_tables)))
          order by q.at desc, q.id limit step_size) s;
    exit when step is null;
    found_ids := found_ids || coalesce((
      with c as materialized (
        select c.request_id, c.table_name, c.row_id
        from (select q.id, coalesce(q.actor_id = any(named), false)
                           or audit.request_line_says(q.reason, q.label_args, p_needle) as says
              from pg_catalog.unnest(step) s (id) join audit.request q on q.id = s.id offset 0) q
        join audit.change c on c.request_id = q.id
        where p_needle is null
           or q.says
           -- the whole row's text first, which is quick: a word it does not hold is in none of its fields
           or ((not plain or pg_catalog.strpos(pg_catalog.lower(coalesce(c.before::text, '')), p_needle) > 0
                or pg_catalog.strpos(pg_catalog.lower(coalesce(c.after::text, '')), p_needle) > 0)
               and audit.change_says(audit.shown(c.table_name, c.before), audit.shown(c.table_name, c.after), p_needle))),
      seen as materialized (
        select t.table_name, x.row_id
        from (select c.table_name, pg_catalog.array_agg(distinct c.row_id) as ids from c group by c.table_name) t
        cross join lateral pg_catalog.unnest(authz.can_see_among(p_me, t.table_name, t.ids)) x (row_id))
      select pg_catalog.array_agg(s.id order by s.n)
      from pg_catalog.unnest(step) with ordinality s (id, n)
      where s.id in (select c.request_id from c join seen using (table_name, row_id))), '{}');
    exit when pg_catalog.cardinality(found_ids) >= p_most or pg_catalog.cardinality(step) < step_size;
    select q.at, q.id into last_at, last_id from audit.request q where q.id = step[step_size];
    step_size := least(step_size * 2, 5000);
  end loop;
  return found_ids[1:p_most];
end
$$;

-- The tables behind the record types asked for; null when none is asked for, and an unknown type is refused.
create function audit.asked_tables(p_entity text, p_entities text[]) returns text[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  tbls text[];
begin
  if coalesce(pg_catalog.cardinality(p_entities), 0) > 0 then
    select pg_catalog.array_agg(e.table_name order by e.key) into tbls from core.entity e where e.key = any(p_entities);
    if coalesce(pg_catalog.cardinality(tbls), 0)
       <> (select count(*)::int from (select distinct k from pg_catalog.unnest(p_entities) k) d) then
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
  return tbls;
end
$$;

create or replace function audit.activity(p_actor uuid default null, p_entity text default null,
                               p_since timestamptz default null, p_before timestamptz default null,
                               p_limit int default 50, p_entities text[] default null,
                               p_before_id uuid default null, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
  page uuid[] := audit.newest_seen(me, greatest(1, least(coalesce(p_limit, 50), 501)), p_actor,
                                   audit.asked_tables(p_entity, p_entities), p_since, p_before, p_before_id,
                                   audit.search_needle(p_q));
begin
  return coalesce((
    with c as materialized (
      select c.* from audit.change c where c.request_id = any(page)),
    seen as materialized (
      select t.table_name, x.row_id
      from (select c.table_name, pg_catalog.array_agg(distinct c.row_id) as ids from c group by c.table_name) t
      cross join lateral pg_catalog.unnest(authz.can_see_among(me, t.table_name, t.ids)) x (row_id)),
    shown as materialized (
      select c.* from c join seen using (table_name, row_id)),
    changes as (
      select c.request_id,
             pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'entity', coalesce(e.key, c.table_name), 'id', c.row_id, 'action', c.action,
               'fields', audit.shown_fields(c.table_name, c.fields),
               'before', audit.shown(c.table_name, c.before), 'after', audit.shown(c.table_name, c.after)) order by c.id) as list
      from shown c left join core.entity e on e.table_name = c.table_name
      group by c.request_id),
    -- Landing 69 (F-21): the record whose page shows the request's first change
    home as (
      select f.request_id, audit.home_of(me, f.table_name, f.row_id) as home
      from (select distinct on (c.request_id) c.request_id, c.table_name, c.row_id from shown c order by c.request_id, c.id) f),
    -- Landing 69 (F-22): the names of the records its changed fields point at, by id; each asked once for the page
    points as materialized (
      select distinct on (c.request_id, v.val) c.request_id, c.table_name, f.field, v.val
      from shown c
      cross join lateral pg_catalog.unnest(c.fields) with ordinality f (field, n)
      cross join lateral (values (1, c.before ->> f.field), (2, c.after ->> f.field)) v (n, val)
      where c.action <> 'insert'
        and v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      order by c.request_id, v.val, c.id, f.n, v.n),
    words as materialized (
      select d.table_name, d.field, d.val, audit.reference_word(me, d.table_name, d.field, d.val::uuid) as word
      from (select distinct p.table_name, p.field, p.val from points p) d),
    names as (
      select p.request_id, pg_catalog.jsonb_object_agg(p.val, w.word) as list
      from points p join words w using (table_name, field, val)
      where w.word is not null
      group by p.request_id)
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'request_id', q.id, 'at', q.at, 'happened_on', q.happened_on, 'actor_id', q.actor_id, 'kind', q.kind,
             'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'undone_by', q.undone_by,
             'undo_of', q.undo_of, 'changes', changes.list, 'home', home.home, 'names', names.list)
             order by q.at desc, q.id)
    from audit.request q
    left join changes on changes.request_id = q.id
    left join home on home.request_id = q.id
    left join names on names.request_id = q.id
    where q.id = any(page)), '[]'::jsonb);
end
$$;

-- How many changes wait, up to one more than a page. The page no longer asks (it reads one more than it shows); a page
-- still open from the version before does, and needs only to know whether older ones wait. The count of a long log is
-- not made: it took a walk through all of it.
create or replace function audit.activity_total(p_actor uuid default null, p_entity text default null,
                                     p_since timestamptz default null, p_entities text[] default null,
                                     p_q text default null) returns int
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
begin
  return pg_catalog.cardinality(audit.newest_seen(me, 501, p_actor, audit.asked_tables(p_entity, p_entities), p_since,
                                                  null, null, audit.search_needle(p_q)));
end
$$;

drop function audit.request_says(uuid, uuid, text);

revoke all on function authz.can_see_among(uuid, text, uuid[]), audit.request_line_says(text, jsonb, text),
  audit.newest_seen(uuid, int, uuid, text[], timestamptz, timestamptz, uuid, text), audit.asked_tables(text, text[])
  from public;
