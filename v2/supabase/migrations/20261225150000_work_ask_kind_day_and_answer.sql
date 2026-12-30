-- V761 (tracker row 41): Ask. A question on a record says WHAT is asked for (a decision, feedback or help), may say BY
-- WHEN, and a decision is answered Yes or No. Built on the question a comment already is (Phase 2): the same Discussion,
-- the same two lists on My day, the same notice. No new page. Forward-only (V103): every function changed here is the
-- statement the database held, with only the lines named V761 added.
--   work.ask_kind               the kinds, a list by clicks in Settings; answered_with says how one is answered
--   core.comment.ask_kind       what was asked for; null on a plain question, as every question before today
--   core.comment.answer_by      the day the answer is wanted by; null = no day given
--   core.comment.answer_yes     the Yes or No, only where the kind asks for one
-- Tests: ASK-05.

create table work.ask_kind (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_en text not null check (pg_catalog.btrim(name_en) <> ''), name_ar text not null check (pg_catalog.btrim(name_ar) <> ''),
  answered_with text constraint ask_kind_answered_with_check check (answered_with = 'yes_no'),
  sort int not null default 0, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table work.ask_kind is
  'What one person may ask another for on a record (V761). answered_with yes_no: the answer is Yes or No, words beside it are optional; null: the answer is in words. A question keeps the kind it was given, hidden or not.';
alter table work.ask_kind enable row level security;
select audit.track('work.ask_kind'::regclass);

select audit.begin('system', 'work.ask_kinds_seeded', null, 'V761: the three kinds of V624');
insert into work.ask_kind (key, name_en, name_ar, answered_with, sort) values
  ('decision', 'Decision', 'قرار', 'yes_no', 10), ('feedback', 'Feedback', 'ملاحظات', null, 20),
  ('help', 'Help', 'مساعدة', null, 30);
select audit.end();

alter table core.comment
  add column ask_kind text references work.ask_kind (key),
  add column answer_by date,
  add column answer_yes boolean,
  add constraint comment_ask_is_asked check (asked_to is not null or (ask_kind is null and answer_by is null and answer_yes is null)),
  add constraint comment_open_has_no_yes check (not question_open or answer_yes is null),
  drop constraint comment_check2,
  add constraint comment_closed_has_answer check (question_open or asked_to is null
    or ((answer is not null or answer_yes is not null) and answered_at is not null and answered_by is not null));
select core.index_foreign_keys('core');
select core.index_foreign_keys('work');

-- ================================================================ asking
drop function api.comment_add(text, uuid, text, uuid, jsonb, uuid[]);
drop function work.comment_add(text, uuid, text, uuid, jsonb, uuid[]);
CREATE OR REPLACE FUNCTION work.comment_add(p_entity text, p_id uuid, p_body text, p_asked_to uuid DEFAULT NULL::uuid, p_links jsonb default null, p_mentions uuid[] default null,
                                            p_ask_kind text default null, p_answer_by date default null)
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
                              ask_kind, answer_by)
    values (e.table_name, p_id, b,
            coalesce((select pg_catalog.max(seq) from core.comment
                      where entity_table = e.table_name and entity_id = p_id), 0) + 1,
            p_asked_to, p_asked_to is not null, lk, li, named, k.key, by_day)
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
    foreach p in array named loop
      if t.owner_id is distinct from p
         and not exists (select 1 from work.task_helper h
                         where h.task_id = p_id and h.person_id = p and h.deleted_at is null) then
        insert into work.task_helper (task_id, person_id) values (p_id, p);
        helpers := helpers + 1;
      end if;
    end loop;
  end if;
  if not is_past then
    for p in select distinct o from core.comment_owners(e.table_name, p_id) o where not (o = any (named)) loop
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

create function api.comment_add(p_entity text, p_id uuid, p_body text, p_asked_to uuid default null,
                                p_links jsonb default null, p_mentions uuid[] default null,
                                p_ask_kind text default null, p_answer_by date default null) returns jsonb
language sql security invoker set search_path = '' as
$$ select work.comment_add(p_entity, p_id, p_body, p_asked_to, p_links, p_mentions, p_ask_kind, p_answer_by) $$;

