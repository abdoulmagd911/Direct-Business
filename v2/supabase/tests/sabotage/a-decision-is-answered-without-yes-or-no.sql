-- Sabotage: a-decision-is-answered-without-yes-or-no
-- Breaks: sql:ASK-05
-- Expect: a decision is answered Yes or No
-- Words close a decision, and nobody knows what was decided.
CREATE OR REPLACE FUNCTION work.comment_answer(p_id uuid, p_answer text, p_yes boolean DEFAULT NULL::boolean)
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
  if false then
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
