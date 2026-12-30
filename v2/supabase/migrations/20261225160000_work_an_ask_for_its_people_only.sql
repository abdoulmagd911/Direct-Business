-- V762 (tracker row 41; V624 (4), (5)): feedback and help are seen only by the people involved, and an ask nobody
-- answered says so. The reach is the private note's one read rule (V524, V454): the comment's own rule alone decides, an
-- admin included, so the discussion, the record's history, Activity and its export, search in Activity, Recently deleted,
-- the bell and Undo all follow it. Forward-only (V103): every function changed here is the statement the database held,
-- with only the lines named V762 changed.
--   work.ask_kind.seen_by       named = the asker, the person asked and the people named with @; null = the record's readers
--   core.comment.named_only     the reach the ask was sent with; a later change of the list never moves it
--   core.comment.asked_again_at when the asker last asked again
-- Tests: ASK-06.

alter table work.ask_kind add column seen_by text constraint ask_kind_seen_by_check check (seen_by = 'named');
comment on column work.ask_kind.seen_by is
  'V762: named = only the asker, the person asked and the people the asker names see the ask and its answer; null = whoever sees the record.';
select audit.begin('system', 'work.ask_kinds_reach', null, 'V624 (4): feedback and help are for the people involved');
update work.ask_kind set seen_by = 'named' where key in ('feedback', 'help');
select audit.end();

alter table core.comment
  add column named_only boolean not null default false,
  add column asked_again_at timestamptz,
  add constraint comment_named_only_is_asked check (not named_only or (asked_to is not null and not is_decision)),
  add constraint comment_asked_again_is_asked check (asked_again_at is null or asked_to is not null);
-- asks of these kinds sent before today are for their people too
select audit.begin('system', 'comment.reach_set', null, 'V624 (4)');
update core.comment set named_only = true where ask_kind in ('feedback', 'help') and not is_decision;
select audit.end();

-- One open question per person per record says "already asked" to whoever asks second. For an ask only its people see that
-- would tell a stranger it is there, so there it is one per asker.
drop index core.comment_one_open_question;
create unique index comment_one_open_question on core.comment (entity_table, entity_id, asked_to)
  where question_open and deleted_at is null and not named_only;
create unique index comment_one_open_private_question on core.comment (entity_table, entity_id, asked_to, created_by)
  where question_open and deleted_at is null and named_only;

-- ================================================================ the one read rule
create or replace function core.comment_visible(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select authz.can_see_as(p_person, c.entity_table, c.entity_id)
      and (not c.named_only
           or ((p_person in (c.created_by, c.asked_to) or p_person = any (c.mentions))
               and exists (select 1 from core.person p where p.id = p_person and p.active and p.deleted_at is null)))
    from core.comment c where c.id = p_id), false)
$$;
create or replace function core.comment_level(p_table text, p_id uuid, p_person uuid) returns core.level
language sql stable security definer set search_path = '' as $$
  select coalesce((select authz.record_level(p_person, c.entity_table, c.entity_id) from core.comment c
                   where c.id = p_id and (not c.named_only or core.comment_visible(c.id, p_person))), 'none'::core.level)
$$;
-- its own rule alone decides, ahead of the admin's shortcut (as a private note's); the registry sync says the same
select audit.begin('system', 'comment.rule_only', null, 'V762');
update core.entity set rule_only = true where key = 'comment';
select audit.end();

