-- Landing 84 (4 of 4) — Partners: which activity types count as a call or a meeting, and what an outcome starts
-- (V748, V749). Forward-only (V103): every function changed here is the statement the database held, with only the
-- lines that held the key changed.
--   partner.activity_type.counts_as     nothing, a call or a meeting — read by the measures and by My day's notes
--   partner.activity_outcome.meaning    chosen when an outcome is added: books a meeting, sets a demo, holds a demo
-- Both stay as they are once a record uses the entry, so what was measured stays measured. Tests: MORE-07, MORE-08.

-- ================================================================ a type that counts as a call or a meeting
alter table partner.activity_type add column counts_as text
  constraint activity_type_counts_as_check check (counts_as in ('call', 'meeting'));
comment on column partner.activity_type.counts_as is
  'Landing 84 (V748): the measures and the notes of My day take this type as a call or as a meeting; null is neither.';
select audit.begin('system', 'partner.activity_types_counted', null, 'V748: what the measures read by key until now');
update partner.activity_type set counts_as = key where key in ('call', 'meeting');
select audit.end();

create function partner.activity_type_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.counts_as is distinct from old.counts_as
     and exists (select 1 from core.note n where n.activity_type_id = old.id) then
    raise exception using errcode = 'P0001', message = 'list.counts_as_fixed', detail = old.key;
  end if;
  -- My day logs a note as a call or a meeting: one type of each stays on offer
  if old.counts_as is not null and old.active and old.deleted_at is null
     and not (new.active and new.deleted_at is null and new.counts_as is not distinct from old.counts_as)
     and not exists (select 1 from partner.activity_type x where x.id <> old.id and x.counts_as = old.counts_as
                     and x.active and x.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'list.last_counts_as', detail = old.counts_as;
  end if;
  return new;
end
$$;
comment on function partner.activity_type_kept() is
  'Landing 84 (V748): what a type counts as is fixed once an activity uses it, and the last type of a kind stays on offer.';
revoke all on function partner.activity_type_kept() from public;
create trigger kept before update on partner.activity_type for each row execute function partner.activity_type_kept();

-- the first type on offer that counts as this, in the order Settings gives
create function partner.type_counting_as(p_as text) returns text
language sql stable security definer set search_path = ''
as $$
  select x.key from partner.activity_type x
  where x.counts_as = p_as and x.active and x.deleted_at is null order by x.sort, x.name_en, x.key limit 1
$$;
revoke all on function partner.type_counting_as(text) from public;

-- ================================================================ what an outcome starts
-- The three meanings are what the app does next; how many outcomes carry one, and their names, are the admin's.
drop index partner.activity_outcome_one_per_meaning;
comment on column partner.activity_outcome.meaning is
  'What the app does next (V501): meeting_set offers a task for the meeting, demo_set asks the demo''s day and makes its task, demo_held offers to close it. Chosen when the outcome is added (Landing 84, V749), fixed after.';

create function partner.activity_outcome_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- a demo set or held is a demo in the measures, like the two the list started with
    if new.meaning in ('demo_set', 'demo_held') then new.counts_as_demo := true; end if;
    return new;
  end if;
  if (new.meaning, new.counts_as_demo, new.activity_type_id) is distinct from (old.meaning, old.counts_as_demo, old.activity_type_id)
     and exists (select 1 from core.note n where n.outcome_id = old.id) then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked', detail = old.key;
  end if;
  return new;
end
$$;
comment on function partner.activity_outcome_kept() is
  'Landing 84 (V749): an outcome''s meaning, its demo count and its type are fixed once an activity uses it.';
revoke all on function partner.activity_outcome_kept() from public;
create trigger kept before insert or update on partner.activity_outcome
  for each row execute function partner.activity_outcome_kept();


-- an outcome's meaning is taken when it is added, and by no other list and at no other time
create or replace function core.list_save(p_list text, p_id uuid, p_values jsonb, p_version integer DEFAULT NULL::integer, p_reason text DEFAULT NULL::text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  e core.entity := core.list_entity(p_list);
  me uuid := authz.require(e.page_key, 'full');
  t regclass := pg_catalog.to_regclass(e.table_name);
  cols text[];
  k text;
  cur jsonb;
  rid uuid;
  req uuid;
  what text;
  bad text;
begin
  select pg_catalog.array_agg(a.attname::text) into cols from pg_catalog.pg_attribute a
  where a.attrelid = t and a.attnum > 0 and not a.attisdropped
    and a.attname::text not in ('id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'version', 'deleted_at',
                                'deleted_by', 'delete_reason', 'meaning');
  if p_values is null or pg_catalog.jsonb_typeof(p_values) <> 'object' then
    raise exception using errcode = 'P0001', message = 'list.nothing_to_change';
  end if;
  if p_id is null and p_list = 'activity_outcome' then
    cols := cols || 'meaning'::text;
  elsif p_values ? 'meaning' then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked';
  end if;
  for k in select pg_catalog.jsonb_object_keys(p_values) loop
    if not (k = any (cols)) then
      raise exception using errcode = 'P0001', message = 'list.unknown_field', detail = k;
    end if;
  end loop;
  bad := (select core.banned_word(x.value) from pg_catalog.jsonb_each_text(p_values) x
          where core.banned_word(x.value) is not null limit 1);
  if bad is not null then
    raise exception using errcode = 'P0001', message = 'list.banned_word', detail = bad;
  end if;
  begin
    if p_id is null then
      req := audit.begin('ui', 'list.saved', pg_catalog.jsonb_build_object('list', p_list), p_reason);
      execute pg_catalog.format('insert into %s (%s) select %s from pg_catalog.jsonb_populate_record(null::%s, $1) x returning id',
        t, (select pg_catalog.string_agg(pg_catalog.quote_ident(c), ', ') from pg_catalog.jsonb_object_keys(p_values) c),
        (select pg_catalog.string_agg('x.' || pg_catalog.quote_ident(c), ', ') from pg_catalog.jsonb_object_keys(p_values) c),
        t)
        into rid using p_values;
    else
      execute pg_catalog.format('select pg_catalog.to_jsonb(t) from %s t where t.id = $1 and t.deleted_at is null', t)
        into cur using p_id;
      if cur is null then
        raise exception using errcode = 'P0002', message = 'common.not_found';
      end if;
      if p_values ? 'key' and (p_values -> 'key') is distinct from (cur -> 'key') then
        raise exception using errcode = 'P0001', message = 'list.key_fixed';
      end if;
      perform core.check_version(e.table_name, p_id, p_version,
        (select pg_catalog.array_agg(c) from pg_catalog.jsonb_object_keys(p_values) c where (cur -> c) is distinct from (p_values -> c)));
      req := audit.begin('ui', 'list.saved', pg_catalog.jsonb_build_object('list', p_list), p_reason);
      perform audit.write_fields(e.table_name, p_id, p_values);
      rid := p_id;
    end if;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'list.key_taken', detail = coalesce(p_values ->> 'key', '');
    when not_null_violation or check_violation then
      get stacked diagnostics what = column_name;
      raise exception using errcode = 'P0001', message = 'list.invalid', detail = coalesce(nullif(what, ''), sqlerrm);
  end;
  perform audit.end();
  execute pg_catalog.format('select pg_catalog.jsonb_build_object(''id'', t.id, ''version'', t.version) from %s t where t.id = $1', t)
    into cur using rid;
  return cur || pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ the measures
-- a KPI that counts the outcome "meeting set" counts every outcome that means one
create or replace function measure.activities(p_scope_kind text, p_scope_id uuid, p_from date, p_to date, p_type text, p_outcomes text[], p_demos boolean)
returns SETOF measure.item
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform measure.check_scope(p_scope_kind);
  return query
  select 'core.note'::text, n.id, n.created_by, n.happened_on, true
  from core.note n
  join partner.activity_type ty on ty.id = n.activity_type_id
  left join partner.activity_outcome o on o.id = n.outcome_id
  left join core.person p on p.id = n.created_by
  where n.deleted_at is null and n.kind = 'activity' and n.entity_table = 'partner.partner'
    and n.happened_on between p_from and p_to
    and (p_type is null or coalesce(ty.counts_as, ty.key) = p_type)
    and (p_outcomes is null or o.key = any (p_outcomes) or o.meaning = any (p_outcomes))
    and (not p_demos or coalesce(o.counts_as_demo, false))
    and measure.in_scope(p_scope_kind, p_scope_id, n.created_by, p.team_id, p.department_id, n.entity_id)
  order by n.happened_on, n.id;
end
$$;

create or replace function measure.work_meeting_notes_on_time_items(p_params jsonb, p_scope_kind text, p_scope_id uuid, p_from date, p_to date)
returns SETOF measure.item
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform measure.check_scope(p_scope_kind);
  return query
  select 'core.note'::text, n.id, n.created_by, n.happened_on,
         core.riyadh_day(n.logged_at) - n.happened_on
           <= coalesce((core.setting_at('work.meeting_note_on_time_days', null, core.riyadh_day(n.logged_at))
                        #>> '{}')::int, 1)
  from core.note n
  left join partner.activity_type ty on ty.id = n.activity_type_id
  left join core.person p on p.id = n.created_by
  left join work.task k on n.entity_table = 'work.task' and k.id = n.entity_id
  where n.deleted_at is null and n.happened_on between p_from and least(p_to, core.riyadh_today())
    and (n.kind = 'meeting_note' or (n.kind = 'activity' and ty.counts_as = 'meeting'))
    and measure.in_scope(p_scope_kind, p_scope_id, n.created_by, p.team_id, p.department_id,
                         case n.entity_table when 'partner.partner' then n.entity_id else k.partner_id end)
  order by n.happened_on, n.id;
end
$$;

create or replace function measure.work_pipeline_updates_items(p_params jsonb, p_scope_kind text, p_scope_id uuid, p_from date, p_to date)
returns SETOF measure.item
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform measure.check_scope(p_scope_kind);
  return query
  select 'week'::text, null::uuid, p.id, w.ws,
         (select pg_catalog.count(*) from (
            select 1 from core.note n left join partner.activity_type ty on ty.id = n.activity_type_id
            where n.created_by = p.id and n.deleted_at is null and n.happened_on between w.ws and w.ws + 4
              and ((n.entity_table = 'work.task' and n.kind <> 'activity')
                   or (n.entity_table = 'partner.partner' and n.kind = 'activity' and ty.counts_as = 'call'))
              and measure.on_record(n.happened_on, n.logged_at, false)
            union all
            select 1 from work.task_status_change c join work.task t on t.id = c.task_id
            where c.created_by = p.id and c.deleted_at is null and t.origin <> 'backfill'
              and c.happened_on between w.ws and w.ws + 4 and measure.on_record(c.happened_on, c.logged_at, false)) u)
         >= coalesce((p_params ->> 'weekly_target')::int,
                     (core.setting_at('work.pipeline_weekly_target', null, w.ws) #>> '{}')::int, 1)
  from core.person p cross join measure.weeks(p_from, p_to) w(ws)
  where p.kind = 'staff' and p.deleted_at is null and core.is_team_member(p.id)
    and coalesce(p_scope_kind, 'company') <> 'partner'
    and measure.in_scope(p_scope_kind, p_scope_id, p.id, p.team_id, p.department_id, null)
    and (p.joined_on is null or p.joined_on <= w.ws + 4) and (p.left_on is null or p.left_on >= w.ws)
  order by w.ws, p.id;
end
$$;

-- ================================================================ a note logged as a call or a meeting
create or replace function my.turn_into_inner(n my.note, p_kind text, p_values jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  v jsonb := coalesce(p_values, '{}'::jsonb);
  pid uuid;
  carried uuid[];
  left_out uuid[];
  a jsonb;
  rid uuid;
  at timestamptz;
  words text;
  what text;
  t text := coalesce(nullif(v ->> 'type', ''), partner.type_counting_as(case when n.kind = 'meeting' then 'meeting' else 'call' end));
  as_what text;
  r jsonb;
  with_items boolean := false;
  p jsonb;
  ai jsonb;
  made jsonb := '[]'::jsonb;
begin
  if p_kind = 'activity' then
    select x.counts_as into as_what from partner.activity_type x where x.key = t and x.deleted_at is null;
    if as_what is null then
      raise exception using errcode = 'P0001', message = 'note.turn_into_type_invalid', detail = t;
    end if;
    pid := coalesce(nullif(v ->> 'partner_id', '')::uuid, n.meeting_partner_id);
    if pid is null then
      raise exception using errcode = 'P0001', message = 'note.turn_into_needs_partner';
    end if;
    select pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where authz.can_see_as(m.person_id, 'partner.partner', pid) and core.person_available(m.person_id)),
           pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where not (authz.can_see_as(m.person_id, 'partner.partner', pid) and core.person_available(m.person_id)))
      into carried, left_out
    from my.note_mention m where m.note_id = n.id and m.deleted_at is null;
    a := partner.activity_log(pid, t, nullif(v ->> 'outcome', ''),
                              coalesce(nullif(v ->> 'happened_on', '')::date,
                                       case when as_what = 'meeting' then n.meeting_on end, n.happened_on),
                              coalesce(nullif(pg_catalog.btrim(v ->> 'body'), ''), my.note_text(n)),
                              nullif(v ->> 'next_step', ''), nullif(v ->> 'next_step_on', '')::date, carried);
    insert into my.note_link (note_id, entity_table, entity_id) values (n.id, 'core.note', (a ->> 'id')::uuid);
    return a || pg_catalog.jsonb_build_object('entity', 'activity', 'type', t, 'partner_id', pid,
                                              'mentions_left_out', coalesce(pg_catalog.to_jsonb(left_out), '[]'::jsonb));
  elsif p_kind = 'reminder' then
    at := nullif(v ->> 'remind_at', '')::timestamptz;
    if at is null then
      raise exception using errcode = 'P0001', message = 'reminder.time_required';
    end if;
    if at <= core.clock() then
      raise exception using errcode = 'P0001', message = 'reminder.time_passed';
    end if;
    words := coalesce(nullif(pg_catalog.btrim(v ->> 'text'), ''), pg_catalog.left(pg_catalog.btrim(my.note_text(n)), 500));
    begin
      insert into core.reminder (person_id, note_id, remind_at, text) values (me, n.id, at, words) returning id into rid;
    exception when check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = my.note_refused(what);
    end;
    insert into my.note_link (note_id, entity_table, entity_id) values (n.id, 'core.reminder', rid);
    return pg_catalog.jsonb_build_object('id', rid, 'entity', 'reminder', 'remind_at', at);
  elsif p_kind = 'task' then
    -- When asked (`action_items`: true), the note's checklist rows become the task's action items, in order, in the
    -- same request: each keeps its text, owner and due day under the task door's rules, a ticked row is a done
    -- item, and each shows the note it came from. Unasked, nothing else is made (V602). A task from one row
    -- (`item`) brings no others.
    if v ? 'action_items' then
      if pg_catalog.jsonb_typeof(v -> 'action_items') <> 'boolean' or (v ? 'item' and (v ->> 'action_items')::boolean)
      then
        raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'action_items';
      end if;
      with_items := (v ->> 'action_items')::boolean;
    end if;
    -- Through the task's own door: its title the note's title (else its first words), its notes the note's words, its
    -- organisation the meeting's unless named, dated the day the note was captured. One checklist row (`item`, its place)
    -- gives the title alone, with the row's owner and due day. Whoever the note mentions and may see the task is
    -- mentioned on it; the others are named back, never told.
    if v ? 'item' then
      r := my.note_item(n, v -> 'item');
    end if;
    pid := coalesce(nullif(v ->> 'partner_id', '')::uuid, n.meeting_partner_id);
    a := work.task_create(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
           'title', coalesce(pg_catalog.left(r ->> 'text', 300), my.note_headline(n, 300)),
           -- the checklist brought as action items is not written again into the notes (16 Oct, V286): the notes keep the
           -- note's own words, the items live once, as items
           'notes', case when r is null then nullif(pg_catalog.btrim(
                      case when with_items then n.body else my.note_text(n) end), '') end,
           'owner_id', r ->> 'owner_id',
           'due_on', r ->> 'due_on',
           'partner_id', pid,
           'happened_on', n.happened_on,
           'origin', case when n.kind = 'meeting' then 'meeting' else 'manual' end))
         || (v - 'partner_id' - 'item' - 'action_items'));
    rid := (a ->> 'id')::uuid;
    select pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where authz.can_see_as(m.person_id, 'work.task', rid) and work.person_ok(m.person_id)),
           pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where not (authz.can_see_as(m.person_id, 'work.task', rid) and work.person_ok(m.person_id)))
      into carried, left_out
    from my.note_mention m where m.note_id = n.id and m.deleted_at is null;
    if carried is not null then
      perform core.note_add('task', rid, 'comment',
                            case when with_items then pg_catalog.concat_ws(E'\n', n.title, n.body) else my.note_text(n) end,
                            n.happened_on, carried);
    end if;
    insert into my.note_link (note_id, entity_table, entity_id) values (n.id, 'work.task', rid);
    if with_items then
      for p in select x from pg_catalog.jsonb_array_elements(n.items) with ordinality e(x, o) order by o loop
        ai := work.action_item_add(rid, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                'text', p ->> 'text', 'owner_id', p ->> 'owner_id', 'due_on', p ->> 'due_on',
                'happened_on', n.happened_on)));
        insert into my.note_link (note_id, entity_table, entity_id)
        values (n.id, 'work.action_item', (ai ->> 'id')::uuid);
        if coalesce((p ->> 'done')::boolean, false) then
          perform work.action_item_done((ai ->> 'id')::uuid, true, n.happened_on);
        end if;
        made := made || pg_catalog.jsonb_build_array(ai ->> 'id');
      end loop;
    end if;
    return a || pg_catalog.jsonb_build_object('entity', 'task', 'action_item_ids', made,
                                              'mentions_left_out', coalesce(pg_catalog.to_jsonb(left_out), '[]'::jsonb));
  elsif p_kind = 'action_item' then
    -- On a task the caller may change: its text the note's first words (or one checklist row's, with its owner and due
    -- day), owned as the task's door decides unless named; whoever the note mentions and may see the task helps on it.
    rid := nullif(v ->> 'task_id', '')::uuid;
    if rid is null then
      raise exception using errcode = 'P0001', message = 'note.turn_into_needs_task';
    end if;
    if v ? 'item' then
      r := my.note_item(n, v -> 'item');
    end if;
    select pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where authz.can_see_as(m.person_id, 'work.task', rid) and work.person_ok(m.person_id)),
           pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where not (authz.can_see_as(m.person_id, 'work.task', rid) and work.person_ok(m.person_id)))
      into carried, left_out
    from my.note_mention m where m.note_id = n.id and m.deleted_at is null;
    a := work.action_item_add(rid, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
           'text', coalesce(r ->> 'text', my.note_headline(n, 500)),
           'owner_id', r ->> 'owner_id',
           'due_on', r ->> 'due_on',
           'helper_ids', pg_catalog.to_jsonb(carried),
           'happened_on', n.happened_on)) || (v - 'task_id' - 'item'));
    insert into my.note_link (note_id, entity_table, entity_id) values (n.id, 'work.action_item', (a ->> 'id')::uuid);
    return a || pg_catalog.jsonb_build_object('entity', 'action_item', 'task_id', rid,
                                              'mentions_left_out', coalesce(pg_catalog.to_jsonb(left_out), '[]'::jsonb));
  elsif p_kind = 'achievement' then
    -- V433, P5-4: the achievement through its own door — the person's own achievement rights, its category, its
    -- evidence rules, its number and an MoU's Prospect (V601) — dated by the note's day unless told; the note's mentions
    -- who may still be named carry over as its participants.
    -- FIX-06: the form's own participants join the carried mentions (deduped); a participants value that is not an
    -- array of uuids is refused, and it never reaches achievement_log's own values (it is not a field there).
    if v ? 'participants' then
      if pg_catalog.jsonb_typeof(v -> 'participants') <> 'array'
         or exists (select 1 from pg_catalog.jsonb_array_elements_text(v -> 'participants') y
                    where y !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
        raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'participants';
      end if;
    end if;
    select pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where core.person_available(m.person_id)),
           pg_catalog.array_agg(m.person_id order by m.created_at, m.person_id)
             filter (where not core.person_available(m.person_id))
      into carried, left_out
    from my.note_mention m where m.note_id = n.id and m.deleted_at is null;
    select pg_catalog.array_agg(distinct x order by x)
      into carried
    from pg_catalog.unnest(coalesce(carried, '{}'::uuid[]) || coalesce(
      (select pg_catalog.array_agg((y)::uuid) from pg_catalog.jsonb_array_elements_text(v -> 'participants') y),
      '{}'::uuid[])) x;
    a := perf.achievement_log(
      (v - 'refs' - 'type' - 'participants')
      || pg_catalog.jsonb_build_object(
           'title', coalesce(nullif(pg_catalog.btrim(v ->> 'title'), ''), n.title,
                             pg_catalog.left(pg_catalog.btrim(my.note_text(n)), 300)),
           'notes', coalesce(nullif(pg_catalog.btrim(v ->> 'notes'), ''), nullif(pg_catalog.btrim(n.body), '')),
           'happened_on', case when v ? 'happened_on' then v -> 'happened_on' else pg_catalog.to_jsonb(n.happened_on) end,
           'partner_id', coalesce(v -> 'partner_id', pg_catalog.to_jsonb(n.meeting_partner_id))),
      v -> 'refs', carried);
    insert into my.note_link (note_id, entity_table, entity_id) values (n.id, 'perf.achievement', (a ->> 'id')::uuid);
    return a || pg_catalog.jsonb_build_object('entity', 'achievement',
                                              'mentions_left_out', coalesce(pg_catalog.to_jsonb(left_out), '[]'::jsonb));
  end if;
  raise exception using errcode = 'P0001', message = 'note.turn_into_invalid', detail = p_kind;
