-- V847 to V849 (tracker row 32; carries out V513 and V515): one on/off switch per module, in Settings › Modules.
--
--   core.module_switch       one row per module that was ever switched; no row = on. An admin's, logged and undoable
--   core.switch_of           which switch a module follows: none for the core (Partners, People & access, Settings and
--                            Activity), Appraisal's for the Career view, its own for every other, also one added later
--   core.page_off, table_off whether a page, or a table's records, belong to a module that is off
--   core.modules_off         the switches that are off now (api.me hands them to the browser)
--   api.modules, api.module_set   the list for the screen, and the one door that changes it
-- "Off" is decided in one place, authz.level_of: every page of the module answers none for everyone, admins included, so
-- the menu, the +, the buttons, Ctrl K, the other pages' blocks and every read and write follow without a rule of their own.
-- What did not ask a level (an admin's or an owner's shortcut to a record, undo, restore, the bell, the nightly jobs) is
-- changed below. No row of any module is touched. Forward-only (V103): every function changed here is the statement the
-- database held, with only the lines of this feature added.
-- Tests: supabase/tests/settings/mod_01_module_switch.sql.

create table core.module_switch (
  id uuid primary key default gen_random_uuid(),
  module_key text not null check (module_key ~ '^[a-z][a-z0-9_]*$'),
  enabled boolean not null,
  reason text check (pg_catalog.btrim(reason) <> '' and pg_catalog.length(reason) <= 500),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint module_switch_off_has_a_reason check (enabled or reason is not null)
);
comment on table core.module_switch is
  'V847: whether a module is on. No row = on; off closes its pages to everyone and keeps every record as it is.';
create unique index module_switch_one on core.module_switch (module_key) where deleted_at is null;
alter table core.module_switch enable row level security;
select audit.track('core.module_switch'::regclass);
select core.index_foreign_keys('core');

create function core.switch_of(p_module text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case when p_module in ('partners', 'org', 'settings') then null
              when p_module = 'career' then 'appraisal'
              else p_module end
$$;
comment on function core.switch_of(text) is
  'V847: the switch a module follows; null for the core, which has none. The Career view is read from appraisals, so it goes with them.';

create function core.modules_off() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(s.module_key order by s.module_key), '[]'::jsonb)
  from core.module_switch s where not s.enabled and s.deleted_at is null
$$;

create function core.page_off(p_page text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from core.module_switch s join core.page pg on pg.key = p_page
                 where not s.enabled and s.deleted_at is null
                   and pg.key not like 'settings.%' and s.module_key = core.switch_of(pg.module))
$$;
comment on function core.page_off(text) is
  'V847: the page belongs to a module that is off. A module''s Settings page stays open: that is setup, not the module.';

create function core.table_off(p_table text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from core.module_switch s
                 where not s.enabled and s.deleted_at is null
                   and s.module_key = coalesce(
                     (select core.switch_of(pg.module) from core.entity e join core.page pg on pg.key = e.page_key
                      where e.table_name = p_table and pg.key not like 'settings.%'),
                     -- the records that stand on no page of their own
                     case when p_table = 'core.reminder' or p_table like 'my.%' then 'my_day'
                          when p_table like 'report.%' then 'reports'
                          when p_table like 'overview.%' then 'overview' end))
$$;
comment on function core.table_off(text) is 'V847: the table''s records belong to a module that is off.';

create function core.modules() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform authz.require('settings.modules', 'full');
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'key', m.key, 'pages', m.pages, 'on', coalesce(s.enabled, true), 'reason', s.reason,
             'changed_at', coalesce(s.updated_at, s.created_at),
             'by_en', p.full_name_en, 'by_ar', p.full_name_ar) order by m.first, m.key)
    from (select core.switch_of(pg.module) as key,
                 pg_catalog.min(pg.nav_order) filter (where pg.module = core.switch_of(pg.module)) as first,
                 pg_catalog.jsonb_agg(pg.key order by pg.module <> core.switch_of(pg.module), pg.nav_order, pg.key) as pages
          from core.page pg
          where pg.active and pg.key not like 'settings.%' and core.switch_of(pg.module) is not null
          group by 1) m
    left join core.module_switch s on s.module_key = m.key and s.deleted_at is null
    left join core.person p on p.id = coalesce(s.updated_by, s.created_by)), '[]'::jsonb);
end
$$;

