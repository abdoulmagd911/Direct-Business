-- Landing 68 — My day and Tasks behaviour (the review of 2 Dec, findings B1, B2 and B6).
--
-- 1. B1 · A task ticked done can be unticked. My day keeps a task finished today in its place, ticked (Landing 53),
--    and once the toast's Undo had gone there was no way back on My day or on the list: the tick was a picture. The
--    new door api.task_reopen puts a done task back in the status it held before it was finished — read from the
--    task's own status history, never a status picked by the screen — or, when that status is no longer in use, in
--    the list's default one. It is the ordinary status move (work.task_status_set), so who may do it, the log line,
--    the history row and Undo are that move's own. Only a DONE task is reopened this way: a cancelled one carries a
--    reason and is brought back from its own page.
-- 2. B2 · "The rest of today" opens the way each PERSON chose, on every device. The choice (by kind, or by priority:
--    the four boxes) was kept in one browser, so a phone and a desk disagreed and a new browser forgot it. It is now
--    one field of the person's profile, written by api.my_day_view_set and read with My day (api.my_day's new
--    `rest_view`). Someone who never chose gets the workspace's own choice — the new setting `my_day.rest_view`
--    (Settings › Work, by clicks; registered in src/modules/my-day/module.ts and written by the registry sync that
--    follows this migration). Until that setting exists the answer is 'kind', as before.
-- 3. B6 · An admin renames a shared saved view that is not theirs. The screen has offered Rename to an admin on
--    every shared view since FIX-12, and the database refused it (view.not_yours): the box stayed open with a
--    refusal. An admin already removes such a view (core.views_remove); now an admin may change one too. The view
--    keeps its owner; anyone else is refused as before.
--
-- my.my_day and core.view_save are the statements the database held, word for word, with only the marked lines
-- changed; no signature, grant or setting changes on them. New: one nullable column, four functions (two doors and
-- their two workers — the grants snapshot gains them, for signed-in people only). No row changes. Forward-only (V103).

-- ---------------------------------------------------------------- B2: the person's own choice
alter table core.person_profile add column my_day_view text;
alter table core.person_profile add constraint person_profile_my_day_view_check
  check (my_day_view in ('kind', 'priority'));
comment on column core.person_profile.my_day_view is
  'How this person reads "The rest of today" on My day: by kind or by priority (the four boxes). Empty: the workspace''s choice (setting my_day.rest_view).';

-- How a person reads "The rest of today": their own choice, else the setting, else by kind.
create function my.rest_view(p_person uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select pr.my_day_view from core.person_profile pr where pr.person_id = p_person),
    (select v from (select core.setting_at('my_day.rest_view', null, core.riyadh_today()) #>> '{}' as v) s
     where s.v in ('kind', 'priority')),
    'kind')
$$;
revoke all on function my.rest_view(uuid) from public;