end
$$;

-- the meeting is held unless the person says otherwise; where that outcome is hidden, the outcome is asked for
create or replace function my.note_finish_meeting(p_note uuid, p_values jsonb DEFAULT NULL::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  n my.note := my.note_mine(p_note);
  v jsonb := coalesce(p_values, '{}'::jsonb);
  day date := coalesce(n.meeting_on, n.happened_on);
  held text := partner.type_counting_as('meeting');
  req uuid;
  a jsonb;
  t jsonb;
  tid uuid;
  ai jsonb;
  p jsonb;
  made jsonb := '[]'::jsonb;
begin
  if n.kind <> 'meeting' then
    raise exception using errcode = 'P0001', message = 'note.not_a_meeting';
  end if;
  if n.finished_at is not null then
    raise exception using errcode = 'P0001', message = 'note.meeting_finished';
  end if;
  if coalesce(nullif(v ->> 'partner_id', '')::uuid, n.meeting_partner_id) is null then
    raise exception using errcode = 'P0001', message = 'note.meeting_needs_partner';
  end if;
  req := audit.begin('ui', 'partner.activity_logged', pg_catalog.jsonb_build_object('type', held));
  a := my.turn_into_inner(n, 'activity', (v - 'task_id' - 'task') || pg_catalog.jsonb_build_object('type', held,
         'outcome', coalesce(nullif(v ->> 'outcome', ''),
           (select x.key from partner.activity_outcome x join partner.activity_type y on y.id = x.activity_type_id
            where y.key = held and x.key = 'meeting_held' and x.active and x.deleted_at is null))));
  if pg_catalog.jsonb_array_length(n.items) > 0
     and (nullif(v ->> 'task_id', '') is not null or pg_catalog.jsonb_typeof(v -> 'task') = 'object') then
    tid := nullif(v ->> 'task_id', '')::uuid;
    if tid is null then
      t := my.turn_into_inner(n, 'task', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
             'partner_id', nullif(v ->> 'partner_id', ''))) || coalesce(v -> 'task', '{}'::jsonb));
      tid := (t ->> 'id')::uuid;
    end if;
    for p in select x from pg_catalog.jsonb_array_elements(n.items) with ordinality e(x, o) order by o loop
      ai := work.action_item_add(tid, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
              'text', p ->> 'text', 'owner_id', p ->> 'owner_id', 'due_on', p ->> 'due_on', 'happened_on', day)));
      insert into my.note_link (note_id, entity_table, entity_id) values (n.id, 'work.action_item', (ai ->> 'id')::uuid);
      if coalesce((p ->> 'done')::boolean, false) then
        perform work.action_item_done((ai ->> 'id')::uuid, true, day);
      end if;
      made := made || pg_catalog.jsonb_build_array(ai ->> 'id');
    end loop;
  end if;
  update my.note set finished_at = core.clock() where id = p_note;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_note, 'activity_id', a ->> 'id', 'partner_id', a ->> 'partner_id',
    'points', pg_catalog.jsonb_array_length(n.items), 'task_id', tid, 'task_made', t is not null,
    'action_item_ids', made, 'mentions_left_out', a -> 'mentions_left_out', 'request_id', req);
end
$$;