create function core.module_set(p_module text, p_on boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.modules', 'full');
  why text := nullif(pg_catalog.btrim(p_reason), '');
  x core.module_switch;
  req uuid;
begin
  if p_on is null or not exists (select 1 from core.page pg
                                 where pg.active and pg.key not like 'settings.%' and core.switch_of(pg.module) = p_module) then
    raise exception using errcode = 'P0002', message = 'module.no_switch', detail = p_module;
  end if;
  if not p_on then
    why := core.access_reason(p_reason);
  end if;
  if pg_catalog.length(why) > 500 then
    raise exception using errcode = 'P0001', message = 'module.reason_too_long';
  end if;
  select * into x from core.module_switch s where s.module_key = p_module and s.deleted_at is null for update;
  if coalesce(x.enabled, true) = p_on then
    return pg_catalog.jsonb_build_object('on', p_on, 'request_id', null);
  end if;
  req := audit.begin('ui', case when p_on then 'module.switched_on' else 'module.switched_off' end,
                     pg_catalog.jsonb_build_object('module', p_module), why);
  if x.id is null then
    insert into core.module_switch (module_key, enabled, reason) values (p_module, p_on, why);
  else
    update core.module_switch set enabled = p_on, reason = why where id = x.id;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('on', p_on, 'request_id', req);
end
$$;

create function api.modules() returns jsonb
language sql stable set search_path = ''
as $$ select core.modules() $$;
create function api.module_set(p_module text, p_on boolean, p_reason text default null) returns jsonb
language sql set search_path = ''
as $$ select core.module_set(p_module, p_on, p_reason) $$;

revoke all on function core.switch_of(text), core.modules_off(), core.page_off(text), core.table_off(text), core.modules(),
  core.module_set(text, boolean, text), api.modules(), api.module_set(text, boolean, text) from public;
grant execute on function core.modules(), core.module_set(text, boolean, text), api.modules(),
  api.module_set(text, boolean, text) to authenticated;

-- ================================================================ what asked no level, or answers for one
-- the one door every page, menu, search and command asks: a page of a module that is off is closed to everyone, admins too
create or replace function authz.level_of(p_person uuid, p_page text)
 RETURNS core.level
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  return coalesce((
    select case
             when r.is_admin then (select pg_catalog.max(l) from pg_catalog.unnest(pg.levels_allowed) l)
             when authz.is_settings_page(pg.key) then 'none'::core.level
             else coalesce(
               (select l.level from core.person_page_level l
                 where l.person_id = p.id and l.page_key = pg.key and l.deleted_at is null),
               (select pg_catalog.max(l.level) from core.team_page_level l join core.team t on t.id = l.team_id
                 where l.page_key = pg.key and l.deleted_at is null and t.active
                   and (l.team_id = p.team_id
                        or exists (select 1 from core.person_team_assist a
                                   where a.person_id = p.id and a.team_id = l.team_id and a.deleted_at is null))),
               (select l.level from core.role_page_level l
                 where l.role_id = p.role_id and l.page_key = pg.key and l.deleted_at is null),
               'none'::core.level)
           end
    from core.person p
    join core.page pg on pg.key = p_page and pg.active
                     and (pg.key like 'settings.%'
                          or not exists (select 1 from core.module_switch s
                                         where not s.enabled and s.deleted_at is null
                                           and s.module_key = core.switch_of(pg.module)))
    left join core.role r on r.id = p.role_id
    where p.id = p_person and p.kind = 'staff' and p.active and p.can_sign_in and p.deleted_at is null
  ), 'none'::core.level);
end
$$;

-- and so is an extra right that belongs to one of its pages
create or replace function authz.can_of(p_person uuid, p_capability text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  return coalesce((
    select case
             when r.is_admin then true
             else coalesce(
               (select x.granted from core.person_capability x
                 where x.person_id = p.id and x.capability_key = c.key and x.deleted_at is null),
               (select x.granted from core.role_capability x
                 where x.role_id = p.role_id and x.capability_key = c.key and x.deleted_at is null),
               false)
           end
    from core.person p
    join core.capability c on c.key = p_capability and c.active and not core.page_off(c.page_key)
    left join core.role r on r.id = p.role_id
    where p.id = p_person and p.kind = 'staff' and p.active and p.can_sign_in and p.deleted_at is null
  ), false);
end
$$;

-- a refusal says why: the module is off, not "you need more access"
create or replace function authz.require(p_page text, p_level core.level)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  -- V656: no access change while switched to a TEST user: nothing above view on a Settings page but one's own profile
  if p_page like 'settings.%' and p_page <> 'settings.profile' and p_level > 'view' and authz.switched_by() is not null then
    raise exception using errcode = '42501', message = 'test_switch.no_access_change';
  end if;
  if core.page_off(p_page) then
    raise exception using errcode = '42501', message = 'module.switched_off',
      detail = pg_catalog.jsonb_build_object('page', p_page)::text;
  end if;
  if authz.level_of(me, p_page) < p_level then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', p_page, 'level', p_level)::text;
  end if;
  return me;
end
$$;

-- a record of a module that is off is seen by nobody: not by its owner, not by an admin
create or replace function authz.can_see_as(p_person uuid, p_table text, p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  e core.entity;
  ok boolean;
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null then
    return false;
  end if;
  if core.table_off(p_table) then
    return false;
  end if;
  if e.rule_only then
    execute pg_catalog.format('select %s($1, $2)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc)
      into ok using p_id, p_person;
    return coalesce(ok, false);
  end if;
  if exists (select 1 from core.person p join core.role r on r.id = p.role_id
             where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null) then
    return true;
  end if;
  if e.visible is not null then
    execute pg_catalog.format('select %s($1, $2)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc)
      into ok using p_id, p_person;
    if coalesce(ok, false) then
      return true;
    end if;
  end if;
  if p_person = any (core.owners_of(p_table, p_id)) then
    return true;
  end if;
  return not e.private and (e.page_key is not null or e.level is not null)
         and e.page_key is distinct from 'settings.profile'
         and authz.record_level(p_person, p_table, p_id) >= 'view';
end
$$;

-- the same rule for many records at once
create or replace function authz.can_see_among(p_person uuid, p_table text, p_ids uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  e core.entity;
  says text[] := '{}';
  seen uuid[];
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null or pg_catalog.cardinality(p_ids) = 0 or core.table_off(p_table) then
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

-- and changed by nobody
create or replace function core.may_write(p_table text, p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
  e core.entity;
  lv core.level;
begin
  select * into e from core.entity where table_name = p_table and active;
  if me is null or e.id is null or core.table_off(p_table) then
    return false;
  end if;
  if authz.is_admin() then
    return true;
  end if;
  -- A discount code's files are the codes page's: only a Full codes reader may change them (the upload is gated
  -- on Full in the UI). Added acceptance, not a replacement — the rule below still applies.
  if p_table = 'partner.identifier'
     and exists (select 1 from partner.identifier i where i.id = p_id and i.kind = 'discount_code')
     and authz.level_of(me, 'codes') = 'full' then
    return true;
  end if;
  lv := case when e.page_key is null and e.level is null then 'own'::core.level
             else authz.record_level(me, p_table, p_id) end;
  -- Landing 40: a person with the extra "Edit someone else's work" writes what their Own level lets them see.
  return lv = 'full' or (lv >= 'own' and (me = any (core.owners_of(p_table, p_id)) or core.extra_access(me, 'records.edit_others')));
end
$$;

-- a removed record waits, unlisted, until its module is on again
create or replace function core.deleted_visible(p_table text, p_id uuid, p_person uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case
    when core.table_off(p_table) then false
    when p_table = 'my.note' and exists (select 1 from my.note n where n.id = p_id and n.visibility = 'private')
      then p_person = (select n.person_id from my.note n where n.id = p_id)
        or (exists (select 1 from core.person p join core.role r on r.id = p.role_id
                    where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null)
            and not coalesce((select p2.can_sign_in from core.person p2
                              where p2.id = (select n.person_id from my.note n where n.id = p_id)), false))
    when e.level is not null and not e.rule_only
      then authz.record_level(p_person, p_table, p_id) >= 'view'
    else authz.can_see_as(p_person, p_table, p_id) end
  from core.entity e where e.table_name = p_table and e.active
$$;

create or replace function core.may_restore(p_table text, p_id uuid, p_person uuid, p_removed_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce((
    select not core.table_off(p_table)
        and not (p_table = 'my.note'
                and exists (select 1 from my.note n where n.id = p_id and n.visibility = 'private')
                and p_person <> (select n.person_id from my.note n where n.id = p_id)
                and coalesce((select p2.can_sign_in from core.person p2
                              where p2.id = (select n.person_id from my.note n where n.id = p_id)), false))
        -- V762: nobody brings back an ask they may not see
        and not (p_table = 'core.comment' and not core.comment_visible(p_id, p_person))
        and (exists (select 1 from core.person p join core.role r on r.id = p.role_id
                     where p.id = p_person and r.is_admin)
             or (not (p_table = any (audit.access_tables()))
                 and (authz.record_level(p_person, p_table, p_id) = 'full'
                      or (((e.page_key is null and e.level is null) or authz.record_level(p_person, p_table, p_id) >= 'own')
                          and (p_removed_by = p_person or p_person = any (core.owners_of(p_table, p_id)))))))
    from core.entity e where e.table_name = p_table and e.active), false)
$$;

-- a change to a record of a module that is off is not undone while it is off: its data stays as it was
create or replace function audit.undo_ticketed(p_request uuid, p_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  if exists (select 1 from audit.change x where x.request_id = q.id and core.table_off(x.table_name))
     or not audit.undo_allowed(q, me) then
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

-- an admin still prepares the access to a module that is off
create or replace function core.access_not_above(p_me uuid, p_page text, p_level core.level)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if p_level > authz.level_of(p_me, p_page) and not (core.page_off(p_page) and authz.is_admin()) then
    raise exception using errcode = '42501', message = 'access.above_your_level',
      detail = pg_catalog.jsonb_build_object('page', p_page, 'level', p_level)::text;
  end if;
end
$$;

-- a notification about a record of a module that is off is kept and not shown
create or replace function notify.list(p_tab text DEFAULT 'all'::text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if p_tab not in ('all', 'mentions', 'assigned') then
    raise exception using errcode = 'P0001', message = 'notify.unknown_tab', detail = p_tab;
  end if;
  return (
    with base as (
      select n.*, coalesce(e.key, n.entity_table) as entity,
             coalesce(pr.display_name_en, a.nickname_en, a.full_name_en) as actor_name_en,
             coalesce(pr.display_name_ar, a.nickname_ar, a.full_name_ar) as actor_name_ar
      from notify.notification n
      left join core.entity e on e.table_name = n.entity_table
      left join core.person a on a.id = n.actor_id
      left join core.person_profile pr on pr.person_id = n.actor_id
      where n.person_id = me
        and (n.snoozed_until is null or n.snoozed_until <= core.clock())
        and (p_before is null or n.created_at < p_before)
        and not core.table_off(n.entity_table)
        -- the Mentions tab lists what its count counts: a mention on a record and a mention in a note
        and (p_tab = 'all' or (p_tab = 'mentions' and n.kind in ('mentioned', 'note_mention'))
             or (p_tab = 'assigned' and n.kind in ('assigned', 'helper_added')))
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(
                 jsonb_build_object(
                   'id', x.id, 'kind', x.kind, 'entity', x.entity, 'entity_id', x.entity_id,
                   'request_id', x.request_id, 'actor_id', x.actor_id, 'actor_name_en', x.actor_name_en,
                   'actor_name_ar', x.actor_name_ar, 'label_key', x.label_key, 'label_args', x.label_args,
                   'created_at', x.created_at, 'read_at', x.read_at,
                   -- what the request changed on the record (field names only), for "<who> changed <what> on
                   -- <record>"; like the name below, only for a reader who may see the record now
                   'fields', notify.changed_fields(x.kind, x.request_id, x.entity_table, x.entity_id, me))
                   -- the record by name, for a reader who may see it (Builder B's request, 13 Oct)
                   || notify.entity_title(x.entity_table, x.entity_id, me)
                 order by x.created_at desc, x.id)
               from (select * from base order by created_at desc, id
                     limit greatest(1, least(coalesce(p_limit, 50), 200))) x), '[]'::jsonb),
      'unread', (select count(*)::int from base where read_at is null),
      'unread_mentions', (select count(*)::int from base where read_at is null
                          and kind in ('mentioned', 'note_mention')),
      'unread_assigned', (select count(*)::int from base where read_at is null
                          and kind in ('assigned', 'helper_added'))
    )
  );
end
$$;

create or replace function notify.unread_count()
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  return (select pg_catalog.count(*)::int from notify.notification n
          where n.person_id = me and n.read_at is null
            and (n.snoozed_until is null or n.snoozed_until <= core.clock())
            and not core.table_off(n.entity_table));
end
$$;

-- a reminder due while My day is off waits, and rings when it is on again
create or replace function notify.send_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  r core.reminder;
  k int := 0;
begin
  if core.table_off('core.reminder') then
    return 0;
  end if;
  if not exists (select 1 from core.reminder x
                 where x.remind_at <= core.clock() and x.sent_at is null and x.deleted_at is null) then
    return 0;
  end if;
  perform audit.begin('job', 'reminder.sent');
  for r in select * from core.reminder x
           where x.remind_at <= core.clock() and x.sent_at is null and x.deleted_at is null
           order by x.remind_at, x.id for update skip locked loop
    perform notify.push(r.person_id, 'reminder', 'core.reminder', r.id, 'notify.reminder',
                        pg_catalog.jsonb_build_object('reminder_id', r.id, 'note_id', r.note_id, 'text', r.text,
                                                      'remind_at', r.remind_at));
    update core.reminder set sent_at = core.clock() where id = r.id;
    k := k + 1;
  end loop;
  perform audit.end();
  return k;
end
$$;

create or replace function core.reminders_due()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  return pg_catalog.jsonb_build_object(
    'due', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', r.id, 'note_id', r.note_id, 'text', r.text, 'remind_at', r.remind_at, 'notification_id', n.id,
               'about', (select work.about_of(x.about_table, x.about_id, me) from my.note x where x.id = r.note_id))
               order by r.remind_at, r.id)
      from core.reminder r
      -- its alert still open: not dismissed, not snoozed past now (an earlier alert put away by Later never counts)
      join lateral (select x.id from notify.notification x
                    where x.person_id = me and x.entity_table = 'core.reminder' and x.entity_id = r.id
                      and x.read_at is null and (x.snoozed_until is null or x.snoozed_until <= core.clock())
                    order by x.created_at desc, x.id limit 1) n on true
      where r.person_id = me and r.deleted_at is null and r.sent_at is not null
        and not core.table_off('core.reminder')), '[]'::jsonb),
    'next_at', (select pg_catalog.min(r.remind_at) from core.reminder r
                where r.person_id = me and r.deleted_at is null and r.sent_at is null
                  and not core.table_off('core.reminder')));
end
$$;

-- no task is made while Tasks is off
create or replace function work.generate_recurring(p_day date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  today date := coalesce(p_day, core.riyadh_today());
  t work.task_template;
  due date;
  p uuid;
  made int := 0;
begin
  if core.table_off('work.task') then
    return 0;
  end if;
  for t in select x.* from work.task_template x
           where x.active and x.deleted_at is null and x.rule is not null
           order by x.created_at, x.id loop
    due := today + coalesce((t.rule ->> 'lead_days')::int, 0);
    continue when t.ends_on is not null and due > t.ends_on;
    continue when not work.occurs_on(t.rule, t.starts_on, due);
    for p in select x from work.template_targets(t, due) x loop
      if work.template_generate_one(t, today, due, p) is not null then
        made := made + 1;
      end if;
    end loop;
  end loop;
  return made;
end
$$;

create or replace function work.make_renewal_tasks(p_day date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  today date := coalesce(p_day, core.riyadh_today());
  c partner.contract;
  owner uuid;
  team uuid;
  tid uuid;
  made int := 0;
begin
  if core.table_off('work.task') then
    return 0;
  end if;
  if not coalesce((core.setting_at('partner.contract_renewal_task', null, today) #>> '{}')::boolean, true) then
    return 0;
  end if;
  for c in select k.* from partner.contract k
           where k.deleted_at is null and k.end_on >= today and work.renewal_due(k, today)
           order by k.end_on, k.id loop
    owner := work.renewal_owner(c);
    continue when owner is null;
    team := (select p.team_id from core.person p where p.id = owner);
    perform audit.begin('job', 'task.renewal_made', pg_catalog.jsonb_build_object('contract', c.title));
    insert into work.task (number, title, owner_id, team_id, department_id, status_id, type_id, work_type, due_on,
                           partner_id, origin, happened_on)
    values (core.format_number('TSK', pg_catalog.date_part('year', today)::int,
                               core.next_number('task', pg_catalog.date_part('year', today)::int)),
            work.renewal_title(c), owner, team, (select m.department_id from core.team m where m.id = team),
            (select s.id from work.task_status s where s.is_default and s.deleted_at is null),
            work.list_id('work.task_type', 'follow_up'), 'client', c.end_on, c.partner_id, 'alert', today)
    returning id into tid;
    update partner.contract set renewal_task_id = tid, renewal_end_on = c.end_on where id = c.id;
    perform notify.push_assigned(owner, 'assigned', 'work.task', tid);
    perform audit.end();
    made := made + 1;
  end loop;
  return made;
end
$$;

-- My day without Tasks: the notes and the reminders stay, the tasks leave
create or replace function my.my_day(p_scope text DEFAULT 'me'::text, p_limit integer DEFAULT 7, p_offset integer DEFAULT 0, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.require('my_day', 'view');
  scope text := coalesce(p_scope, 'me');
  lim int := greatest(1, least(coalesce(p_limit, 7), 200));
  off int := greatest(coalesce(p_offset, 0), 0);
  with_tasks boolean := not core.page_off('tasks');
begin
  if scope not in ('me', 'team', 'workspace') then
    raise exception using errcode = 'P0001', message = 'my_day.scope_invalid', detail = scope;
  end if;
  return pg_catalog.jsonb_build_object(
    'scope', scope, 'day', core.riyadh_today(),
    -- Landing 68 (B2): how this person reads "The rest of today" — their own choice, else the setting's
    'rest_view', my.rest_view(me),
    -- Landing 84: the kinds of task in the order of the list in Settings, which "The rest of today" follows
    'kinds', (select coalesce(pg_catalog.jsonb_agg(ty.key order by ty.sort, ty.name_en), '[]'::jsonb)
              from work.task_type ty where ty.deleted_at is null),
    'notes', coalesce((
      select pg_catalog.jsonb_agg(my.note_row(y.n, me) order by y.d desc, y.at desc, y.id)
      from (select n as n, coalesce(n.carried_to, n.happened_on) as d, n.logged_at as at, n.id
            from my.note n where my.in_scope(n, scope, me) and not my.captured_as_reminder(n.id)
            order by 2 desc, 3 desc, 4 limit lim offset off) y), '[]'::jsonb),
    -- deferred: the same notes, a day still ahead — in_scope's own rule (who sees it), with the date flipped
    'deferred', coalesce((
      select pg_catalog.jsonb_agg(my.note_row(y.n, me) order by y.d desc, y.at desc, y.id)
      from (select n as n, coalesce(n.carried_to, n.happened_on) as d, n.logged_at as at, n.id
            from my.note n
            where n.deleted_at is null and n.done_at is null
              and coalesce(n.carried_to, n.happened_on) > core.riyadh_today()
              and not my.captured_as_reminder(n.id)
              and case scope
                    when 'me' then n.person_id = me
                    when 'team' then n.person_id <> me
                                     and ((n.visibility = 'team'
                                           and (my.team_sees(n.person_id, me)
                                                or exists (select 1 from core.person p join core.role r on r.id = p.role_id
                                                           where p.id = me and r.is_admin)))
                                          -- V524: a note shared with the reader by name sits with their team's notes
                                          or (n.visibility = 'person' and me = any(n.shared_with)))
                    else n.person_id <> me and n.visibility = 'workspace' end
              and my.note_visible(n.id, me)
            order by 2 desc, 3 desc, 4 limit lim) y), '[]'::jsonb),
    'notes_total', (select pg_catalog.count(*)::int from my.note n
                    where my.in_scope(n, scope, me) and not my.captured_as_reminder(n.id)),
    'more', exists (select 1 from my.note n
                    where my.in_scope(n, scope, me) and not my.captured_as_reminder(n.id) offset off + lim),
    'since', case when p_since is null then '[]'::jsonb else coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'count', x.k) order by x.kind)
      from (select case n.visibility when 'team' then 'team_notes' when 'person' then 'shared_notes'
                                     else 'workspace_notes' end as kind,
                   pg_catalog.count(*)::int as k
            from my.note n
            where n.person_id <> me and n.visibility <> 'private' and n.logged_at > p_since
              and (my.in_scope(n, 'team', me) or my.in_scope(n, 'workspace', me))
            group by 1) x), '[]'::jsonb) end,
    -- D3: my open tasks by their Riyadh due day — Overdue, Today, This week (to Saturday) — past work never (V491)
    'tasks', case when scope = 'me' and with_tasks then my.my_tasks(me) else '[]'::jsonb end,
    -- Landing 34b: Today's three, picked by the database from ALL my own open tasks (my.my_three)
    'three', case when scope = 'me' and with_tasks then my.my_three(me) end,
    -- what a wrap-up carried to today (Stage 1)
    'carried_over', case when scope = 'me' then my.carried_over(me) else '[]'::jsonb end,
    'reminders', case when scope = 'me' then coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.id, 'note_id', r.note_id, 'remind_at', r.remind_at,
               'text', r.text, 'about', (select work.about_of(n.about_table, n.about_id, me) from my.note n where n.id = r.note_id))
               order by r.remind_at, r.id)
      from (select * from core.reminder r0
            where r0.person_id = me and r0.deleted_at is null and r0.sent_at is null
            order by r0.remind_at, r0.id limit lim) r), '[]'::jsonb) else '[]'::jsonb end);
end
$$;

create or replace function my.carried_over(p_person uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'kind', case c.entity_table when 'work.task' then 'task' else 'note' end, 'id', c.entity_id,
           'from', c.carried_from, 'times', my.carry_count(p_person, c.entity_table, c.entity_id))
           order by c.entity_table, c.carried_from, c.entity_id), '[]'::jsonb)
  from (select distinct on (x.entity_table, x.entity_id) x.*
        from my.carry x
        where x.person_id = p_person and x.deleted_at is null
        order by x.entity_table, x.entity_id, x.created_at desc, x.id desc) c
  where c.carried_to = core.riyadh_today()
    and case c.entity_table
          when 'work.task' then not core.page_off('tasks') and exists (select 1 from work.task t where t.id = c.entity_id and t.deleted_at is null
                                          and t.closed_at is null and t.owner_id = p_person)
          else exists (select 1 from my.note n where n.id = c.entity_id and n.deleted_at is null and n.done_at is null
                         and n.person_id = p_person)
        end
$$;

-- the weekly review the same
create or replace function my.weekly_review(p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.require('my_day', 'view');
  today date := core.riyadh_today();
  wk date := my.week_start(coalesce(p_day, today));
  wk_end date := wk + 6;
  nx date := wk + 7;
  nx_end date := wk + 13;
  done_meaning uuid := (select s.id from work.task_status s where s.meaning = 'done' and s.deleted_at is null limit 1);
  cap constant int := 50;
  note_cap constant int := 7;
  with_tasks boolean := not core.page_off('tasks');
  v_done jsonb;
  v_slipped jsonb;
  v_next jsonb;
  v_notes jsonb;
begin
  -- done: my tasks completed this week, my notes done this week (not dropped)
  with d as (
    select 'task' as kind, t.id, t.number, t.title, core.riyadh_day(t.closed_at) as day,
           p.trade_name_en, p.trade_name_ar, my.carry_count(me, 'work.task', t.id) as times,
           exists (select 1 from perf.achievement a
                   where a.source_task_id = t.id and a.deleted_at is null) as logged
    from work.task t
    left join partner.partner p on p.id = t.partner_id
    where with_tasks and t.owner_id = me and t.deleted_at is null and t.closed_at is not null and t.status_id = done_meaning
      and core.riyadh_day(t.closed_at) between wk and wk_end
    union all
    select 'note', n.id, null, my.note_line(n), core.riyadh_day(n.done_at), null, null,
           my.carry_count(me, 'my.note', n.id), false
    from my.note n
    where n.person_id = me and n.deleted_at is null and n.done_at is not null
      and core.riyadh_day(n.done_at) between wk and wk_end
      and not exists (select 1 from my.carry c where c.person_id = me and c.entity_table = 'my.note'
                        and c.entity_id = n.id and c.choice = 'drop' and c.deleted_at is null)
  )
  select pg_catalog.jsonb_build_object('total', (select pg_catalog.count(*)::int from d), 'rows', coalesce((
           select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'id', x.id, 'number', x.number,
                    'title', x.title, 'day', x.day, 'partner_name_en', x.trade_name_en,
                    'partner_name_ar', x.trade_name_ar, 'times', x.times, 'logged', x.logged)
                    order by x.day desc, x.kind, x.title, x.id)
           from (select * from d order by day desc, kind, title, id limit cap) x), '[]'::jsonb))
  into v_done;

  -- slipped: still open, and carried over this week or overdue
  with s as (
    select 'task' as kind, t.id, t.number, t.title, t.due_on as day,
           p.trade_name_en, p.trade_name_ar, my.carry_count(me, 'work.task', t.id) as times
    from work.task t
    left join partner.partner p on p.id = t.partner_id
    where t.owner_id = me and t.deleted_at is null and t.closed_at is null and not work.task_is_past(t) and with_tasks
      and (t.due_on < today
           or exists (select 1 from my.carry c where c.person_id = me and c.entity_table = 'work.task'
                        and c.entity_id = t.id and c.deleted_at is null and c.choice in ('tomorrow', 'next_week')
                        and c.wrapped_on between wk and wk_end))
    union all
    select 'note', n.id, null, my.note_line(n), coalesce(n.carried_to, n.happened_on), null, null,
           my.carry_count(me, 'my.note', n.id)
    from my.note n
    where n.person_id = me and n.deleted_at is null and n.done_at is null
      and exists (select 1 from my.carry c where c.person_id = me and c.entity_table = 'my.note'
                    and c.entity_id = n.id and c.deleted_at is null and c.choice in ('tomorrow', 'next_week')
                    and c.wrapped_on between wk and wk_end)
  )
  select pg_catalog.jsonb_build_object('total', (select pg_catalog.count(*)::int from s), 'rows', coalesce((
           select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'id', x.id, 'number', x.number,
                    'title', x.title, 'day', x.day, 'partner_name_en', x.trade_name_en,
                    'partner_name_ar', x.trade_name_ar, 'times', x.times) order by x.times desc, x.day, x.kind, x.id)
           from (select * from s order by times desc, day, kind, id limit cap) x), '[]'::jsonb))
  into v_slipped;

  -- next: my open tasks due next week, my open notes carried to next week
  with n2 as (
    select 'task' as kind, t.id, t.number, t.title, t.due_on as day,
           p.trade_name_en, p.trade_name_ar, my.carry_count(me, 'work.task', t.id) as times
    from work.task t
    left join partner.partner p on p.id = t.partner_id
    where t.owner_id = me and t.deleted_at is null and t.closed_at is null and not work.task_is_past(t) and with_tasks
      and t.due_on between nx and nx_end
    union all
    select 'note', n.id, null, my.note_line(n), n.carried_to, null, null, my.carry_count(me, 'my.note', n.id)
    from my.note n
    where n.person_id = me and n.deleted_at is null and n.done_at is null and n.carried_to between nx and nx_end
  )
  select pg_catalog.jsonb_build_object('total', (select pg_catalog.count(*)::int from n2), 'rows', coalesce((
           select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'id', x.id, 'number', x.number,
                    'title', x.title, 'day', x.day, 'partner_name_en', x.trade_name_en,
                    'partner_name_ar', x.trade_name_ar, 'times', x.times) order by x.day, x.kind, x.title, x.id)
           from (select * from n2 order by day, kind, title, id limit cap) x), '[]'::jsonb))
  into v_next;

  -- my notes this week, newest first: a short list
  select pg_catalog.jsonb_build_object(
           'total', (select pg_catalog.count(*)::int from my.note n
                     where n.person_id = me and n.deleted_at is null and n.happened_on between wk and wk_end),
           'rows', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', y.id, 'kind', y.kind, 'idea', y.idea,
                      'title', my.note_line(y), 'visibility', y.visibility, 'day', y.happened_on,
                      'done', y.done_at is not null) order by y.happened_on desc, y.logged_at desc, y.id)
             from (select * from my.note n
                   where n.person_id = me and n.deleted_at is null and n.happened_on between wk and wk_end
                   order by n.happened_on desc, n.logged_at desc, n.id limit note_cap) y), '[]'::jsonb))
  into v_notes;

  return pg_catalog.jsonb_build_object(
    'today', today, 'week', pg_catalog.jsonb_build_object('from', wk, 'to', wk_end),
    'next_week', pg_catalog.jsonb_build_object('from', nx, 'to', nx_end),
    'done', v_done, 'slipped', v_slipped, 'next', v_next, 'notes', v_notes);
