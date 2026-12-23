-- Landing 64 — records that show or keep the wrong thing (the review of 2 Dec, findings B14, B15 and B16).
--
-- 1. B14 · A restore brings back what its removal took with it. Removing a TEST task also removes its action
--    items, its helper links and the reminders of its follow-ups, all in one request (work.test_tasks_remove), and
--    Undo brings all of them back. Restore from Recently deleted brought back the task's own row only: the task
--    returned with no steps and no helpers. Now the restore also brings back every row the SAME removal request
--    removed that belongs to the record — a row that points at it (read from the database's own links between
--    tables, not from a list kept here) or a reminder of a note about it — inside the same request, so one Undo of
--    the restore takes all of it away again. A note restored the same way gets back the reminder that was removed
--    with it (B16). Never restored this way: another record removed in the same request (five tasks removed at
--    once are five restores), a row that was removed again later by a different request, a sign-in or access row
--    (those go through the admin route), and a row that would now collide with a live one (it stays removed).
-- 2. B15 · An open question on a removed record is not waiting on anybody: My day's "Waiting on me" and "Waiting
--    on others" list questions on records that are still there (core.record_live). Restoring the record brings its
--    question back to the list; nothing is written.
-- 3. B16 · Recently deleted names a row by the first name the ROW has. It took the first name column the table
--    has, so a My day note with no title was listed as a bare "My day note" that could be neither recognised nor
--    found by the search. It now reads by the first line of its words, then by its first checklist line — the
--    title My day itself shows for it (noteTitle).
--
-- core.restore_ticketed, work.open_asks and core.recently_deleted are the statements the database holds, word for
-- word, with only the marked lines changed; no signature, grant or setting changes. Two small internal helpers are
-- new and no request role may call them. No table, column or row changes. Forward-only (V103).

-- The first line of a text that has any words, trimmed; null when there is none.
create function core.first_line(p_text text) returns text
language sql immutable set search_path = ''
as $$
  select nullif(pg_catalog.btrim(l.line), '')
  from pg_catalog.regexp_split_to_table(coalesce(p_text, ''), E'[\r\n]+') with ordinality l(line, o)
  where pg_catalog.btrim(l.line) <> ''
  order by l.o limit 1
$$;
revoke all on function core.first_line(text) from public;

