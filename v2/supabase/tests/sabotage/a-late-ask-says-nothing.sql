-- Sabotage: a-late-ask-says-nothing
-- Breaks: sql:ASK-05
-- Expect: an open ask past its day is late
-- The day passes and My day shows the ask as if it were on time.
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
    'answer_by', c.answer_by, 'late', false)
  from core.entity e
  left join work.ask_kind ak on ak.key = c.ask_kind
  left join core.person a on a.id = c.created_by
  left join core.person_profile pr on pr.person_id = c.created_by
  left join core.person q on q.id = c.asked_to
  left join core.person_profile qpr on qpr.person_id = c.asked_to
  where e.table_name = c.entity_table and e.active
$function$;