CREATE OR REPLACE FUNCTION core.may_restore(p_table text, p_id uuid, p_person uuid, p_removed_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select not (p_table = 'my.note'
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
$function$;

-- ================================================================ no answer yet
-- An open ask is unanswered once the day it was wanted by has passed; with no day, or once asked again, after the
-- setting's working days (work.ask_no_answer_days, 2 at first).
create function work.ask_unanswered(c core.comment) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := core.riyadh_today();
  d date := case when c.asked_again_at is null then c.answer_by end;
  n int := coalesce((core.setting_at('work.ask_no_answer_days', null, today) #>> '{}')::int, 2);
begin
  if not c.question_open then
    return false;
  end if;
  if d is null then
    d := core.riyadh_day(coalesce(c.asked_again_at, c.created_at));
    for i in 1 .. n loop
      d := core.next_working_day(d);
    end loop;
  end if;
  return today > d;
end
$$;
revoke all on function work.ask_unanswered(core.comment) from public;

-- The asker asks again: the same question, the same person told once more, and the days count from today.
create function work.comment_ask_again(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := authz.me();
  c core.comment;
  k work.ask_kind;
  e core.entity;
  req uuid;
begin
  select * into c from core.comment where id = p_id and deleted_at is null;
  if me is null or c.id is null or not authz.can_see_as(me, 'core.comment', c.id) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  e := work.comment_record((select x.key from core.entity x where x.table_name = c.entity_table and x.active), c.entity_id);
  if c.created_by <> me then
    raise exception using errcode = '42501', message = 'comment.not_yours';
  end if;
  if not work.ask_unanswered(c) then
    raise exception using errcode = 'P0001', message = 'comment.ask_again_early';
  end if;
  select * into k from work.ask_kind x where x.key = c.ask_kind;
  req := audit.begin('ui', 'comment.asked_again', pg_catalog.jsonb_build_object('entity', e.key));
  perform audit.write_fields('core.comment', p_id, pg_catalog.jsonb_build_object('asked_again_at', core.clock()));
  perform notify.push_assigned(c.asked_to, 'asked', c.entity_table, c.entity_id,
    pg_catalog.jsonb_build_object('record', work.comment_record_label(c.entity_table, c.entity_id),
                                 'preview', pg_catalog.left(c.body, 120),
                                 'kind_en', k.name_en, 'kind_ar', k.name_ar, 'answer_by', c.answer_by));
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req);
end
$$;
create function api.comment_ask_again(p_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select work.comment_ask_again(p_id) $$;
revoke all on function work.comment_ask_again(uuid), api.comment_ask_again(uuid) from public;
grant execute on function work.comment_ask_again(uuid), api.comment_ask_again(uuid) to authenticated;

-- ================================================================ the doors
CREATE OR REPLACE FUNCTION work.comment_add(p_entity text, p_id uuid, p_body text, p_asked_to uuid DEFAULT NULL::uuid, p_links jsonb DEFAULT NULL::jsonb, p_mentions uuid[] DEFAULT NULL::uuid[], p_ask_kind text DEFAULT NULL::text, p_answer_by date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  e core.entity := work.comment_record(p_entity, p_id);
  b text := pg_catalog.btrim(coalesce(p_body, ''));
  cid uuid;
  req uuid;
  p uuid;
  is_past boolean := false;
  t work.task;
  lk text[];
  li uuid[];
  named uuid[];
  helpers int := 0;
  k work.ask_kind;
  by_day date;
  named_only boolean := false;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if not work.comment_may_write(e.table_name, p_id) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', e.page_key, 'level', 'own')::text;
  end if;
  if b = '' then
    raise exception using errcode = 'P0001', message = 'comment.body_required';
  end if;
  if pg_catalog.length(b) > 4000 then
    raise exception using errcode = 'P0001', message = 'comment.too_long';
  end if;
  if p_asked_to is not null then
    if p_asked_to = me then
      raise exception using errcode = 'P0001', message = 'comment.ask_yourself';
    end if;
    if not work.person_ok(p_asked_to) then
      raise exception using errcode = 'P0001', message = 'person.unavailable', detail = p_asked_to::text;
    end if;
    if not authz.can_see_as(p_asked_to, e.table_name, p_id) then
      raise exception using errcode = 'P0001', message = 'comment.asked_cannot_see', detail = p_asked_to::text;
    end if;
  end if;
  -- V761: what is asked for, and by when; both belong to a question only
  if p_asked_to is not null then
    by_day := p_answer_by;
    if p_ask_kind is not null then
      select * into k from work.ask_kind x where x.key = p_ask_kind and x.active and x.deleted_at is null;
      if k.id is null then
        raise exception using errcode = 'P0001', message = 'comment.ask_kind_unknown';
      end if;
      named_only := k.seen_by is not distinct from 'named';
    end if;
    if by_day < core.riyadh_today() then
      raise exception using errcode = 'P0001', message = 'comment.answer_by_past';
    end if;
  end if;
  select c.kinds, c.ids into lk, li from work.comment_links_checked(p_links) c;
  -- the people named: each once, never the writer; each must be at work and able to see the record
  select coalesce(pg_catalog.array_agg(distinct m), '{}') into named
  from pg_catalog.unnest(coalesce(p_mentions, '{}')) m where m is not null and m <> me;
  if pg_catalog.cardinality(named) > 20 then
    raise exception using errcode = 'P0001', message = 'comment.too_many_mentions';
  end if;
  foreach p in array named loop
    if not work.person_ok(p) then
      raise exception using errcode = 'P0001', message = 'person.unavailable', detail = p::text;
    end if;
    if not authz.can_see_as(p, e.table_name, p_id) then
      raise exception using errcode = 'P0001', message = 'comment.mention_cannot_see',
        detail = (select coalesce(pr.display_name_en, q.nickname_en, q.full_name_en)
                  from core.person q left join core.person_profile pr on pr.person_id = q.id where q.id = p);
    end if;
  end loop;
  req := audit.begin('ui', 'comment.added', pg_catalog.jsonb_build_object('entity', p_entity));
  begin
    insert into core.comment (entity_table, entity_id, body, seq, asked_to, question_open, link_kinds, link_ids, mentions,
                              ask_kind, answer_by, named_only)
    values (e.table_name, p_id, b,
            coalesce((select pg_catalog.max(seq) from core.comment
                      where entity_table = e.table_name and entity_id = p_id), 0) + 1,
            p_asked_to, p_asked_to is not null, lk, li, named, k.key, by_day, named_only)
    returning id into cid;
  exception when unique_violation then
    -- the only unique index this insert can hit is comment_one_open_question (one open question per person
    -- per record); a plain comment (no one asked) never reaches it, so any other violation is re-raised as-is
    if p_asked_to is null then
      raise;
    end if;
    raise exception using errcode = 'P0001', message = 'comment.already_asked',
      detail = (select coalesce(pr.display_name_en, q.nickname_en, q.full_name_en)
                from core.person q left join core.person_profile pr on pr.person_id = q.id
                where q.id = p_asked_to);
  end;
  -- the record's owners are told once each, never the author; a question is also put to the person asked; a comment
  -- on past work tells nobody (V491, kept for tasks — CMT-01)
  if e.table_name = 'work.task' then
    select * into t from work.task where id = p_id;
    is_past := work.task_is_past(t);
    -- B2: a mention on a task hands the task to the person's Helping list. The Responsible is never changed here.
    -- V762: a person named on an ask only its people see is there to read it, not to help on the task
    foreach p in array case when named_only then '{}'::uuid[] else named end loop
      if t.owner_id is distinct from p
         and not exists (select 1 from work.task_helper h
                         where h.task_id = p_id and h.person_id = p and h.deleted_at is null) then
        insert into work.task_helper (task_id, person_id) values (p_id, p);
        helpers := helpers + 1;
      end if;
    end loop;
  end if;
  if not is_past then
    -- V762: the record's owners hear nothing of an ask only its people see, unless they are one of them
    for p in select distinct o from core.comment_owners(e.table_name, p_id) o
             where not named_only and not (o = any (named)) loop
      perform notify.push_assigned(p, 'commented', e.table_name, p_id,
        pg_catalog.jsonb_build_object('record', work.comment_record_label(e.table_name, p_id),
                                     'preview', pg_catalog.left(b, 120)));
    end loop;
    if p_asked_to is not null then
      perform notify.push_assigned(p_asked_to, 'asked', e.table_name, p_id,
        pg_catalog.jsonb_build_object('record', work.comment_record_label(e.table_name, p_id),
                                     'preview', pg_catalog.left(b, 120),
                                     'kind_en', k.name_en, 'kind_ar', k.name_ar, 'answer_by', by_day));
    end if;
    foreach p in array named loop
      perform notify.push_assigned(p, 'mentioned', e.table_name, p_id,
        pg_catalog.jsonb_build_object('record', work.comment_record_label(e.table_name, p_id),
                                     'preview', pg_catalog.left(b, 120), 'comment_id', cid));
    end loop;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cid, 'request_id', req, 'helpers_added', helpers);
end
$function$;

CREATE OR REPLACE FUNCTION work.comments(p_entity text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  e core.entity := work.comment_record(p_entity, p_id);
  may boolean := work.comment_may_write(e.table_name, p_id);
begin
  return pg_catalog.jsonb_build_object(
    'read_at', core.clock(),
    'can_write', may,
    'can_decide', may,
    -- V761: what may be asked for here, in the order Settings gives
    'ask_kinds', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', k.key, 'name', k.name_en, 'name_ar', k.name_ar, 'seen_by', k.seen_by)
                                  order by k.sort, k.name_en, k.key)
      from work.ask_kind k where k.active and k.deleted_at is null), '[]'::jsonb),
    'comments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', c.id, 'author_id', c.created_by,
        'author_name', coalesce(pr.display_name_en, a.nickname_en, a.full_name_en),
        'author_name_ar', coalesce(pr.display_name_ar, a.nickname_ar, a.full_name_ar),
        'body', c.body, 'created_at', c.created_at, 'edited_at', c.edited_at,
        'edited', c.edited_at is not null, 'version', c.version,
        'mine', c.created_by = me,
        'can_edit', c.created_by = me and may,
        'can_remove', c.created_by = me or authz.is_admin(),
        'asked_to', c.asked_to,
        'asked_to_name', coalesce(qpr.display_name_en, q.nickname_en, q.full_name_en),
        'asked_to_name_ar', coalesce(qpr.display_name_ar, q.nickname_ar, q.full_name_ar),
        'question_open', c.question_open,
        'ask_kind_name', ak.name_en, 'ask_kind_name_ar', ak.name_ar, 'yes_no', coalesce(ak.answered_with = 'yes_no', false),
        'answer_by', c.answer_by, 'named_only', c.named_only,
        'no_answer', c.created_by = me and work.ask_unanswered(c),
        'late', c.question_open and coalesce(c.answer_by < core.riyadh_today(), false), 'answer_yes', c.answer_yes,
        'answer', c.answer, 'answered_at', c.answered_at, 'answered_by', c.answered_by,
        'answered_by_name', coalesce(apr.display_name_en, an.nickname_en, an.full_name_en),
        'answered_by_name_ar', coalesce(apr.display_name_ar, an.nickname_ar, an.full_name_ar),
        'is_decision', c.is_decision, 'decided_at', c.decided_at, 'decided_by', c.decided_by,
        'decided_by_name', coalesce(dpr.display_name_en, dn.nickname_en, dn.full_name_en),
        'decided_by_name_ar', coalesce(dpr.display_name_ar, dn.nickname_ar, dn.full_name_ar),
        'links', work.comment_links(c.link_kinds, c.link_ids),
        'mentions', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                   'id', m.id,
                   'name', coalesce(mpr.display_name_en, m.nickname_en, m.full_name_en),
                   'name_ar', coalesce(mpr.display_name_ar, m.nickname_ar, m.full_name_ar))
                   order by pg_catalog.lower(m.full_name_en), m.id)
          from core.person m left join core.person_profile mpr on mpr.person_id = m.id
          where m.id = any (c.mentions)), '[]'::jsonb))
        order by c.created_at, c.seq)
      from core.comment c
      left join work.ask_kind ak on ak.key = c.ask_kind
      left join core.person a on a.id = c.created_by
      left join core.person_profile pr on pr.person_id = c.created_by
      left join core.person q on q.id = c.asked_to
      left join core.person_profile qpr on qpr.person_id = c.asked_to
      left join core.person an on an.id = c.answered_by
      left join core.person_profile apr on apr.person_id = c.answered_by
      left join core.person dn on dn.id = c.decided_by
      left join core.person_profile dpr on dpr.person_id = c.decided_by
      where c.entity_table = e.table_name and c.entity_id = p_id and c.deleted_at is null
        -- V762: an ask only its people see is not there for anybody else
        and (not c.named_only or core.comment_visible(c.id, me))), '[]'::jsonb));