-- Whether a row belongs to a record: it points at the record through a link the database itself declares (a single
-- column foreign key onto the record's table that holds the record's id), or it is the reminder of a note written
-- about the record (a follow-up: my.note.about_table / about_id, which is not a declared link).
create function core.belongs_to(p_child_table text, p_child_id uuid, p_table text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  child regclass := pg_catalog.to_regclass(p_child_table);
  parent regclass := pg_catalog.to_regclass(p_table);
  col text;
  hit boolean;
begin
  if child is null or parent is null then
    return false;
  end if;
  for col in
    select a.attname
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
    where k.contype = 'f' and k.conrelid = child and k.confrelid = parent
      and pg_catalog.cardinality(k.conkey) = 1
  loop
    execute pg_catalog.format('select exists (select 1 from %s t where t.id = $1 and t.%I = $2)', child, col)
      into hit using p_child_id, p_id;
    if hit then
      return true;
    end if;
  end loop;
  if p_child_table = 'core.reminder' then
    return exists (select 1 from core.reminder r join my.note n on n.id = r.note_id
                   where r.id = p_child_id and n.about_table = p_table and n.about_id = p_id);
  end if;
  return false;
end
$$;
revoke all on function core.belongs_to(text, uuid, text, uuid) from public;

-- Brings back the rows the record's last removal took with it (see the header). Called inside the restore's own
-- request, after the record's own row is back; answers how many rows came back.
create function core.restore_companions(p_table text, p_id uuid) returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  req uuid;
  k record;
  still boolean;
  n int := 0;
begin
  select c.request_id into req
  from audit.change c
  where c.table_name = p_table and c.row_id = p_id and c.action = 'remove'
  order by c.id desc limit 1;
  if req is null then
    return 0;
  end if;
  for k in
    select c.table_name, c.row_id
    from audit.change c
    where c.request_id = req and c.action = 'remove'
      and not (c.table_name = p_table and c.row_id = p_id)
      and not (c.table_name = any (audit.access_tables()))
      -- removed by that request last: a row someone restored and removed again is that later removal's
      and req = (select c2.request_id from audit.change c2
                 where c2.table_name = c.table_name and c2.row_id = c.row_id and c2.action = 'remove'
                 order by c2.id desc limit 1)
    order by c.id
  loop
    if not core.belongs_to(k.table_name, k.row_id, p_table, p_id) then
      continue;
    end if;
    execute pg_catalog.format('select t.deleted_at is not null from %s t where t.id = $1',
                              pg_catalog.to_regclass(k.table_name))
      into still using k.row_id;
    if not coalesce(still, false) then
      continue;
    end if;
    begin
      perform audit.write_fields(k.table_name, k.row_id,
                                 '{"deleted_at": null, "deleted_by": null, "delete_reason": null}');
      n := n + 1;
    exception when unique_violation or exclusion_violation then
      -- a live row holds its place now: it stays removed, the record itself is still restored
      null;
    end;
  end loop;
  return n;
end
$$;
revoke all on function core.restore_companions(text, uuid) from public;

-- core.restore_ticketed as 20261109000032 left it, plus the marked line (and its count in the answer).
CREATE OR REPLACE FUNCTION core.restore_ticketed(p_entity text, p_id uuid, p_ticket uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e core.entity;
  me uuid := authz.me();
  days int := coalesce((core.setting_at('audit.recently_deleted_days', null, core.riyadh_today()) #>> '{}')::int, 30);
  gone timestamptz;
  who uuid;
  req uuid;
  holder text;
  resync uuid[];
  refused jsonb;
  with_it int := 0;
begin
  if p_entity = 'my_note' and authz.is_admin()
     and exists (select 1 from my.note n join core.person p2 on p2.id = n.person_id
                 where n.id = p_id and n.visibility = 'private' and not p2.can_sign_in) then
    select * into e from core.entity where key = p_entity and active;
    if e.id is null then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity', detail = p_entity;
    end if;
    if not exists (select 1 from my.note t where t.id = p_id) then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
  else
    e := core.can_see_record(p_entity, p_id);
  end if;
  if not exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass(e.table_name)
                   and a.attname = 'deleted_at' and not a.attisdropped) then
    raise exception using errcode = 'P0001', message = 'restore.not_removable', detail = p_entity;
  end if;
  execute pg_catalog.format('select t.deleted_at, t.deleted_by from %s t where t.id = $1', pg_catalog.to_regclass(e.table_name))
    into gone, who using p_id;
  if gone is null then
    raise exception using errcode = 'P0001', message = 'restore.not_removed';
  end if;
  if gone < core.clock() - pg_catalog.make_interval(days => days) then
    raise exception using errcode = 'P0001', message = 'restore.too_late', detail = days::text;
  end if;
  refused := core.restore_refusal(e.table_name, p_id, who);
  if refused is not null then
    raise exception using errcode = refused ->> 'errcode', message = refused ->> 'reason',
      detail = coalesce(refused ->> 'detail', '');
  end if;
  if e.table_name in ('core.person_email', 'core.person_auth')
     and not core.auth_ticket_take(p_ticket, 'restore', p_entity || ':' || p_id) then
    raise exception using errcode = 'P0001', message = 'restore.via_admin_route', detail = '/auth/admin/restore';
  end if;
  req := audit.begin('ui', 'record.restored', pg_catalog.jsonb_build_object('entity', p_entity), p_reason);
  begin
    perform audit.write_fields(e.table_name, p_id, '{"deleted_at": null, "deleted_by": null, "delete_reason": null}');
  exception when unique_violation or exclusion_violation then
    get stacked diagnostics holder = pg_exception_detail;
    raise exception using errcode = '23505', message = 'restore.blocked_by_duplicate', detail = holder;
  end;
  -- Landing 64 (B14): what the same removal took with the record comes back with it, in this one request
  with_it := core.restore_companions(e.table_name, p_id);
  if e.table_name in ('core.person_email', 'core.person_auth') then
    execute pg_catalog.format('select array[t.person_id] from %s t where t.id = $1', pg_catalog.to_regclass(e.table_name))
      into resync using p_id;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req, 'restored_with', with_it,
                                       'auth_resync', coalesce(pg_catalog.to_jsonb(resync), '[]'::jsonb));
end
$function$;

-- work.open_asks as 20261107130000 wrote it, plus the marked line in each list (B15).
CREATE OR REPLACE FUNCTION work.open_asks()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  return pg_catalog.jsonb_build_object(
    'to_me', coalesce((
      select pg_catalog.jsonb_agg(work.open_ask_row(c) order by c.created_at)
      from core.comment c
      where c.asked_to = me and c.question_open and c.deleted_at is null
        and core.record_live(c.entity_table, c.entity_id)
        and authz.can_see_as(me, c.entity_table, c.entity_id)), '[]'::jsonb),
    'by_me', coalesce((
      select pg_catalog.jsonb_agg(work.open_ask_row(c) order by c.created_at)
      from core.comment c
      where c.created_by = me and c.question_open and c.deleted_at is null
        and core.record_live(c.entity_table, c.entity_id)
        and authz.can_see_as(me, c.entity_table, c.entity_id)), '[]'::jsonb));
end
$function$;

-- core.recently_deleted as 20261125100000 left it, but for how a row is named (B16).
CREATE OR REPLACE FUNCTION core.recently_deleted(p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  days int := coalesce((core.setting_at('audit.recently_deleted_days', null, core.riyadh_today()) #>> '{}')::int, 30);
  lim int := greatest(1, least(coalesce(p_limit, 100), 500));
  sees_others boolean;
  e core.entity;
  label text;
  label_ar text;
  part jsonb;
  seen jsonb := '[]';
  keep jsonb := '[]';
  kept int := 0;
  acc jsonb := '[]';
  cand record;
  r record;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  -- what other people removed is listed only to those who may open Activity; everyone else, their own removals
  sees_others := coalesce(authz.level_of(me, 'activity') >= 'view', false);
  -- 1. only the tables with a removal logged in the window (a day's margin either side of the test clock), each with
  --    its ids; of those rows, the ones still removed in the window and not removed by the system: table, id, time
  --    — and, for someone without Activity, only the rows they removed themselves
  for cand in
    select x.id as ent_id, pg_catalog.array_agg(distinct c.row_id) as row_ids
    from audit.change c
    join core.entity x on x.table_name = c.table_name and x.active
    where c.action = 'remove'
      and c.at > least(core.clock(), pg_catalog.now()) - pg_catalog.make_interval(days => days + 1)
      and exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass(x.table_name)
                    and a.attname = 'deleted_at' and not a.attisdropped)
    group by x.id, x.key
    order by x.key
  loop
    select * into e from core.entity x where x.id = cand.ent_id;
    execute pg_catalog.format(
      'select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(''e'', $1, ''t'', $4, ''id'', t.id,'
      || ' ''at'', t.deleted_at)), ''[]''::jsonb) from %s t'
      || ' where t.id = any ($5) and t.deleted_at > core.clock() - pg_catalog.make_interval(days => $2)'
      || ' and not core.removed_by_system($4, t.id) and ($6 or t.deleted_by = $3)',
      pg_catalog.to_regclass(e.table_name))
      into part using e.id, days, me, e.table_name, cand.row_ids, sees_others;
    seen := seen || part;
  end loop;
  -- 2. newest first, the ones this person may see, until the page is full
  for r in
    select x from pg_catalog.jsonb_array_elements(seen) x order by (x ->> 'at')::timestamptz desc
  loop
    exit when kept >= lim;
    if core.deleted_visible(r.x ->> 't', (r.x ->> 'id')::uuid, me) then
      keep := keep || pg_catalog.jsonb_build_array(r.x);
      kept := kept + 1;
    end if;
  end loop;
  -- 3. only for those: the name (the first name column the table has) and whether it can be restored
  for cand in
    select (k ->> 'e')::uuid as ent_id, pg_catalog.array_agg((k ->> 'id')::uuid) as row_ids
    from pg_catalog.jsonb_array_elements(keep) k
    group by (k ->> 'e')::uuid
  loop
    select * into e from core.entity x where x.id = cand.ent_id;
    -- Landing 64 (B16): the first name the ROW has, not the first name column the table has — a note with no
    -- title reads by the first line of its words (as My day shows it), never as a row with no name
    select 'coalesce(' || pg_catalog.string_agg(pg_catalog.format('core.first_line(t.%I::text)', a.attname), ', ' order by w.o)
           || case when e.table_name = 'my.note' then ', core.first_line(t.items -> 0 ->> ''text'')' else '' end
           || ')' into label
    from pg_catalog.unnest(array['trade_name_en', 'title', 'name_en', 'full_name_en', 'original_name', 'key', 'value_raw',
                                 'body', 'email', 'ref', 'text', 'name']) with ordinality w(col, o)
    join pg_catalog.pg_attribute a on a.attrelid = pg_catalog.to_regclass(e.table_name) and a.attname = w.col
      and not a.attisdropped;
    select pg_catalog.format('t.%I::text', a.attname) into label_ar
    from pg_catalog.unnest(array['trade_name_ar', 'name_ar', 'full_name_ar']) with ordinality w(col, o)
    join pg_catalog.pg_attribute a on a.attrelid = pg_catalog.to_regclass(e.table_name) and a.attname = w.col
      and not a.attisdropped
    order by w.o limit 1;
    execute pg_catalog.format(
      'select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(''entity'', $1, ''id'', t.id, ''label'', %s,'
      || ' ''label_ar'', coalesce(%s, %s), ''deleted_at'', t.deleted_at, ''deleted_by'', t.deleted_by,'
      || ' ''reason'', t.delete_reason, ''can_restore'', z.refused is null,'
      || ' ''restore_blocked'', z.refused ->> ''reason'')), ''[]''::jsonb)'
      || ' from %s t cross join lateral (select core.restore_refusal($4, t.id, t.deleted_by) as refused) z'
      || ' where t.id = any ($5)',
      coalesce(label, 'null::text'), coalesce(label_ar, 'null::text'), coalesce(label, 'null::text'),
      pg_catalog.to_regclass(e.table_name))
      into part using e.key, days, me, e.table_name, cand.row_ids;
    acc := acc || part;
  end loop;
  return coalesce((select pg_catalog.jsonb_agg(x order by (x ->> 'deleted_at')::timestamptz desc)
                   from (select x from pg_catalog.jsonb_array_elements(acc) x
                         order by (x ->> 'deleted_at')::timestamptz desc
                         limit lim) y(x)), '[]'::jsonb);
end
$function$;
