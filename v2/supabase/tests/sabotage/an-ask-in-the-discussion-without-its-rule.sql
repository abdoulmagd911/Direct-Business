-- Sabotage: an-ask-in-the-discussion-without-its-rule
-- Breaks: sql:ASK-06
-- Expect: a colleague on the same task sees the decision only
-- The discussion lists every ask to whoever opens the record.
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
        and (true or core.comment_visible(c.id, me))), '[]'::jsonb));
end
$function$;
