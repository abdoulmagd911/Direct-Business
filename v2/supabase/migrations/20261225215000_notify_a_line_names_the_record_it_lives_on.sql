-- V858: every line of the bell names a record and opens it. A change notice can stand on a row that has no name and no
-- page of its own: a note on an organisation's history, a person on a project, a contact. Its line read "changed some
-- details on Note" and opened nothing. It now reads by the record that row lives on, to a reader who may see that
-- record now (the same rule as every name in the bell, QA-553).
-- An achievement reads by its number and title, as a task does.
-- Forward-only. Replaces notify.list whole, as 20261225204000 wrote it, and notify.entity_title, each with one part more.

-- A notification's record by name, as the files before wrote it, and an achievement by its number and title.
CREATE OR REPLACE FUNCTION notify.entity_title(p_table text, p_id uuid, p_person uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  en text;
  ar text;
begin
  if p_table is null or p_id is null or not authz.can_see_as(p_person, p_table, p_id) then
    return pg_catalog.jsonb_build_object('title', null, 'title_ar', null);
  end if;
  case p_table
    when 'work.task' then
      select t.number || ' · ' || t.title into en from work.task t where t.id = p_id and t.deleted_at is null;
    when 'work.project' then
      select p.number || ' · ' || p.name into en from work.project p where p.id = p_id and p.deleted_at is null;
    when 'pipeline.opportunity' then
      select o.number || ' · ' || o.title into en from pipeline.opportunity o where o.id = p_id and o.deleted_at is null;
    when 'pipeline.tender' then
      select t.number || ' · ' || t.title into en from pipeline.tender t where t.id = p_id and t.deleted_at is null;
    when 'pipeline.deal' then
      select d.number || ' · ' || d.title into en from pipeline.deal d where d.id = p_id and d.deleted_at is null;
    when 'perf.achievement' then
      select pg_catalog.concat_ws(' · ', a.number, a.title) into en
      from perf.achievement a where a.id = p_id and a.deleted_at is null;
    when 'partner.partner' then
      select p.trade_name_en, coalesce(p.trade_name_ar, p.trade_name_en) into en, ar
      from partner.partner p where p.id = p_id and p.deleted_at is null;
    when 'core.reminder' then
      -- the note it reminds of by its title, else that note's first line, else the reminder's own first line
      select coalesce(n.title, notify.first_line(n.body), notify.first_line(r.text)) into en
      from core.reminder r left join my.note n on n.id = r.note_id and n.deleted_at is null
      where r.id = p_id and r.deleted_at is null;
    when 'my.note' then
      select coalesce(n.title, notify.first_line(n.body)) into en from my.note n where n.id = p_id and n.deleted_at is null;
    when 'core.person' then
      select coalesce(pr.display_name_en, x.nickname_en, x.full_name_en),
             coalesce(pr.display_name_ar, x.nickname_ar, x.full_name_ar, pr.display_name_en, x.nickname_en, x.full_name_en)
        into en, ar
      from core.person x left join core.person_profile pr on pr.person_id = x.id
      where x.id = p_id;
    else
      null;
  end case;
  return pg_catalog.jsonb_build_object('title', en, 'title_ar', coalesce(ar, en));
end
$function$;

-- What the line of such a row is about: {title, title_ar, fields, home: {entity, id}, change: {entity, action}}, to be
-- laid over the notice. Empty for a row that has a name of its own, and for a reader who may not see where it lives.
--   * a note the app wrote about a task (added, finished) is about the task, for a reader who may see the task;
--   * any other row is about the record it lives on, by Activity's own rule (audit.home_of).
create function notify.lives_on(p_kind text, p_request uuid, p_table text, p_id uuid, p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  home jsonb;
  home_table text;
  home_id uuid;
  named jsonb;
  told_table text := p_table;
  told_id uuid := p_id;
begin
  if p_table is null or p_id is null or notify.entity_title(p_table, p_id, p_person) ->> 'title' is not null
     or not authz.can_see_as(p_person, p_table, p_id) then
    return '{}'::jsonb;
  end if;
  if p_table = 'core.note' then
    select n.event_task_id into home_id from core.note n where n.id = p_id and n.deleted_at is null;
    if home_id is not null then
      named := notify.entity_title('work.task', home_id, p_person);
      if named ->> 'title' is not null then
        home_table := 'work.task';
        home := pg_catalog.jsonb_build_object('entity', 'task', 'id', home_id);
        told_table := home_table;
        told_id := home_id;
      end if;
    end if;
  end if;
  if home_table is null then
    home := audit.home_of(p_person, p_table, p_id);
    if home is null then
      return '{}'::jsonb;
    end if;
    home_id := (home ->> 'id')::uuid;
    select e.table_name into home_table from core.entity e where e.key = home ->> 'entity' and e.active;
    named := notify.entity_title(home_table, home_id, p_person);
    if named ->> 'title' is null then
      return '{}'::jsonb;
    end if;
  end if;
  return named || pg_catalog.jsonb_build_object(
    'home', home,
    'fields', notify.changed_fields(p_kind, p_request, home_table, home_id, p_person),
    -- what the request did to the row the notice is about: "Task added", "Note added"
    'change', (select pg_catalog.jsonb_build_object('entity', e.key, 'action', c.action)
               from audit.change c join core.entity e on e.table_name = c.table_name
               where c.request_id = p_request and c.table_name = told_table and c.row_id = told_id
               order by c.id limit 1));
end
$$;

revoke all on function notify.lives_on(text, uuid, text, uuid, uuid) from public;

CREATE OR REPLACE FUNCTION notify.list(p_tab text DEFAULT 'all'::text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50)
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
                   -- a row with no name of its own reads by the record it lives on, and opens it (V858)
                   || notify.lives_on(x.kind, x.request_id, x.entity_table, x.entity_id, me)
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
$function$;