-- The person's own choice, kept on their profile (made when they have none yet). One request, with Undo.
create function my.my_day_view_set(p_view text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('my_day', 'view');
  pr core.person_profile;
  req uuid;
begin
  if p_view is null or p_view not in ('kind', 'priority') then
    raise exception using errcode = 'P0001', message = 'my_day.view_invalid', detail = coalesce(p_view, '');
  end if;
  select * into pr from core.person_profile where person_id = me;
  if pr.id is not null and pr.my_day_view is not distinct from p_view then
    return pg_catalog.jsonb_build_object('view', p_view, 'request_id', null);
  end if;
  req := audit.begin('ui', 'my_day.view_set', pg_catalog.jsonb_build_object('view', p_view), null);
  if pr.id is null then
    insert into core.person_profile (person_id, my_day_view) values (me, p_view);
  else
    update core.person_profile set my_day_view = p_view where id = pr.id;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('view', p_view, 'request_id', req);
end
$$;
create function api.my_day_view_set(p_view text) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select my.my_day_view_set(p_view) $$;
revoke all on function my.my_day_view_set(text), api.my_day_view_set(text) from public;
grant execute on function my.my_day_view_set(text), api.my_day_view_set(text) to authenticated;

-- ---------------------------------------------------------------- B1: a done task is reopened
create function work.task_reopen(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t work.task := work.task_actable(p_id);
  cur work.task_status;
  back work.task_status;
begin
  select * into cur from work.task_status where id = t.status_id;
  if cur.meaning is distinct from 'done' then
    raise exception using errcode = 'P0001', message = 'task.not_done';
  end if;
  -- the status it held before it was finished: the move INTO done that was made last, if that status is still in
  -- use and is itself an open one
  select s.* into back
  from work.task_status_change c
  join work.task_status s on s.id = c.from_status_id
  where c.task_id = p_id and c.deleted_at is null and c.to_status_id = t.status_id
    and s.deleted_at is null and s.active and s.meaning in ('not_started', 'in_progress')
  order by c.logged_at desc, c.id desc
  limit 1;
  if back.id is null then
    select s.* into back from work.task_status s where s.is_default and s.deleted_at is null limit 1;
  end if;
  if back.id is null or back.meaning not in ('not_started', 'in_progress') then
    select s.* into back from work.task_status s
    where s.deleted_at is null and s.active and s.meaning in ('not_started', 'in_progress')
    order by s.sort, s.key limit 1;
  end if;
  if back.id is null then
    raise exception using errcode = 'P0001', message = 'task.no_open_status';
  end if;
  return work.task_status_set(p_id, back.key);
end
$$;
create function api.task_reopen(p_id uuid) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select work.task_reopen(p_id) $$;
revoke all on function work.task_reopen(uuid), api.task_reopen(uuid) from public;
grant execute on function work.task_reopen(uuid), api.task_reopen(uuid) to authenticated;

-- ---------------------------------------------------------------- my.my_day says how the rest of today opens
-- my.my_day as 20261126090000's base left it, plus the marked key.
CREATE OR REPLACE FUNCTION my.my_day(p_scope text DEFAULT 'me'::text, p_limit integer DEFAULT 7, p_offset integer DEFAULT 0, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.require('my_day', 'view');
  scope text := coalesce(p_scope, 'me');
  lim int := greatest(1, least(coalesce(p_limit, 7), 200));
  off int := greatest(coalesce(p_offset, 0), 0);
begin
  if scope not in ('me', 'team', 'workspace') then
    raise exception using errcode = 'P0001', message = 'my_day.scope_invalid', detail = scope;
  end if;
  return pg_catalog.jsonb_build_object(
    'scope', scope, 'day', core.riyadh_today(),
    -- Landing 68 (B2): how this person reads "The rest of today" — their own choice, else the setting's
    'rest_view', my.rest_view(me),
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
    'tasks', case when scope = 'me' then my.my_tasks(me) else '[]'::jsonb end,
    -- Landing 34b: Today's three, picked by the database from ALL my own open tasks (my.my_three)
    'three', case when scope = 'me' then my.my_three(me) end,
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
$function$;

-- core.view_save as the database held it, but for the marked rule (B6).
CREATE OR REPLACE FUNCTION core.view_save(p_id uuid, p_page text, p_name text, p_query jsonb, p_shared boolean DEFAULT false, p_sort integer DEFAULT 0, p_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.require(p_page, 'view');
  v core.saved_view;
  req uuid;
begin
  if p_id is not null then
    select * into v from core.saved_view where id = p_id and deleted_at is null;
    if v.id is null or v.page_key <> p_page then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
    -- Landing 68 (B6): an admin changes a shared view that is not theirs, as an admin already removes one
    -- (core.views_remove); the view keeps its owner. Anyone else is still refused.
    if v.owner_id <> me and not (authz.is_admin() and v.shared) then
      raise exception using errcode = '42501', message = 'view.not_yours';
    end if;
  end if;
  if coalesce(p_shared, false) and authz.level_of(me, p_page) < 'full' then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', p_page, 'level', 'full')::text;
  end if;
  if p_id is null then
    req := audit.begin('ui', 'view.saved', pg_catalog.jsonb_build_object('page', p_page, 'name', p_name), null);
    insert into core.saved_view (page_key, owner_id, name, query, shared, sort)
    values (p_page, me, pg_catalog.btrim(p_name), coalesce(p_query, '{}'), coalesce(p_shared, false),
            coalesce(p_sort, 0))
    returning * into v;
  else
    perform core.check_version('core.saved_view', p_id, p_version,
      array_remove(array[
        case when v.name is distinct from pg_catalog.btrim(p_name) then 'name' end,
        case when v.query is distinct from coalesce(p_query, '{}') then 'query' end,
        case when v.shared is distinct from coalesce(p_shared, false) then 'shared' end,
        case when v.sort is distinct from coalesce(p_sort, 0) then 'sort' end], null));
    req := audit.begin('ui', 'view.saved', pg_catalog.jsonb_build_object('page', p_page, 'name', p_name), null);
    update core.saved_view set name = pg_catalog.btrim(p_name), query = coalesce(p_query, '{}'),
                               shared = coalesce(p_shared, false), sort = coalesce(p_sort, 0)
    where id = p_id returning * into v;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', v.id, 'version', v.version, 'request_id', req);
exception when unique_violation then
  raise exception using errcode = '23505', message = 'view.name_taken', detail = pg_catalog.btrim(p_name);
end
$function$;