end
$function$;

CREATE OR REPLACE FUNCTION work.open_ask_row(c core.comment)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pg_catalog.jsonb_build_object(
    'id', c.id, 'entity', e.key, 'entity_id', c.entity_id,
    'record', work.comment_record_label(c.entity_table, c.entity_id),
    'body', c.body, 'author_id', c.created_by,
    'author_name', coalesce(pr.display_name_en, a.nickname_en, a.full_name_en),
    'author_name_ar', coalesce(pr.display_name_ar, a.nickname_ar, a.full_name_ar),
    'asked_to', c.asked_to,
    'asked_to_name', coalesce(qpr.display_name_en, q.nickname_en, q.full_name_en),
    'asked_to_name_ar', coalesce(qpr.display_name_ar, q.nickname_ar, q.full_name_ar),
    'created_at', c.created_at,
    'ask_kind_name', ak.name_en, 'ask_kind_name_ar', ak.name_ar,
    'answer_by', c.answer_by, 'no_answer', work.ask_unanswered(c), 'late', coalesce(c.answer_by < core.riyadh_today(), false))
  from core.entity e
  left join work.ask_kind ak on ak.key = c.ask_kind
  left join core.person a on a.id = c.created_by
  left join core.person_profile pr on pr.person_id = c.created_by
  left join core.person q on q.id = c.asked_to
  left join core.person_profile qpr on qpr.person_id = c.asked_to
  where e.table_name = c.entity_table and e.active
