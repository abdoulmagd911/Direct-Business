-- Sabotage: calls-are-found-by-their-key
-- Breaks: sql:MORE-07
-- Expect: the video call is a call
-- Only the type whose key is call is counted as a call.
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
    and (p_type is null or ty.key = p_type)
    and (p_outcomes is null or o.key = any (p_outcomes) or o.meaning = any (p_outcomes))
    and (not p_demos or coalesce(o.counts_as_demo, false))
    and measure.in_scope(p_scope_kind, p_scope_id, n.created_by, p.team_id, p.department_id, n.entity_id)
  order by n.happened_on, n.id;
end
$$;