end
$$;

-- no task to log, and nothing asks for an achievement, while either is off
create or replace function work.weekly_unlogged_list(p_person uuid, p_show_routine boolean DEFAULT false)
 RETURNS TABLE(task_id uuid, task_number text, title text, closed_at timestamp with time zone, owner_id uuid, day date, this_week boolean, partner_id uuid, partner_name_en text, partner_name_ar text, routine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with asks as (
    select core.setting_at('work.achievement_nudge', null, core.riyadh_today()) as v
  ), wk as (
    select my.week_start(core.riyadh_today()) as from_day
  ), done_meaning as (
    select s.id from work.task_status s where s.meaning = 'done' and s.deleted_at is null limit 1
  ), rows as (
    select t.id, t.number, t.title, t.closed_at, t.owner_id, core.riyadh_day(t.closed_at) as closed_day,
           t.partner_id, p.trade_name_en, p.trade_name_ar,
           (((k.v ->> 'partner')::boolean and t.partner_id is not null)
            or coalesce(k.v -> 'priorities' operator(pg_catalog.?) pr.key, false)) as eligible
    from work.task t cross join asks k
    left join partner.partner p on p.id = t.partner_id
    left join work.priority pr on pr.id = t.priority_id
    where t.owner_id = p_person and t.deleted_at is null and t.closed_at is not null
      and not core.page_off('tasks') and not core.page_off('kpis')
      and t.status_id = (select id from done_meaning)
      and not t.dismissed_from_nudge
      and (t.nudge_later_until is null or t.nudge_later_until <= core.riyadh_today())
      and not exists (select 1 from perf.achievement a where a.source_task_id = t.id and a.deleted_at is null)
      and (p_show_routine or ((k.v ->> 'partner')::boolean and t.partner_id is not null)
           or coalesce(k.v -> 'priorities' operator(pg_catalog.?) pr.key, false))
  )
  select r.id, r.number, r.title, r.closed_at, r.owner_id, r.closed_day,
         r.closed_day between (select from_day from wk) and (select from_day from wk) + 6,
         r.partner_id, r.trade_name_en, r.trade_name_ar, not r.eligible
  from rows r
  order by r.closed_day between (select from_day from wk) and (select from_day from wk) + 6 desc,
           r.closed_at desc, r.number
$$;

-- the browser is told which modules are off, so an address can say so
create or replace function core.me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  uid uuid := auth.uid();
  a core.person_auth;
  p core.person;
  r core.role;
  pr core.person_profile;
  d core.device_session;
  sw uuid;
begin
  if uid is null then
    raise exception using errcode = '42501', message = 'auth.not_signed_in';
  end if;
  select * into a from core.person_auth where auth_user_id = uid;
  if a.id is null or not exists (select 1 from core.person_email e
                                 where e.person_id = a.person_id and e.email operator(extensions.=) a.email
                                   and e.deleted_at is null) then
    return pg_catalog.jsonb_build_object('status', 'not_listed');
  end if;
  select * into p from core.person where id = a.person_id;
  if p.kind <> 'staff' or not p.active or not p.can_sign_in or p.deleted_at is not null
     or p.left_on <= core.riyadh_today() then
    return pg_catalog.jsonb_build_object('status', 'switched_off');
  end if;
  select * into d from core.device_session s where s.auth_session_id = core.jwt_session_id() and s.auth_user_id = uid;
  if d.id is null then
    return pg_catalog.jsonb_build_object('status', 'signed_out', 'reason', 'unknown');
  end if;
  if d.signed_out_at is not null then
    return pg_catalog.jsonb_build_object('status', 'signed_out', 'reason', d.sign_out_reason);
  end if;
  if d.last_seen_at <= core.clock() - pg_catalog.make_interval(days => core.device_idle_days()) then
    return pg_catalog.jsonb_build_object('status', 'signed_out', 'reason', 'inactive');
  end if;
  if a.must_change_password then
    return pg_catalog.jsonb_build_object('status', 'must_change_password',
      'session', pg_catalog.jsonb_build_object('device_id', d.id, 'email', a.email));
  end if;
  -- V656: switched to a TEST user, the session reads as them; 'test_switch' names who switched (the banner)
  sw := authz.switched_by();
  if sw is not null then
    select * into p from core.person where id = authz.me();
  end if;
  select * into r from core.role where id = p.role_id;
  select * into pr from core.person_profile where person_id = p.id;
  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'test_switch', case when sw is null then null else (
      select pg_catalog.jsonb_build_object('by_id', b.id, 'by_name_en', b.full_name_en, 'by_name_ar', b.full_name_ar,
                                           'since', d.as_since)
      from core.person b where b.id = sw) end,
    'session', pg_catalog.jsonb_build_object(
      'device_id', d.id, 'signed_in_at', d.signed_in_at, 'last_seen_at', d.last_seen_at, 'email', a.email),
    'person', pg_catalog.jsonb_build_object(
      'id', p.id, 'kind', p.kind, 'version', p.version,
      'full_name_en', p.full_name_en, 'full_name_ar', p.full_name_ar,
      'nickname_en', p.nickname_en, 'nickname_ar', p.nickname_ar,
      'job_title_en', p.job_title_en, 'job_title_ar', p.job_title_ar,
      'department_id', p.department_id, 'team_id', p.team_id, 'manager_id', p.manager_id,
      'role', case when r.id is null then null else pg_catalog.jsonb_build_object(
        'id', r.id, 'key', r.key, 'name_en', r.name_en, 'name_ar', r.name_ar, 'is_admin', r.is_admin) end),
    'levels', coalesce((
      select pg_catalog.jsonb_object_agg(pg.key, authz.level_of(p.id, pg.key))
      from core.page pg where pg.active), '{}'::jsonb),
    'modules_off', core.modules_off(),
    'capabilities', coalesce((
      select pg_catalog.jsonb_agg(c.key order by c.key)
      from core.capability c where c.active and authz.can_of(p.id, c.key)), '[]'::jsonb),
    'departments', (
      select pg_catalog.jsonb_agg(ds.dep order by ds.dep)
      from (select p.department_id as dep
            union
            select pd.department_id from core.person_department pd
            where pd.person_id = p.id and pd.deleted_at is null) ds),
    'profile', case when pr.id is null then null else pg_catalog.jsonb_build_object(
      'display_name_en', pr.display_name_en, 'display_name_ar', pr.display_name_ar,
      'avatar_file_id', pr.avatar_file_id, 'avatar_color', pr.avatar_color,
      'badge_kind', pr.badge_kind, 'badge_value', pr.badge_value,
      'theme', pr.theme, 'accent', pr.accent, 'density', pr.density, 'locale', pr.locale, 'start_page', pr.start_page,
      'drawer_pinned', pr.drawer_pinned, 'notify', pr.notify, 'version', pr.version) end
  );