-- ================================================================ answering
drop function api.comment_answer(uuid, text);
drop function work.comment_answer(uuid, text);
CREATE OR REPLACE FUNCTION work.comment_answer(p_id uuid, p_answer text, p_yes boolean default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  c core.comment;
  b text := pg_catalog.btrim(coalesce(p_answer, ''));
  req uuid;
  e core.entity;
  is_past boolean := false;
  t work.task;
  yes_no boolean;
begin
  select * into c from core.comment where id = p_id and deleted_at is null;
  if me is null or c.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  e := work.comment_record(
    (select k.key from core.entity k where k.table_name = c.entity_table and k.active), c.entity_id);
  if c.asked_to is null or not c.question_open then
    raise exception using errcode = 'P0001', message = 'comment.not_open';
  end if;
  if c.asked_to <> me then
    raise exception using errcode = '42501', message = 'comment.not_asked';
  end if;
  -- V761: a kind answered with Yes or No takes one of the two, and the words beside it are free to be left out
  yes_no := exists (select 1 from work.ask_kind k where k.key = c.ask_kind and k.answered_with = 'yes_no');
  if yes_no and p_yes is null then
    raise exception using errcode = 'P0001', message = 'comment.yes_or_no';
  end if;
  if b = '' and not yes_no then
    raise exception using errcode = 'P0001', message = 'comment.body_required';
  end if;
  if pg_catalog.length(b) > 4000 then
    raise exception using errcode = 'P0001', message = 'comment.too_long';
  end if;
  if c.entity_table = 'work.task' then
    select * into t from work.task where id = c.entity_id;
    is_past := work.task_is_past(t);
  end if;
  req := audit.begin('ui', 'comment.answered', pg_catalog.jsonb_build_object('entity', e.key));
  perform audit.write_fields('core.comment', p_id,
    pg_catalog.jsonb_build_object('answer', nullif(b, ''), 'answer_yes', case when yes_no then p_yes end,
                                 'answered_at', core.clock(), 'answered_by', me,
                                 'question_open', false));
  -- F008: the person who asked is told the question was answered; a comment on past work tells nobody.
  if not is_past then
    perform notify.push_assigned(c.created_by, 'question_answered', c.entity_table, c.entity_id,
      pg_catalog.jsonb_build_object('record', work.comment_record_label(c.entity_table, c.entity_id),
                                   'preview', pg_catalog.left(b, 120),
                                   'yes', case when yes_no then p_yes end));
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req);
end
$function$;

create function api.comment_answer(p_id uuid, p_answer text, p_yes boolean default null) returns jsonb
language sql security invoker set search_path = '' as $$ select work.comment_answer(p_id, p_answer, p_yes) $$;

-- ================================================================ reading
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
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', k.key, 'name', k.name_en, 'name_ar', k.name_ar)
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
        'answer_by', c.answer_by,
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
      where c.entity_table = e.table_name and c.entity_id = p_id and c.deleted_at is null), '[]'::jsonb));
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
    'answer_by', c.answer_by, 'late', coalesce(c.answer_by < core.riyadh_today(), false))
  from core.entity e
  left join work.ask_kind ak on ak.key = c.ask_kind
  left join core.person a on a.id = c.created_by
  left join core.person_profile pr on pr.person_id = c.created_by
  left join core.person q on q.id = c.asked_to
  left join core.person_profile qpr on qpr.person_id = c.asked_to
  where e.table_name = c.entity_table and e.active
$function$;

-- the day an answer is wanted by comes first, then the oldest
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
      select pg_catalog.jsonb_agg(work.open_ask_row(c) order by c.answer_by nulls last, c.created_at)
      from core.comment c
      where c.asked_to = me and c.question_open and c.deleted_at is null
        and core.record_live(c.entity_table, c.entity_id)
        and authz.can_see_as(me, c.entity_table, c.entity_id)), '[]'::jsonb),
    'by_me', coalesce((
      select pg_catalog.jsonb_agg(work.open_ask_row(c) order by c.answer_by nulls last, c.created_at)
      from core.comment c
      where c.created_by = me and c.question_open and c.deleted_at is null
        and core.record_live(c.entity_table, c.entity_id)
        and authz.can_see_as(me, c.entity_table, c.entity_id)), '[]'::jsonb));
end
$function$;

revoke all on function work.comment_add(text, uuid, text, uuid, jsonb, uuid[], text, date),
  api.comment_add(text, uuid, text, uuid, jsonb, uuid[], text, date),
  work.comment_answer(uuid, text, boolean), api.comment_answer(uuid, text, boolean) from public;
grant execute on function work.comment_add(text, uuid, text, uuid, jsonb, uuid[], text, date),
  api.comment_add(text, uuid, text, uuid, jsonb, uuid[], text, date),
  work.comment_answer(uuid, text, boolean), api.comment_answer(uuid, text, boolean) to authenticated;
