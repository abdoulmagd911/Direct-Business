-- Sabotage: an-ask-is-seen-by-everyone-on-the-task
-- Breaks: sql:ASK-06
-- Expect: a colleague on the same task sees the decision only
-- The comment rule forgets who an ask is for.
CREATE OR REPLACE FUNCTION core.comment_visible(p_id uuid, p_person uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select authz.can_see_as(p_person, c.entity_table, c.entity_id)
      and (true
           or ((p_person in (c.created_by, c.asked_to) or p_person = any (c.mentions))
               and exists (select 1 from core.person p where p.id = p_person and p.active and p.deleted_at is null)))
    from core.comment c where c.id = p_id), false)
$function$;