end
$$;

-- a note is its writer's without asking a level, so the door every change to one goes through asks for My day
create or replace function my.note_mine(p_id uuid)
 RETURNS my.note
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
  n my.note;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if core.page_off('my_day') then
    raise exception using errcode = '42501', message = 'module.switched_off',
      detail = pg_catalog.jsonb_build_object('page', 'my_day')::text;
  end if;
  select * into n from my.note where id = p_id and deleted_at is null;
  if n.id is null or not my.note_visible(p_id, me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if n.person_id <> me then
    raise exception using errcode = '42501', message = 'note.not_yours';
  end if;
  return n;
end
$$;

-- and the reading of one
create or replace function my.note_visible(p_id uuid, p_person uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce((
    select n.person_id = p_person
        or (n.visibility in ('team', 'workspace') and n.deleted_at is null
            and exists (select 1 from core.person p
                        where p.id = p_person and p.kind = 'staff' and p.active and p.deleted_at is null)
            and (n.visibility = 'workspace'
                 or my.team_sees(n.person_id, p_person)
                 or exists (select 1 from core.person p join core.role r on r.id = p.role_id
                            where p.id = p_person and r.is_admin)))
        -- V524: shared with named colleagues, those colleagues alone read it (admins as for a private note: never)
        or (n.visibility = 'person' and p_person = any(n.shared_with) and n.deleted_at is null
            and exists (select 1 from core.person p
                        where p.id = p_person and p.kind = 'staff' and p.active and p.deleted_at is null))
    from my.note n where n.id = p_id and not core.page_off('my_day')), false)
$$;

-- a reminder the same
create or replace function core.reminder_move(p_id uuid, p_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
  r core.reminder;
  req uuid;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if core.page_off('my_day') then
    raise exception using errcode = '42501', message = 'module.switched_off',
      detail = pg_catalog.jsonb_build_object('page', 'my_day')::text;
  end if;
  select * into r from core.reminder x where x.id = p_id and x.person_id = me and x.deleted_at is null for update;
  if r.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_at is null then
    raise exception using errcode = 'P0001', message = 'reminder.time_required';
  end if;
  if p_at <= core.clock() then
    raise exception using errcode = 'P0001', message = 'reminder.time_passed';
  end if;
  req := audit.begin('ui', 'reminder.moved', pg_catalog.jsonb_build_object('from', r.remind_at, 'to', p_at));
  update core.reminder set remind_at = p_at, sent_at = null where id = r.id;
  update notify.notification set read_at = core.clock()
  where person_id = me and entity_table = 'core.reminder' and entity_id = r.id and read_at is null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'remind_at', p_at, 'request_id', req);
end
$$;

create or replace function core.reminders_remove(p_ids uuid[], p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := authz.me();
  req uuid;
  k int;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if core.page_off('my_day') then
    raise exception using errcode = '42501', message = 'module.switched_off',
      detail = pg_catalog.jsonb_build_object('page', 'my_day')::text;
  end if;
  if p_ids is null or pg_catalog.cardinality(p_ids) = 0 then
    raise exception using errcode = 'P0001', message = 'common.nothing_selected';
  end if;
  if exists (select 1 from pg_catalog.unnest(p_ids) i(id)
             left join core.reminder r on r.id = i.id and r.deleted_at is null and r.person_id = me
             where r.id is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'reminder.removed', pg_catalog.jsonb_build_object('count', pg_catalog.cardinality(p_ids)), p_reason);
  update core.reminder set deleted_at = core.clock(), deleted_by = me, delete_reason = p_reason where id = any (p_ids);
  get diagnostics k = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('count', k, 'request_id', req);
end
$$;

-- a next step written while Tasks is off leaves the task it made before as it was
create or replace function work.next_step_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  demo boolean := exists (select 1 from partner.activity_outcome o where o.id = new.outcome_id and o.meaning = 'demo_set');
  heading text;
  team uuid;
  mgr uuid;
begin
  if new.kind <> 'activity' or not (new.entity_table = 'partner.partner' or new.internal_counterpart_id is not null)
     or new.deleted_at is not null
     or new.next_step_on is null or (new.next_step is null and not demo)
     or (select r.kind from audit.request r
         where r.id = nullif(pg_catalog.current_setting('app.request_id', true), '')::uuid) is distinct from 'ui' then
    return new;
  end if;
  heading := pg_catalog.left(coalesce(new.next_step, 'Demo'), 300);
  if new.next_step_task_id is not null then
    if core.table_off('work.task') then
      return new;
    end if;
    update work.task t set title = heading, due_on = new.next_step_on
    where t.id = new.next_step_task_id and t.closed_at is null and t.deleted_at is null
      and (t.title is distinct from heading or t.due_on is distinct from new.next_step_on);
    return new;
  end if;
  select p.team_id, p.manager_id into team, mgr from core.person p where p.id = new.created_by;
  -- QA-241: an author below Own on Tasks (the pilot's stage 0) could neither open nor close it — no task for them
  if team is null or not work.person_ok(new.created_by) or authz.level_of(new.created_by, 'tasks') < 'own' then
    return new;
  end if;
  insert into work.task (number, title, owner_id, team_id, department_id, status_id, work_type, partner_id, due_on,
                         origin, happened_on)
  values (core.format_number('TSK', pg_catalog.date_part('year', new.happened_on)::int,                   -- V531
                             core.next_number('task', pg_catalog.date_part('year', new.happened_on)::int)),
          heading, new.created_by, team, (select t.department_id from core.team t where t.id = team),
          (select s.id from work.task_status s where s.is_default and s.deleted_at is null),
          case when new.internal_counterpart_id is null then 'client' else 'internal' end,
          case when new.internal_counterpart_id is null then new.entity_id end, new.next_step_on, 'next_step', new.happened_on)
  returning id into new.next_step_task_id;
  if demo and mgr is not null and work.person_ok(mgr) then
    insert into work.task_helper (task_id, person_id) values (new.next_step_task_id, mgr);
    if not work.is_past(new.happened_on) then
      perform notify.push_assigned(mgr, 'helper_added', 'work.task', new.next_step_task_id);
    end if;
  end if;
  return new;
end
$$;

-- a tender signed while Achievements is off logs none, as in a department without a plan
create or replace function perf.contract_category_for_tender(p_tender uuid, p_day date)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select c.id
  from pipeline.tender t
  join core.person p on p.id = t.owner_id
  cross join lateral (select perf.plan_of(p.department_id, pg_catalog.date_part('year', p_day)::int) as plan_id) pl
  join perf.achievement_category c on c.plan_id = pl.plan_id and c.code = 'CONTRACT' and c.deleted_at is null and c.active
  where t.id = p_tender and p.department_id is not null and perf.person_ok(t.owner_id)
    and p_day >= date '2025-01-01'
    and not core.table_off('perf.achievement')
$$;
