-- V595: what the Undo of an addition may take back. An entry of a list was removed although records had begun to use it,
-- which the list's own door refuses (list.in_use); now the Undo is refused the same way. The Undo of a new role or team
-- was offered and then always refused; it switches the role or team off, unless somebody holds it. Forward only (V103).

-- Refuses the Undo of a request that would leave an entry, a role or a team removed while something still uses it. Asked
-- after the reverting, so what the same request added beside it no longer counts.
create function audit.refuse_in_use(p_request uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  c record;
  gone boolean;
  n bigint;
begin
  for c in
    select distinct x.table_name, x.row_id from audit.change x
    where x.request_id = p_request
      and case when x.table_name in ('core.role', 'core.team')
                 -- a team retired by its own door keeps its old work (D11); a role has no such door
                 then x.action = 'insert' or (x.table_name = 'core.role' and 'active' = any (x.fields))
               else x.action in ('insert', 'restore')
                    and exists (select 1 from core.entity e where e.table_name = x.table_name and e.is_list and e.active)
                    -- a stage and a project status have a rule of their own for what is in use (V364)
                    and not exists (select 1 from pg_catalog.pg_trigger g
                                    where g.tgrelid = pg_catalog.to_regclass(x.table_name) and g.tgname = 'in_use') end
  loop
    execute pg_catalog.format('select coalesce(pg_catalog.to_jsonb(t) ->> ''deleted_at'' is not null, false)
      or ($2 and not (pg_catalog.to_jsonb(t) ->> ''active'')::boolean) from %s t where t.id = $1',
      pg_catalog.to_regclass(c.table_name)) into gone using c.row_id, c.table_name in ('core.role', 'core.team');
    continue when not coalesce(gone, false);
    -- the levels and abilities given to a role or a team go quiet with it: only people and work hold it
    select coalesce(pg_catalog.sum((u ->> 'count')::bigint), 0) into n
    from pg_catalog.jsonb_array_elements(core.list_uses(c.table_name, c.row_id) -> 'uses') u
    where u ->> 'table' not in ('core.role_page_level', 'core.role_capability', 'core.team_page_level');
    if n > 0 then
      raise exception using errcode = 'P0001', message = 'list.in_use', detail = n::text;
    end if;
  end loop;
end
$$;
revoke all on function audit.refuse_in_use(uuid) from public;

create or replace function audit.revert_change(c audit.change, p_request uuid, p_undo uuid, me uuid) returns void
language plpgsql volatile security definer set search_path = '' set timezone = 'UTC'
as $$
declare
  cur jsonb;
  f text;
  since jsonb;
begin
  if c.action = 'delete' then
    raise exception using errcode = 'P0001', message = 'undo.cannot_undo_delete', detail = c.table_name;
  end if;
  execute pg_catalog.format('select pg_catalog.to_jsonb(t) from %s t where t.id = $1', pg_catalog.to_regclass(c.table_name))
    into cur using c.row_id;
  if cur is null then
    raise exception using errcode = 'P0001', message = 'undo.changed_since',
      detail = pg_catalog.jsonb_build_object('entity', c.table_name, 'id', c.row_id)::text;
  end if;
  if c.action in ('update', 'remove', 'restore') then
    foreach f in array c.fields loop
      if (cur -> f) is distinct from (c.after -> f) then
        since := audit.changed_since(c.table_name, c.row_id, c.id, f, array[p_request, p_undo]);
        raise exception using errcode = 'P0001', message = 'undo.changed_since',
          detail = coalesce(since, pg_catalog.jsonb_build_object('entity', c.table_name, 'id', c.row_id, 'field', f))::text;
      end if;
    end loop;
    perform audit.write_fields(c.table_name, c.row_id,
      (select coalesce(pg_catalog.jsonb_object_agg(k, c.before -> k), '{}'::jsonb) from pg_catalog.unnest(c.fields) k));
  elsif c.action = 'insert' then
    -- a role or a team has no removal of its own: taken back it is switched off, and its code is free again (V595)
    if c.table_name in ('core.role', 'core.team') then
      since := audit.changed_since(c.table_name, c.row_id, c.id, null, array[p_request, p_undo]);
      if since is not null or not (cur ->> 'active')::boolean then
        raise exception using errcode = 'P0001', message = 'undo.changed_since',
          detail = coalesce(since, pg_catalog.jsonb_build_object('entity', c.table_name, 'id', c.row_id))::text;
      end if;
      f := case c.table_name when 'core.role' then 'key' else 'code' end;
      perform audit.write_fields(c.table_name, c.row_id, pg_catalog.jsonb_build_object('active', false,
        f, (cur ->> f) || '_undone_' || pg_catalog.left(c.row_id::text, 8))
        || case when c.table_name = 'core.team' then pg_catalog.jsonb_build_object('retired_at', pg_catalog.now()) else '{}' end);
      return;
    end if;
    if not (cur ? 'deleted_at') then
      raise exception using errcode = 'P0001', message = 'undo.cannot_remove', detail = c.table_name;
    end if;
    since := audit.changed_since(c.table_name, c.row_id, c.id, null, array[p_request, p_undo]);
    if since is not null or cur ->> 'deleted_at' is not null then
      raise exception using errcode = 'P0001', message = 'undo.changed_since',
        detail = coalesce(since, pg_catalog.jsonb_build_object('entity', c.table_name, 'id', c.row_id))::text;
    end if;
    perform audit.write_fields(c.table_name, c.row_id,
      pg_catalog.jsonb_build_object('deleted_at', pg_catalog.now(), 'deleted_by', me, 'delete_reason', 'undo'));
  end if;
end
$$;

create or replace function audit.undo_ticketed(p_request uuid, p_ticket uuid)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.me();
  q audit.request;
  c audit.change;
  req uuid;
  holder text;
  resync uuid[];
  money boolean;
  twice text[];
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select * into q from audit.request where id = p_request for update;
  if q.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if q.kind in ('system', 'job') then
    raise exception using errcode = 'P0001', message = 'undo.not_undoable', detail = q.kind;
  end if;
  if q.undone_by is not null then
    raise exception using errcode = 'P0001', message = 'undo.already_undone';
  end if;
  if not exists (select 1 from audit.change x where x.request_id = q.id) then
    raise exception using errcode = 'P0001', message = 'undo.nothing_to_undo';
  end if;
  if not audit.undo_allowed(q, me) then
    raise exception using errcode = '42501', message = 'undo.not_allowed';
  end if;
  if audit.touches_sign_in(q.id) and not core.auth_ticket_take(p_ticket, 'undo', q.id::text) then
    raise exception using errcode = 'P0001', message = 'undo.via_admin_route', detail = '/auth/admin/undo';
  end if;
  -- a Finance entry brought back never counts beside another copy of the same document (V544)
  money := exists (select 1 from audit.change x where x.request_id = q.id
                   and x.table_name in ('finance.exclusion_rule', 'finance.invoice', 'work.import_record'));
  if money then
    twice := finance.twice_now();
  end if;
  req := audit.begin('undo', 'undo.done', pg_catalog.jsonb_build_object('request', q.id, 'label', q.label_key), null);
  begin
    for c in select * from audit.change x where x.request_id = q.id order by x.id desc loop
      perform audit.revert_change(c, q.id, req, me);
    end loop;
  exception when unique_violation then
    get stacked diagnostics holder = pg_exception_detail;
    raise exception using errcode = '23505', message = 'undo.blocked_by_duplicate', detail = holder;
  end;
  perform audit.refuse_in_use(q.id);
  if money then
    perform finance.refuse_twice(twice);
  end if;
  perform audit.undo_mark(q, req);
  -- an update logs only the fields it changed, so the person comes from the row itself
  select pg_catalog.array_agg(distinct x.pid) into resync
  from (select coalesce((c2.after ->> 'person_id')::uuid, (c2.before ->> 'person_id')::uuid,
                        (select e.person_id from core.person_email e where e.id = c2.row_id),
                        (select a.person_id from core.person_auth a where a.id = c2.row_id)) as pid
        from audit.change c2 where c2.request_id = q.id and c2.table_name in ('core.person_email', 'core.person_auth')
        union
        select c2.row_id from audit.change c2
        where c2.request_id = q.id and c2.table_name = 'core.person' and c2.fields && array['active', 'can_sign_in', 'kind']) x
  where x.pid is not null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req, 'undone', q.id,
                                       'auth_resync', coalesce(pg_catalog.to_jsonb(resync), '[]'::jsonb));
end
$$;

-- a status reason belongs to At risk or to Lost for good, whatever door writes it: the history of every change that names it
-- would otherwise say something else (the screen locks the choice already)
create function partner.status_reason_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked', detail = old.key;
  end if;
  return new;
end
$$;
create trigger kept before update on partner.side_status_reason for each row execute function partner.status_reason_kept();