$function$;

CREATE OR REPLACE FUNCTION work.comment_remove(p_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  c core.comment;
  req uuid;
  e core.entity;
begin
  select * into c from core.comment where id = p_id and deleted_at is null;
  if me is null or c.id is null or not authz.can_see_as(me, 'core.comment', c.id) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  e := work.comment_record(
    (select k.key from core.entity k where k.table_name = c.entity_table and k.active), c.entity_id);
  if not (c.created_by = me or authz.is_admin()) then
    raise exception using errcode = '42501', message = 'comment.not_yours';
  end if;
  req := audit.begin('ui', 'comment.removed', pg_catalog.jsonb_build_object('entity', e.key), p_reason);
  update core.comment set deleted_at = core.clock(), deleted_by = me, delete_reason = p_reason where id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req);
end
$function$;

CREATE OR REPLACE FUNCTION work.comment_decide(p_id uuid, p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  c core.comment;
  e core.entity;
  req uuid;
  on_ boolean := coalesce(p_on, true);
begin
  select * into c from core.comment where id = p_id and deleted_at is null;
  if me is null or c.id is null or not authz.can_see_as(me, 'core.comment', c.id) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  e := work.comment_record(
    (select k.key from core.entity k where k.table_name = c.entity_table and k.active), c.entity_id);
  if not work.comment_may_write(e.table_name, c.entity_id) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', e.page_key, 'level', 'own')::text;
  end if;
  if c.named_only then
    raise exception using errcode = 'P0001', message = 'comment.decision_for_everyone';
  end if;
  if c.is_decision = on_ then
    raise exception using errcode = 'P0001', message = 'comment.decision_unchanged';
  end if;
  req := audit.begin('ui', case when on_ then 'comment.decision_marked' else 'comment.decision_unmarked' end,
                     pg_catalog.jsonb_build_object('entity', e.key));
  if on_ then
    update core.comment set is_decision = false, decided_by = null, decided_at = null
    where entity_table = c.entity_table and entity_id = c.entity_id and is_decision and deleted_at is null;
    update core.comment set is_decision = true, decided_by = me, decided_at = core.clock() where id = p_id;
  else
    update core.comment set is_decision = false, decided_by = null, decided_at = null where id = p_id;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'is_decision', on_, 'request_id', req);
end
$function$;
