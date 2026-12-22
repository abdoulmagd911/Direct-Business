-- Sabotage: an-open-question-waits-on-a-removed-record
-- Breaks: sql:ASK-04
-- Expect: the asker is left the question on the record that is still there
-- The open questions are listed whether or not their record is still there (the function as 20261107130000 wrote it).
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
        and authz.can_see_as(me, c.entity_table, c.entity_id)), '[]'::jsonb),
    'by_me', coalesce((
      select pg_catalog.jsonb_agg(work.open_ask_row(c) order by c.created_at)
      from core.comment c
      where c.created_by = me and c.question_open and c.deleted_at is null
        and authz.can_see_as(me, c.entity_table, c.entity_id)), '[]'::jsonb));
end
$function$

;
